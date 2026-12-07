/**
 * Smart domain evaluator:
 * 1) Fast static allowlist (protects Apple/iOS/Safari core services & saves Neurons)
 * 2) Fast static blocklist (major global & Persian ad/tracker networks)
 * 3) Heuristic tracker-subdomain detector
 * 4) Workers AI async classifier with daily free-tier budget protection & 30-day KV caching
 */

export const STATIC_ALLOW_SUFFIXES = [
  'apple.com',
  'icloud.com',
  'icloud-content.com',
  'mzstatic.com',
  'cdn-apple.com',
  'apple-dns.net',
  'aaplimg.com',
  'me.com',
  'cloudflare.com',
  'cloudflare-dns.com',
  'workers.dev',
  'pages.dev',
  'github.com',
  'githubusercontent.com',
  'wikipedia.org',
  'wikimedia.org',
  'gstatic.com',
  'googleapis.com',
  'googleusercontent.com',
  'whatsapp.net',
  'whatsapp.com',
  'telegram.org',
  't.me',
];

export const STATIC_BLOCK_SUFFIXES = [
  // Global ad & tracker networks
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'adnxs.com',
  'adsrvr.org',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'criteo.net',
  'scorecardresearch.com',
  'quantserve.com',
  'hotjar.com',
  'mixpanel.com',
  'amplitude.com',
  'segment.io',
  'appsflyer.com',
  'adjust.com',
  'branch.io',
  'braze.com',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'casalemedia.com',
  'moatads.com',
  'amazon-adsystem.com',
  'ads.twitter.com',
  'analytics.tiktok.com',
  'ads.tiktok.com',
  'pixel.facebook.com',
  'an.facebook.com',
  'sentry.io',
  'bugsnag.com',
  'clarity.ms',
  'bat.bing.com',
  // Popular Persian ad & push networks
  'yektanet.com',
  'sabavision.com',
  'tapsell.ir',
  'najva.com',
  'mediaad.org',
  'adivery.com',
  'kaprila.com',
  'anetwork.ir',
  'clickyab.com',
  'sanjagh.pro',
  'adtrace.io',
  'metrix.ir',
];

const TRACKER_LABEL_REGEX =
  /^(ads?|adserver|adservice|adsystem|adtrack|analytics?|beacon|clicktrack|metrics?|pixel|telemetry|track(er|ing)?|stats|log-ingestion|events-collector)$/i;

/**
 * True when ANY label of the domain looks like a tracker label
 * (e.g. "ads" in ads.example.com or in www.ads.example.com).
 */
export function hasTrackerLabel(domain) {
  return domain.split('.').some((label) => TRACKER_LABEL_REGEX.test(label));
}

export function normalizeDomain(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
}

export function matchesSuffix(domain, suffixList) {
  for (const suffix of suffixList) {
    if (domain === suffix || domain.endsWith('.' + suffix)) {
      return suffix;
    }
  }
  return null;
}

export function getTodayKey() {
  // Dashboard days follow the user's timezone (Asia/Tehran), not UTC.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Synchronous fast decision using manual KV rules, cached AI verdicts, and static lists.
 * Returns { action: 'allow' | 'block' | 'unknown', source, reason }
 */
export async function lookupDomainFast(env, domain) {
  // 1. Check manual user rules in KV first (highest priority)
  const manualRaw = await env.DNS_KV.get(`manual:${domain}`, { type: 'json' });
  if (manualRaw && (manualRaw.action === 'allow' || manualRaw.action === 'block')) {
    return {
      action: manualRaw.action,
      source: 'manual',
      reason: manualRaw.reason || 'قانون دستی کاربر',
    };
  }

  // 2. Check static allowlist (protects Apple/iOS/Safari system traffic)
  const allowMatch = matchesSuffix(domain, STATIC_ALLOW_SUFFIXES);
  if (allowMatch) {
    return { action: 'allow', source: 'static-allow', reason: `دامنه پایه مجاز (${allowMatch})` };
  }

  // 3. Check static blocklist
  const blockMatch = matchesSuffix(domain, STATIC_BLOCK_SUFFIXES);
  if (blockMatch) {
    return { action: 'block', source: 'static-block', reason: `شبکه تبلیغاتی/ردیاب (${blockMatch})` };
  }

  // 4. Check cached AI/heuristic verdict in KV
  const cached = await env.DNS_KV.get(`verdict:${domain}`, { type: 'json' });
  if (cached && (cached.action === 'allow' || cached.action === 'block')) {
    return {
      action: cached.action,
      source: cached.source || 'ai-cache',
      reason: cached.reason || '',
      confidence: cached.confidence,
      category: cached.category,
    };
  }

  // 5. Fast heuristic for obvious ad/tracker subdomains (saves AI neurons)
  if (hasTrackerLabel(domain)) {
    return {
      action: 'block',
      source: 'heuristic',
      reason: 'الگوی زیردامنه تبلیغاتی یا ردیابی',
      confidence: 0.92,
      category: 'tracker',
    };
  }

  return { action: 'unknown', source: 'none', reason: 'دامنه جدید' };
}

/**
 * Calls Workers AI to classify an unknown domain and caches the verdict in KV.
 * Designed to run inside ctx.waitUntil() so DNS responses stay instant.
 */
export async function analyzeDomainWithAI(env, domain, { force = false } = {}) {
  const cleanDomain = normalizeDomain(domain);
  if (!cleanDomain || !cleanDomain.includes('.')) {
    return { action: 'allow', category: 'legit', confidence: 0, reason: 'دامنه نامعتبر', source: 'skip' };
  }

  // Skip local/internal domains
  if (
    cleanDomain.endsWith('.local') ||
    cleanDomain.endsWith('.lan') ||
    cleanDomain.endsWith('.arpa') ||
    cleanDomain.endsWith('.home')
  ) {
    return { action: 'allow', category: 'legit', confidence: 1, reason: 'دامنه شبکه محلی', source: 'skip' };
  }

  // Enforce daily AI budget to stay safely within Cloudflare's 10,000 free Neurons/day
  const maxDaily = Number(env.MAX_DAILY_AI_CALLS || 350);
  const dayKey = `ai_calls:${getTodayKey()}`;
  const currentCalls = Number((await env.DNS_KV.get(dayKey)) || 0);

  if (!force && currentCalls >= maxDaily) {
    return {
      action: 'allow',
      category: 'budget-limit',
      confidence: 0,
      reason: 'سقف مصرف روزانه AI پر شده است (حفاظت از سهمیه رایگان)',
      source: 'budget-guard',
    };
  }

  // Prevent duplicate concurrent AI calls for the same domain
  const lockKey = `lock:${cleanDomain}`;
  if (!force) {
    const locked = await env.DNS_KV.get(lockKey);
    if (locked) {
      return { action: 'allow', category: 'pending', confidence: 0, reason: 'در حال بررسی', source: 'locked' };
    }
    await env.DNS_KV.put(lockKey, '1', { expirationTtl: 120 });
  }

  await env.DNS_KV.put(dayKey, String(currentCalls + 1), { expirationTtl: 172800 });

  const model = env.AI_MODEL || '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
  const threshold = Number(env.AI_BLOCK_CONFIDENCE || 0.8);

  const systemPrompt = `You are a DNS security and ad-blocking classifier.
Given a single domain name, decide whether it is primarily an advertising network, user tracker, telemetry collector, push-ad domain, or malware/phishing domain — versus a normal website, CDN, API, or essential service.
Be conservative: if unsure or if blocking might break a legitimate site, choose "allow".
Reply ONLY with valid JSON, no markdown or extra text:
{"action":"block"|"allow","category":"ad"|"tracker"|"telemetry"|"malware"|"legit","confidence":0.0,"reason":"short Persian reason under 10 words"}`;

  try {
    const aiResp = await env.AI.run(model, {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Domain: ${cleanDomain}` },
      ],
      max_tokens: 90,
      temperature: 0,
    });

    const rawText = String(aiResp?.response || aiResp?.result?.response || '').trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    let parsed = null;
    if (jsonMatch) {
      parsed = JSON.parse(jsonMatch[0]);
    }

    const confidence = Math.max(0, Math.min(1, Number(parsed?.confidence ?? 0.5)));
    const rawAction = parsed?.action === 'block' ? 'block' : 'allow';
    const finalAction = rawAction === 'block' && confidence >= threshold ? 'block' : 'allow';
    const category = String(parsed?.category || (finalAction === 'block' ? 'ad' : 'legit'));
    const reason = String(parsed?.reason || (finalAction === 'block' ? 'تشخیص تبلیغ یا ردیاب توسط AI' : 'دامنه عادی تشخیص داده شد'));

    const verdict = {
      domain: cleanDomain,
      action: finalAction,
      category,
      confidence,
      reason,
      source: 'workers-ai',
      ts: Date.now(),
    };

    // Cache verdict in KV for 30 days (blocked) or 14 days (allowed)
    await env.DNS_KV.put(`verdict:${cleanDomain}`, JSON.stringify(verdict), {
      expirationTtl: finalAction === 'block' ? 2592000 : 1209600,
    });

    await appendRecentLog(env, verdict);
    return verdict;
  } catch (err) {
    const fallback = {
      domain: cleanDomain,
      action: 'allow',
      category: 'error',
      confidence: 0,
      reason: 'خطا در تحلیل هوش مصنوعی',
      source: 'ai-error',
      ts: Date.now(),
    };
    return fallback;
  }
}

/**
 * Appends an event to the lightweight recent-activity feed in KV (max 40 items).
 */
export async function appendRecentLog(env, entry) {
  try {
    const list = (await env.DNS_KV.get('recent:log', { type: 'json' })) || [];
    const filtered = list.filter((item) => item.domain !== entry.domain);
    filtered.unshift({
      domain: entry.domain,
      action: entry.action,
      source: entry.source,
      category: entry.category || '',
      confidence: entry.confidence ?? null,
      reason: entry.reason || '',
      ts: entry.ts || Date.now(),
    });
    await env.DNS_KV.put('recent:log', JSON.stringify(filtered.slice(0, 40)));
  } catch {
    // Non-critical telemetry; ignore KV write races
  }
}

/**
 * Updates daily counters (total / blocked) in KV.
 *
 * KV free tier allows only ~1,000 writes/day, so counters are accumulated
 * in memory and flushed to KV at most once every 5 minutes (as deltas).
 * Writing on every DNS query — the original design — exhausted the daily
 * KV write quota within the first hour of normal browsing.
 * Counts are therefore approximate (an isolate restart loses <5 min),
 * which is acceptable for a personal dashboard.
 */
const memStats = { day: null, total: 0, blocked: 0, lastFlush: 0 };
const STATS_FLUSH_MS = 5 * 60 * 1000;

export async function bumpStats(env, blocked) {
  const today = getTodayKey();
  if (memStats.day !== today) {
    memStats.day = today;
    memStats.total = 0;
    memStats.blocked = 0;
  }
  memStats.total += 1;
  if (blocked) memStats.blocked += 1;

  const now = Date.now();
  if (now - memStats.lastFlush < STATS_FLUSH_MS) return;
  memStats.lastFlush = now;
  const delta = { total: memStats.total, blocked: memStats.blocked };
  memStats.total = 0;
  memStats.blocked = 0;

  try {
    const key = `stats:${today}`;
    const current = (await env.DNS_KV.get(key, { type: 'json' })) || { total: 0, blocked: 0 };
    current.total += delta.total;
    current.blocked += delta.blocked;
    await env.DNS_KV.put(key, JSON.stringify(current), { expirationTtl: 604800 });
  } catch {
    // Non-critical stats; deltas are dropped rather than retried.
  }
}
