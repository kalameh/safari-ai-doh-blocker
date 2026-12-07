# Safari AI DoH Blocker — Tutorial

> فارسی: [TUTORIAL.fa.md](TUTORIAL.fa.md)

Deploy your own AI-assisted DNS-over-HTTPS blocker on the Cloudflare free tier and install it on iOS, macOS, and Android.

## 1. Prerequisites

- A Cloudflare account (free plan)
- Node.js + npm on your computer

## 2. Install dependencies and log in

```bash
npm install
npx wrangler login
```

## 3. Create the KV namespace

```bash
npx wrangler kv namespace create DNS_KV
```

Copy the `id` from the output and replace `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` in `wrangler.toml` with it. KV stores manual rules, cached AI verdicts, daily stats, and the recent-activity log.

## 4. Set the two secrets

Both secrets are set with `wrangler secret put` — their values are never stored in the repository:

```bash
# 1) ADMIN_TOKEN — REQUIRED.
#    The dashboard's admin API (stats, tests, manual rules) authenticates with
#    `Authorization: Bearer <ADMIN_TOKEN>` and is completely DISABLED without it
#    (fail-closed). Pick a long random value.
npx wrangler secret put ADMIN_TOKEN

# 2) DOH_TOKEN — strongly recommended.
#    With it set, DNS is served only from /dns-query/<DOH_TOKEN>, so nobody who
#    discovers your hostname can free-ride on your resolver and AI quota.
npx wrangler secret put DOH_TOKEN
```

## 5. (Optional) Tune `wrangler.toml` vars

| Variable | Meaning | Default |
|---|---|---|
| `PROFILE_NAME` | Name shown for the iOS profile and the PWA | `AI AdBlocker DoH` |
| `AI_MODEL` | Workers AI model used for classification | `@cf/meta/llama-3.1-8b-instruct-fp8-fast` |
| `UPSTREAM_DOH` | Upstream resolver new domains are forwarded to | `https://cloudflare-dns.com/dns-query` |
| `MAX_DAILY_AI_CALLS` | Daily cap on AI classifications | `350` |
| `AI_BLOCK_CONFIDENCE` | Minimum AI confidence for a block verdict | `0.80` |

## 6. Deploy

```bash
npm run deploy
```

Note your worker URL, e.g. `https://safari-ai-doh-blocker.<your-subdomain>.workers.dev`. Your private DoH address is `<worker URL>/dns-query/<DOH_TOKEN>` (or just `<worker URL>/dns-query` if you skipped the token — don't skip it).

## 7. Install on iPhone / iPad (Safari)

1. Open the worker URL in **Safari** (the dashboard only renders its install flow properly in Safari).
2. Tap **«نصب پروفایل سافاری (.mobileconfig)»** and choose **Allow**. This downloads a profile generated for *your* hostname and *your* tokenized path.
3. Go to **Settings → General → VPN & Device Management**, select the downloaded profile, and tap **Install**.
4. From now on, iOS resolves DNS through your worker system-wide.
5. For quick access, use Safari's Share button → **Add to Home Screen** to install the dashboard as a PWA, and log in with your `ADMIN_TOKEN`.

## 8. Install on Mac

Open the worker URL in Safari, download the profile, then install it via **System Settings → Privacy & Security → Profiles** (or double-click the `.mobileconfig` file and confirm in Settings). The same profile also works in the macOS DNS settings once installed.

## 9. Android setup (Intra)

Android has no configuration profiles, and its built-in Private DNS speaks DoT (port 853), which a Worker cannot serve — so on Android you use a DoH client app:

1. Install **Intra** (by Jigsaw/Google, free) from Google Play.
2. Open the dashboard in your phone browser and scroll to the **«نصب در اندروید»** section — it shows your full private DoH URL and a QR code for it.
3. In Intra go to **Settings → DNS over HTTPS Server URL** and paste the URL (or scan the QR code with the phone).
4. Turn Intra on. Alternatives that accept the same URL: Nebulo and RethinkDNS. Chrome for Android can also take it under **Settings → Privacy and security → Use secure DNS**, but that covers Chrome traffic only.

## 10. Using the dashboard

Log in with `ADMIN_TOKEN` to see daily totals and the recent log, test any domain against the AI manually, and add manual block/allow rules (manual rules always win over lists, cache, and AI).

## 11. Common problems

- **Dashboard says the admin API is disabled / everything returns 401** — `ADMIN_TOKEN` is not set on the deployed worker, or the token you typed differs from the secret. Set it with `npx wrangler secret put ADMIN_TOKEN` and redeploy is not needed (secrets apply immediately).
- **DNS lookups return 404** — you set `DOH_TOKEN` but the client/profile uses the bare `/dns-query` path (or an old profile from before the token). Re-download the profile from the dashboard so it contains the tokenized path, and reinstall it.
- **The profile installs but sites stop loading** — check the worker is deployed (`npm run deploy` finished without errors) and that the KV id in `wrangler.toml` is the one you created; a wrong KV id breaks verdict caching and stats.
- **AI classifications never happen** — the Workers AI binding (`[ai]` in `wrangler.toml`) must be present, and the daily cap (`MAX_DAILY_AI_CALLS`) may already be exhausted; the dashboard shows today's AI call count.
- **A legitimate site got blocked** — add a manual *allow* rule for the domain in the dashboard; manual rules outrank every other layer.
