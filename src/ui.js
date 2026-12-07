/**
 * Safari-optimized Persian RTL PWA Dashboard served directly from the Worker.
 */

import { qrSvg } from './qr.js';

export function renderDashboardHtml({ hostname, profileName, authRequired, dohPath = '/dns-query' }) {
  const dohUrl = `https://${hostname}${dohPath}`;
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="${escapeHtml(profileName)}" />
  <meta name="theme-color" content="#0b1220" media="(prefers-color-scheme: dark)" />
  <meta name="theme-color" content="#f4f6fb" media="(prefers-color-scheme: light)" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <title>${escapeHtml(profileName)} — مسدودکننده هوشمند سافاری</title>
  <style>
    :root {
      --bg: #f4f6fb;
      --surface: #ffffff;
      --surface-2: #eef2f9;
      --text: #0f172a;
      --muted: #5b677c;
      --accent: #007aff;
      --accent-hover: #0062cc;
      --danger: #e11d48;
      --success: #059669;
      --border: rgba(15, 23, 42, 0.08);
      --radius: 18px;
      --shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b1220;
        --surface: #131d31;
        --surface-2: #1b2842;
        --text: #f1f5f9;
        --muted: #94a3b8;
        --accent: #3898ff;
        --accent-hover: #60a5fa;
        --danger: #fb7185;
        --success: #34d399;
        --border: rgba(255, 255, 255, 0.08);
        --shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
      }
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Vazirmatn", "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      padding: calc(16px + env(safe-area-inset-top)) 16px calc(32px + env(safe-area-inset-bottom));
      line-height: 1.65;
    }
    .container { max-width: 760px; margin: 0 auto; display: grid; gap: 16px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px;
      box-shadow: var(--shadow);
    }
    .hero {
      background: linear-gradient(135deg, #007aff 0%, #4f46e5 100%);
      color: #fff;
      border: none;
    }
    .hero h1 { margin: 0 0 6px; font-size: 1.35rem; font-weight: 700; }
    .hero p { margin: 0 0 16px; opacity: 0.92; font-size: 0.94rem; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      padding: 11px 18px; border-radius: 12px; border: none; cursor: pointer;
      font-family: inherit; font-size: 0.94rem; font-weight: 600; text-decoration: none;
      transition: transform 0.12s ease, opacity 0.15s ease;
    }
    .btn:active { transform: scale(0.98); }
    .btn-white { background: #fff; color: #0f172a; }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-danger { background: var(--danger); color: #fff; }
    .btn-success { background: var(--success); color: #fff; }
    .btn-ghost { background: var(--surface-2); color: var(--text); }
    .btn-sm { padding: 7px 12px; font-size: 0.82rem; border-radius: 9px; }

    .doh-box {
      margin-top: 12px;
      background: rgba(255,255,255,0.16);
      padding: 8px 12px;
      border-radius: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.82rem;
      direction: ltr;
      text-align: left;
      word-break: break-all;
    }
    .stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .stat {
      background: var(--surface-2);
      border-radius: 14px;
      padding: 12px;
      text-align: center;
    }
    .stat-val { font-size: 1.35rem; font-weight: 700; display: block; }
    .stat-lbl { font-size: 0.78rem; color: var(--muted); }

    h2 { margin: 0 0 12px; font-size: 1.05rem; }
    .steps { margin: 0; padding-right: 20px; font-size: 0.9rem; color: var(--muted); }
    .steps li { margin-bottom: 6px; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; }
    input[type="text"], input[type="password"] {
      flex: 1; min-width: 180px;
      padding: 10px 12px; border-radius: 11px;
      border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
      font-family: inherit; font-size: 0.92rem; direction: ltr; text-align: left;
    }
    .result-box {
      margin-top: 12px; padding: 12px; border-radius: 12px;
      background: var(--surface-2); font-size: 0.88rem; display: none;
    }
    .log-list { display: grid; gap: 8px; }
    .log-item {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding: 10px 12px; border-radius: 12px; background: var(--surface-2);
      flex-wrap: wrap;
    }
    .log-domain {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.86rem; font-weight: 600; direction: ltr; word-break: break-all;
    }
    .log-meta { font-size: 0.78rem; color: var(--muted); }
    .badge {
      padding: 3px 9px; border-radius: 999px; font-size: 0.74rem; font-weight: 600;
    }
    .badge-block { background: rgba(225, 29, 72, 0.16); color: var(--danger); }
    .badge-allow { background: rgba(5, 150, 105, 0.16); color: var(--success); }
    .muted { color: var(--muted); font-size: 0.85rem; }
  </style>
</head>
<body>
  <div class="container">
    <section class="card hero">
      <h1>${escapeHtml(profileName)}</h1>
      <p>مسدودکننده هوشمند تبلیغات و ردیاب‌ها برای سافاری با Cloudflare Workers AI و نصب مستقیم پروفایل DoH روی آیفون، آیپد و مک.</p>
      <div class="hero-actions">
        <a class="btn btn-white" href="/profile.mobileconfig">نصب پروفایل سافاری (.mobileconfig)</a>
        <button class="btn btn-ghost" style="background:rgba(255,255,255,0.2);color:#fff" onclick="copyDoh()">کپی آدرس DoH</button>
      </div>
      <div class="doh-box" id="dohUrl">${escapeHtml(dohUrl)}</div>
    </section>

    <section class="card">
      <h2>آمار امروز</h2>
      <div class="stats-grid">
        <div class="stat"><span class="stat-val" id="statTotal">—</span><span class="stat-lbl">کل درخواست DNS</span></div>
        <div class="stat"><span class="stat-val" id="statBlocked">—</span><span class="stat-lbl">مسدودشده</span></div>
        <div class="stat"><span class="stat-val" id="statAi">—</span><span class="stat-lbl">تحلیل هوش مصنوعی</span></div>
      </div>
    </section>

    <section class="card">
      <h2>نصب در اندروید</h2>
      <p class="muted">اندروید فایل پروفایل ندارد و تنظیم داخلی Private DNS آن فقط DoT است و با این سرویس کار نمی‌کند؛ راه درست، اپ <strong>Intra</strong> (ساختهٔ Jigsaw/گوگل، رایگان) است:</p>
      <ol class="steps">
        <li>اپ <strong>Intra</strong> را از گوگل‌پلی نصب کنید.</li>
        <li>در Intra به <strong>Settings &gt; DNS over HTTPS Server URL</strong> بروید و آدرس DoH بالا را وارد کنید (یا QR زیر را با گوشی اسکن کنید).</li>
        <li>به صفحه اصلی برگردید و کلید اتصال را روشن کنید؛ از آن به بعد DNS کل گوشی از همین سرویس رد می‌شود.</li>
      </ol>
      <div style="text-align:center;margin-top:12px">
        <div style="display:inline-block;background:#fff;padding:10px;border-radius:14px;line-height:0">${qrSvg(dohUrl)}</div>
        <p class="muted" style="margin-top:8px">اسکن با دوربین گوشی — آدرس DoH</p>
      </div>
      <p class="muted">جایگزین‌ها: اپ‌های Nebulo و RethinkDNS هم همین آدرس را می‌گیرند. داخل کروم اندروید هم از Settings &gt; Privacy and security &gt; Use secure DNS می‌شود آدرس را داد، ولی فقط ترافیک خود کروم را پوشش می‌دهد.</p>
    </section>

    ${
      authRequired
        ? `<section class="card">
      <h2>رمز مدیریت داشبورد</h2>
      <div class="row">
        <input type="password" id="adminToken" placeholder="ADMIN_TOKEN را وارد کنید" />
        <button class="btn btn-primary" onclick="saveToken()">ذخیره رمز</button>
      </div>
    </section>`
        : `<section class="card">
      <h2>⚠️ رمز مدیریت تنظیم نشده است</h2>
      <p class="muted">API مدیریت (آمار، تست دامنه و قانون دستی) تا وقتی سکرت ADMIN_TOKEN تنظیم نشود، برای امنیت کاملاً غیرفعال است: npx wrangler secret put ADMIN_TOKEN</p>
    </section>`
    }

    <section class="card">
      <h2>تست دامنه با هوش مصنوعی و قانون دستی</h2>
      <div class="row">
        <input type="text" id="domainInput" placeholder="مثلاً: ads.example.com" />
        <button class="btn btn-primary" onclick="testDomain()">تحلیل با AI</button>
        <button class="btn btn-danger" onclick="setRule('block')">مسدود کن</button>
        <button class="btn btn-success" onclick="setRule('allow')">مجاز کن</button>
      </div>
      <div class="result-box" id="testResult"></div>
    </section>

    <section class="card">
      <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px">
        <h2 style="margin:0">آخرین تصمیم‌های هوش مصنوعی</h2>
        <button class="btn btn-ghost btn-sm" onclick="loadDashboard()">بروزرسانی</button>
      </div>
      <div class="log-list" id="logList">
        <p class="muted">در حال بارگذاری...</p>
      </div>
    </section>

    <section class="card">
      <h2>راهنمای نصب در سافاری iOS و macOS</h2>
      <ol class="steps">
        <li>در مرورگر <strong>Safari</strong> دکمه «نصب پروفایل سافاری» در بالا را بزنید و گزینه <strong>Allow</strong> را انتخاب کنید.</li>
        <li>در آیفون به <strong>Settings &gt; General &gt; VPN &amp; Device Management</strong> بروید و پروفایل دانلودشده را <strong>Install</strong> کنید.</li>
        <li>در مک، روی فایل دانلودشده دوبار کلیک کرده و از بخش <strong>System Settings &gt; Profiles</strong> آن را نصب کنید.</li>
        <li>برای دسترسی سریع، از دکمه Share سافاری گزینه <strong>Add to Home Screen</strong> را بزنید.</li>
      </ol>
    </section>
  </div>

  <script>
    function getHeaders() {
      const h = { 'Content-Type': 'application/json' };
      const token = localStorage.getItem('doh_admin_token');
      if (token) h['Authorization'] = 'Bearer ' + token;
      return h;
    }

    function saveToken() {
      const val = document.getElementById('adminToken').value.trim();
      localStorage.setItem('doh_admin_token', val);
      alert('رمز در مرورگر ذخیره شد.');
      loadDashboard();
    }

    function copyDoh() {
      const txt = document.getElementById('dohUrl').textContent.trim();
      navigator.clipboard?.writeText(txt).then(() => alert('آدرس DoH کپی شد.'));
    }

    async function loadDashboard() {
      try {
        const res = await fetch('/api/dashboard', { headers: getHeaders() });
        if (!res.ok) throw new Error('خطا در دریافت اطلاعات');
        const data = await res.json();
        document.getElementById('statTotal').textContent = data.stats.total ?? 0;
        document.getElementById('statBlocked').textContent = data.stats.blocked ?? 0;
        document.getElementById('statAi').textContent = (data.aiCallsToday ?? 0) + ' / ' + (data.maxDailyAiCalls ?? 350);

        const list = document.getElementById('logList');
        if (!data.recent || data.recent.length === 0) {
          list.innerHTML = '<p class="muted">هنوز دامنه جدیدی تحلیل نشده است. پس از نصب پروفایل، نتایج اینجا نمایش داده می‌شوند.</p>';
          return;
        }
        list.innerHTML = data.recent.map(item => \`
          <div class="log-item">
            <div>
              <div class="log-domain">\${esc(item.domain)}</div>
              <div class="log-meta">\${esc(item.reason || '')} • \${esc(item.source || '')}\${item.confidence != null ? ' (' + Math.round(item.confidence * 100) + '%)' : ''}</div>
            </div>
            <div class="row" style="align-items:center">
              <span class="badge \${item.action === 'block' ? 'badge-block' : 'badge-allow'}">\${item.action === 'block' ? 'مسدود' : 'مجاز'}</span>
              <button class="btn btn-ghost btn-sm" onclick="quickToggle('\${esc(item.domain)}', '\${item.action === 'block' ? 'allow' : 'block'}')">\${item.action === 'block' ? 'آزاد کن' : 'بلاک کن'}</button>
            </div>
          </div>
        \`).join('');
      } catch (e) {
        document.getElementById('logList').innerHTML = '<p class="muted">امکان دریافت لاگ نبود (در صورت فعال بودن رمز، آن را وارد کنید).</p>';
      }
    }

    async function testDomain() {
      const domain = document.getElementById('domainInput').value.trim();
      if (!domain) return;
      const box = document.getElementById('testResult');
      box.style.display = 'block';
      box.textContent = 'در حال تحلیل با Cloudflare Workers AI...';
      try {
        const res = await fetch('/api/test', {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ domain })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'خطا');
        box.innerHTML = '<strong>نتیجه:</strong> ' + (data.action === 'block' ? 'مسدود (Block)' : 'مجاز (Allow)') +
          ' | <strong>دسته:</strong> ' + esc(data.category || '-') +
          ' | <strong>اطمینان:</strong> ' + Math.round((data.confidence || 0) * 100) + '%' +
          '<br/><strong>دلیل:</strong> ' + esc(data.reason || '-');
        loadDashboard();
      } catch (e) {
        box.textContent = 'خطا: ' + e.message;
      }
    }

    async function setRule(action) {
      const domain = document.getElementById('domainInput').value.trim();
      if (!domain) return;
      await quickToggle(domain, action);
    }

    async function quickToggle(domain, action) {
      const res = await fetch('/api/rule', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ domain, action })
      });
      if (res.ok) {
        const box = document.getElementById('testResult');
        box.style.display = 'block';
        box.textContent = 'قانون دستی برای ' + domain + ' روی «' + (action === 'block' ? 'مسدود' : 'مجاز') + '» ذخیره شد.';
        loadDashboard();
      } else {
        alert('خطا در ذخیره قانون (رمز مدیریت را بررسی کنید).');
      }
    }

    function esc(s) {
      return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    loadDashboard();
  </script>
</body>
</html>`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
