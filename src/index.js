import { base64UrlToUint8Array, buildBlockedResponse, parseDnsQuery } from './dns.js';
import {
  analyzeDomainWithAI,
  appendRecentLog,
  bumpStats,
  getTodayKey,
  lookupDomainFast,
  normalizeDomain,
} from './ai.js';
import { generateMobileConfig } from './mobileconfig.js';
import { renderDashboardHtml } from './ui.js';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function isAuthorized(request, env) {
  // Fail closed: without ADMIN_TOKEN the admin API is disabled entirely.
  // (The original code treated "no token configured" as "everyone is admin",
  // which left /api/rule and /api/test open to anyone who found the URL.)
  if (!env.ADMIN_TOKEN) return false;
  const auth = request.headers.get('Authorization') || '';
  const given = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
  const enc = new TextEncoder();
  const a = enc.encode(given);
  const b = enc.encode(String(env.ADMIN_TOKEN));
  if (a.length !== b.length) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

async function handleDohRequest(request, env, ctx) {
  let queryBytes;

  if (request.method === 'POST') {
    const buf = await request.arrayBuffer();
    // Real DNS queries are a few hundred bytes; reject absurd bodies cheaply.
    if (buf.byteLength > 4096) {
      return new Response('DNS message too large', { status: 413 });
    }
    queryBytes = new Uint8Array(buf);
  } else if (request.method === 'GET') {
    const url = new URL(request.url);
    const dnsParam = url.searchParams.get('dns');
    if (!dnsParam) {
      return new Response('Missing dns query parameter', { status: 400 });
    }
    try {
      queryBytes = base64UrlToUint8Array(dnsParam);
    } catch {
      return new Response('Invalid base64url dns parameter', { status: 400 });
    }
  } else {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const parsed = parseDnsQuery(queryBytes);
  if (!parsed) {
    return forwardToUpstream(queryBytes, env);
  }

  // A failure in the decision layer (e.g. KV quota exhausted) must NEVER
  // break DNS for the user: fall back to plain forwarding.
  let fastVerdict;
  try {
    fastVerdict = await lookupDomainFast(env, parsed.domain);
  } catch {
    return forwardToUpstream(queryBytes, env);
  }

  if (fastVerdict.action === 'block') {
    ctx.waitUntil(bumpStats(env, true));
    ctx.waitUntil(
      appendRecentLog(env, {
        domain: parsed.domain,
        action: 'block',
        source: fastVerdict.source,
        category: fastVerdict.category || '',
        confidence: fastVerdict.confidence,
        reason: fastVerdict.reason,
      })
    );
    const blockedPacket = buildBlockedResponse(queryBytes, parsed);
    return new Response(blockedPacket, {
      status: 200,
      headers: {
        'Content-Type': 'application/dns-message',
        'Cache-Control': 'public, max-age=300',
        'X-AI-Blocker': `blocked:${fastVerdict.source}`,
      },
    });
  }

  // Forward immediately so Safari browsing has ZERO AI latency
  const upstreamPromise = forwardToUpstream(queryBytes, env);

  // If domain is unknown, classify asynchronously in the background via Workers AI
  if (fastVerdict.action === 'unknown') {
    ctx.waitUntil(analyzeDomainWithAI(env, parsed.domain));
  }
  ctx.waitUntil(bumpStats(env, false));

  return upstreamPromise;
}

async function forwardToUpstream(queryBytes, env) {
  const upstream = env.UPSTREAM_DOH || 'https://cloudflare-dns.com/dns-query';
  const resp = await fetch(upstream, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/dns-message',
      Accept: 'application/dns-message',
    },
    body: queryBytes,
  });

  return new Response(resp.body, {
    status: resp.status,
    headers: {
      'Content-Type': 'application/dns-message',
      'Cache-Control': resp.headers.get('Cache-Control') || 'public, max-age=60',
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // When DOH_TOKEN is configured, only the tokenized path serves DNS, so
    // the resolver cannot be free-ridden by anyone who finds the hostname.
    const dohPath = env.DOH_TOKEN ? `/dns-query/${env.DOH_TOKEN}` : '/dns-query';

    // 1. RFC 8484 DNS-over-HTTPS endpoint
    if (path === '/dns-query' || path.startsWith('/dns-query/')) {
      if (path !== dohPath) return new Response('Not Found', { status: 404 });
      return handleDohRequest(request, env, ctx);
    }

    // 2. Apple .mobileconfig download for one-tap Safari iOS/macOS installation
    if (path === '/profile.mobileconfig') {
      const xml = generateMobileConfig({
        hostname: url.hostname,
        profileName: env.PROFILE_NAME || 'AI AdBlocker DoH',
        dohPath,
      });
      return new Response(xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/x-apple-aspen-config; charset=utf-8',
          'Content-Disposition': 'attachment; filename="ai-adblocker-doh.mobileconfig"',
          'Cache-Control': 'no-store',
        },
      });
    }

    // 3. PWA Manifest for Add to Home Screen in Safari
    if (path === '/manifest.webmanifest') {
      const name = env.PROFILE_NAME || 'AI AdBlocker DoH';
      return jsonResponse({
        name,
        short_name: name,
        start_url: '/',
        display: 'standalone',
        background_color: '#0b1220',
        theme_color: '#007aff',
        lang: 'fa',
        dir: 'rtl',
      });
    }

    // 4. Dashboard API endpoints
    if (path === '/api/dashboard' && request.method === 'GET') {
      if (!(await isAuthorized(request, env))) return jsonResponse({ error: 'Unauthorized' }, 401);
      const dayKey = getTodayKey();
      const [stats, recent, aiCallsRaw] = await Promise.all([
        env.DNS_KV.get(`stats:${dayKey}`, { type: 'json' }),
        env.DNS_KV.get('recent:log', { type: 'json' }),
        env.DNS_KV.get(`ai_calls:${dayKey}`),
      ]);
      return jsonResponse({
        stats: stats || { total: 0, blocked: 0 },
        recent: recent || [],
        aiCallsToday: Number(aiCallsRaw || 0),
        maxDailyAiCalls: Number(env.MAX_DAILY_AI_CALLS || 350),
      });
    }

    if (path === '/api/test' && request.method === 'POST') {
      if (!(await isAuthorized(request, env))) return jsonResponse({ error: 'Unauthorized' }, 401);
      const body = await request.json().catch(() => ({}));
      const domain = normalizeDomain(body.domain);
      if (!domain || !domain.includes('.')) {
        return jsonResponse({ error: 'دامنه معتبر وارد کنید.' }, 400);
      }
      const verdict = await analyzeDomainWithAI(env, domain, { force: true });
      return jsonResponse(verdict);
    }

    if (path === '/api/rule' && request.method === 'POST') {
      if (!(await isAuthorized(request, env))) return jsonResponse({ error: 'Unauthorized' }, 401);
      const body = await request.json().catch(() => ({}));
      const domain = normalizeDomain(body.domain);
      const action = body.action === 'block' ? 'block' : body.action === 'allow' ? 'allow' : null;
      if (!domain || !action) {
        return jsonResponse({ error: 'دامنه یا عملیات نامعتبر است.' }, 400);
      }
      const entry = {
        domain,
        action,
        source: 'manual',
        reason: action === 'block' ? 'مسدودشده به‌صورت دستی' : 'مجازشده به‌صورت دستی',
        ts: Date.now(),
      };
      await env.DNS_KV.put(`manual:${domain}`, JSON.stringify(entry));
      await appendRecentLog(env, entry);
      return jsonResponse({ ok: true, entry });
    }

    // 5. Safari PWA Dashboard UI
    if (path === '/' || path === '/index.html') {
      const html = renderDashboardHtml({
        hostname: url.hostname,
        profileName: env.PROFILE_NAME || 'AI AdBlocker DoH',
        authRequired: Boolean(env.ADMIN_TOKEN),
        dohPath,
      });
      return new Response(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    return new Response('Not Found', { status: 404 });
  },
};
