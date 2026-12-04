<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="دوائي" />

# دوائي · Dawai

**Arabic-first medication reminder with an AI assistant, designed for older adults.**
**تذكير بمواعيد الأدوية بالعربي، مع مساعد ذكي، ومصمم لكبار السن.**

[![CI](https://github.com/jdf55/dawai/actions/workflows/ci.yml/badge.svg)](https://github.com/jdf55/dawai/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![Live](https://img.shields.io/badge/live-mydawai.vercel.app-0B5D45)](https://mydawai.vercel.app)
[![Telegram bot](https://img.shields.io/badge/Telegram-@MyDawaiBot-229ED9)](https://t.me/MyDawaiBot)

[**mydawai.vercel.app**](https://mydawai.vercel.app) · [العربية](#بالعربي) · [English](#english)

<img src="docs/screenshots/today.jpg" width="200" alt="Today" /> <img src="docs/screenshots/grouped.jpg" width="200" alt="Take them all" /> <img src="docs/screenshots/assistant.jpg" width="200" alt="AI assistant" /> <img src="docs/screenshots/insights.jpg" width="200" alt="Reports" />

</div>

> [!WARNING]
> دوائي أداة تنظيم وتذكير، وليس بديلًا عن الطبيب أو الصيدلي. Dawai is an organiser and reminder, **not medical advice**. Always confirm with a doctor or pharmacist. Emergency in Saudi Arabia: **997**.

---

## بالعربي

### ماذا يقدم؟
- **تذكير في الموعد حتى والتطبيق مقفل:** إشعارات على الجوال أو رسائل **تيليجرام**، مع تذكير ثانٍ إذا نسيت، وزر «أخذته» من الإشعار نفسه.
- **صوّر العلبة أو الوصفة:** يقرأ الاسم والتركيز والجرعة والمدة، وأنت تراجع قبل الحفظ.
- **مساعد ذكي يفهم العربي (نصًا أو صوتًا):** «بديت بنادول مرتين باليوم لمدة 5 أيام»، فيجهّز الإجراء ويعرضه عليك قبل التنفيذ.
- **مواعيد مرتبطة بروتينك:** قبل الفطور، بعد العشاء، قبل النوم. إذا تغيّر روتينك تتغير المواعيد تلقائيًا.
- **أدوية تؤخذ معًا:** تذكير واحد لكل الأدوية التي موعدها واحد، وزر «أخذتها كلها».
- **أدوية يلزم بينها وقت:** مثل الحديد والكالسيوم. ينبهك إذا تقاربت المواعيد، ويقترح التعديل بضغطة.
- **«كل عدد ساعات من آخر جرعة»:** مثل 4 حبات كل 24 ساعة، تُحسب من وقت أخذك الفعلي.
- **فحص التداخلات:** يعتمد على نشرات الأدوية الرسمية (openFDA).
- **مدرب الالتزام:** يحلل التزامك ويقترح أوقاتًا أنسب.
- **لكبار السن:** 4 أحجام للخط، تباين عالٍ، أزرار كبيرة، وقراءة الردود بصوت مسموع.
- **خصوصية:** دخول بحساب Google، وعزل كامل لبيانات كل مستخدم، وصور خاصة، وتصدير البيانات، وحذف الحساب نهائيًا.

### جرّبه
افتح [mydawai.vercel.app](https://mydawai.vercel.app) وسجّل الدخول بحساب Google. على الآيفون أضفه للشاشة الرئيسية حتى تصلك التنبيهات، أو اربطه بتيليجرام من الإعدادات.

---

## English

### Features
| | |
|---|---|
| ⏰ **Reliable reminders** | Web Push (works with the app closed) and a Telegram bot, follow-up reminders, «taken» straight from the notification |
| 📷 **Photo reading** | Reads a box or prescription (name, strength, dose, frequency, duration); the user reviews before saving |
| 🤖 **Agentic assistant** | Arabic chat or voice; proposes typed actions (add, reschedule, pause, log, keep-apart, check) that the user confirms |
| 🕰️ **Routine-anchored times** | «before breakfast», «before sleep», …; times move when the routine changes |
| 💊 **Grouped doses** | One reminder per time slot with «took them all» |
| ↔️ **Keep-apart rules** | Clash detection with one-tap fixes; suggested from FDA label text |
| 🔁 **Interval schedules** | «every N hours from the last dose actually taken», with dose count |
| 🛡️ **Interaction check** | Grounded in openFDA drug label text, severity levels, food notes |
| 📈 **Adherence coach** | Patterns by time of day / weekday, suggested reminder-time changes |
| ♿ **Accessibility** | 4 text sizes (19px base), high contrast, dark mode, 56px targets, read-aloud, RTL-first |
| 🔐 **Privacy** | Google sign-in, Postgres RLS on every table, private photo storage with signed URLs, EXIF stripped on device, export & delete |

### Architecture
```mermaid
flowchart LR
  U[PWA · React + Vite] -->|RLS, PKCE| S[(Supabase\nPostgres · Auth · Storage)]
  U -->|Bearer JWT| F[Vercel Functions /api]
  F --> G[Google Gemini\nInteractions API]
  F --> O[openFDA labels]
  C[pg_cron every minute] -->|secret header| R[/api/cron/reminders/]
  R --> P[Web Push]
  R --> T[Telegram Bot API]
  T -->|webhook + secret| W[/api/telegram/webhook/]
```

| Layer | Tech |
|---|---|
| App | React 18, TypeScript, Vite, `vite-plugin-pwa` (custom service worker) |
| API | Vercel Functions (Node) in [`api/`](api) |
| Data | Supabase (Postgres + RLS, Auth with Google, private Storage), migrations in [`supabase/migrations`](supabase/migrations) |
| AI | Gemini via the Interactions API, JSON-schema outputs, fast model chain with fallback ([`api/_lib/gemini.ts`](api/_lib/gemini.ts)) |
| Scheduling | `pg_cron` + `pg_net` call the reminder function every minute; pure, tested schedule logic in [`shared/schedule.ts`](shared/schedule.ts) |

```
src/          React app (pages, components, state, lib)
api/          serverless functions: ai/*, cron/reminders, dose/quick, telegram/*, push/test, account/delete
shared/       pure schedule / adherence / interval logic shared by app and server (+ tests)
supabase/     config and SQL migrations (schema, RLS, storage policies, cron RPCs)
legacy/       the original single-file version
```

### Self-hosting
You need free accounts on **Supabase**, **Vercel** and **Google AI Studio** (Gemini key), plus a Google OAuth client. Telegram is optional.

```bash
git clone https://github.com/jdf55/dawai && cd dawai
npm install
cp .env.example .env.local        # fill in the values (see comments in the file)
npx web-push generate-vapid-keys  # for VITE_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY

supabase link --project-ref <your-ref>
supabase db push                  # schema, RLS, storage, cron RPCs
# edit supabase/config.toml (site_url, redirect URLs) then:
supabase config push              # enables Google sign-in

vercel link && vercel env add …   # same variables as .env.local
vercel deploy --prod
```
Then schedule the reminder job (SQL, once). Store your `CRON_SECRET` in Supabase Vault as `dawai_cron_secret`:
```sql
select cron.schedule('dawai-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://<your-domain>/api/cron/reminders',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'dawai_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 25000);
$$);
```
Optional Telegram: create a bot with @BotFather, set `TELEGRAM_*` variables, then call `setWebhook` with `secret_token = TELEGRAM_WEBHOOK_SECRET`.

### Development
```bash
npm run dev        # UI (use `vercel dev` to also run /api)
npm test           # schedule logic tests (vitest)
npm run typecheck
npm run build
```

### Contributing
Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see [SECURITY.md](SECURITY.md) and **do not** open a public issue.

### License
[GNU AGPL-3.0](LICENSE). If you run a modified version as a network service, you must make your source available to its users. Provided **without any warranty**. This is not a medical device and does not give medical advice.

<div align="center"><sub>Made with care in Saudi Arabia 🇸🇦 · <a href="mailto:admin@huloolfuture.sa">admin@huloolfuture.sa</a></sub></div>
