# مسدودکننده هوشمند تبلیغات سافاری (Cloudflare Workers + Workers AI DoH)

> English: [README.md](README.md)

این پروژه یک سرویس **DNS-over-HTTPS (DoH)** اختصاصی و خودآموز برای سافاری (آیفون، آیپد و مک) است که روی پلن رایگان **Cloudflare Workers**، **Cloudflare KV** و **Workers AI** اجرا می‌شود.

## ویژگی‌ها

- **نصب یک‌کلیکی روی سافاری و iOS/macOS:** تولید خودکار فایل `.mobileconfig` برای هاست خودتان (بدون `ServerAddresses` اشتباه؛ iOS نام هاست DoH را خودش resolve می‌کند).
- **بدون افت سرعت:** دامنه‌های جدید ابتدا بدون تأخیر از طریق ریزولور بالادستی پاسخ داده می‌شوند و تحلیل هوش مصنوعی در پس‌زمینه (`ctx.waitUntil`) انجام و در KV کش می‌شود.
- **مدیریت سهمیه رایگان Workers AI:** تصمیم‌گیری لایه‌ای — قوانین دستی ← لیست مجاز دامنه‌های سیستمی اپل/سافاری ← لیست مسدود شبکه‌های تبلیغاتی جهانی و ایرانی ← verdict کش‌شده ← هیوریستیک زیردامنه‌ها ← Workers AI با آستانه اطمینان — و سقف مصرف روزانه قابل تنظیم (`MAX_DAILY_AI_CALLS`) برای حفظ سهمیه رایگان.
- **داشبورد PWA فارسی مخصوص سافاری:** مشاهده آمار روزانه و لاگ فعالیت‌های اخیر، تست دستی هر دامنه با AI، افزودن قانون دستی Block/Allow، و بخش نصب اندروید با QR آدرس خصوصی DoH شما.
- **طراحی‌شده برای حریم خصوصی:** با تنظیم `DOH_TOKEN`، ریزولور فقط از مسیر محرمانه `/dns-query/<DOH_TOKEN>` سرو می‌شود؛ و بدون `ADMIN_TOKEN` (الزامی) API مدیریت برای امنیت کاملاً غیرفعال است.

## پیش‌نیازها

- یک حساب Cloudflare (پلن رایگان کافی است)
- Node.js و npm (برای wrangler)

## راه‌اندازی سریع

```bash
npm install
npx wrangler login
npx wrangler kv namespace create DNS_KV   # آی‌دی خروجی را در wrangler.toml بگذارید
npx wrangler secret put ADMIN_TOKEN       # الزامی
npx wrangler secret put DOH_TOKEN         # پیشنهادی: آدرس DoH شما را خصوصی می‌کند
npm run deploy
```

بعد آدرس ورکر را در سافاری باز کنید و پروفایل را نصب کنید. راهنمای کامل — شامل نصب پروفایل iOS و راه‌اندازی اندروید (Intra) — در [docs/TUTORIAL.fa.md](docs/TUTORIAL.fa.md) است.

## مجوز

MIT — فایل [LICENSE](LICENSE) را ببینید. © Kalameh
