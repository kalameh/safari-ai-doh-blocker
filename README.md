# Safari AI DoH Blocker

> فارسی: [README.fa.md](README.fa.md)

A personal, self-learning **DNS-over-HTTPS (DoH)** ad & tracker blocker for Safari on iPhone, iPad, and Mac, running on the free tier of **Cloudflare Workers**, **Cloudflare KV**, and **Workers AI**.

## Features

- **One-tap install on iOS/macOS:** the worker generates a signed-format `.mobileconfig` profile for your own hostname (with no bogus `ServerAddresses` — iOS resolves the DoH hostname itself).
- **Zero added latency:** new domains are answered immediately through the upstream resolver (`https://cloudflare-dns.com/dns-query`); AI classification happens in the background (`ctx.waitUntil`) and the verdict is cached in KV.
- **Layered, quota-friendly decisions:** manual rules → static allowlist (Apple/Safari system domains) → static blocklist (major global and Persian ad/tracker networks) → cached verdicts → a subdomain heuristic → Workers AI (Llama) with a confidence threshold — all before spending any of the free AI budget, which is additionally capped by `MAX_DAILY_AI_CALLS`.
- **Persian RTL dashboard (PWA):** daily stats, a recent-activity log, manual per-domain AI tests, manual block/allow rules, and an Android setup section with a QR code of your private DoH URL.
- **Private by design:** set `DOH_TOKEN` and your resolver only answers on the secret path `/dns-query/<DOH_TOKEN>`; set `ADMIN_TOKEN` (required) or the admin API stays completely disabled — it fails closed.

## Requirements

- A Cloudflare account (free plan is enough)
- Node.js and npm (for wrangler)

## Quick start

```bash
npm install
npx wrangler login
npx wrangler kv namespace create DNS_KV   # put the returned id in wrangler.toml
npx wrangler secret put ADMIN_TOKEN       # required
npx wrangler secret put DOH_TOKEN         # recommended: makes your DoH URL private
npm run deploy
```

Then open your worker URL in Safari and install the profile. The full walkthrough — including iOS profile installation and Android (Intra) setup — is in [docs/TUTORIAL.md](docs/TUTORIAL.md).

## License

MIT — see [LICENSE](LICENSE). Copyright (c) Kalameh.
