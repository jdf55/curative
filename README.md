# دوائي — Dawai v2

A free, Arabic-first medication reminder for Saudi users, designed with older adults in mind.
Live: **https://mydawai.vercel.app**

## What it does
- **Reminders that work with the app closed**: Web Push sent at each dose time, plus an optional second reminder. You can tap «أخذته» on the notification itself.
- **Photo reading**: photograph a box or prescription, and the AI fills in the name, strength, dose, times and duration. The user reviews everything before saving.
- **Telegram reminders** (optional, [@MyDawaiBot](https://t.me/MyDawaiBot)): link the account from Settings with a one-time code. Reminders arrive with «أخذته» and «تخطي» buttons that log the dose. Send `/stop` to unlink.
- **Agentic assistant**: Arabic chat or voice. It proposes actions (add, reschedule, pause, log a dose, check interactions), and each one is shown as a card the user must confirm.
- **Interaction check**: based on official FDA label text (openFDA), with severity levels, food notes and a clear safety disclaimer.
- **Adherence coach**: patterns by time of day and weekday, plus practical tips. It can suggest reminder-time changes, which the user applies with one tap.
- **For older users**: 4 text sizes (base 19px), high-contrast mode, dark mode, 56px buttons, read-aloud, Hijri and Gregorian dates.
- **Privacy**: Google sign-in only, row-level security on every table, a private photo bucket with short-lived signed URLs, EXIF stripped on the device, full data export, and one-tap account deletion.

## Stack (all on free tiers)
| Layer | Choice |
|---|---|
| Web app | Vite + React 18 + TypeScript, PWA (`vite-plugin-pwa`, custom `src/sw.ts`) |
| API | Vercel Functions in `api/` (Node) |
| Auth / DB / Storage | Supabase project `stvaxwzghsfewdpgdswj` (eu-central-1), Google OAuth |
| AI | Google Gemini API, free tier, Interactions API, fast model chain with fallback (`api/_lib/gemini.ts`) |
| Scheduler | Supabase `pg_cron` calls `/api/cron/reminders` every minute; the secret is stored in Supabase Vault |
| Drug data | openFDA drug label API (no key needed) |

## Project layout
```
src/            React app (pages, components, state, lib)
api/            serverless functions: ai/*, cron/reminders, dose/quick, push/test, account/delete
shared/         pure schedule/adherence logic used by both (with tests)
supabase/       config + migrations (schema, RLS, storage policies, cron RPCs)
legacy/         the original single-file version (kept for reference)
docs/           market review + session log
```

## Run locally
```bash
npm install
vercel env pull .env.local   # or fill .env.local by hand (see below)
npm run dev                  # UI only; /api needs `vercel dev`
npm test                     # schedule logic tests
npm run build
```

Environment variables (set in Vercel → Production):
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `QUICKLOG_SECRET`.
Telegram: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`. The webhook points at `/api/telegram/webhook` with that secret, set once via `setWebhook`.
Optional: `AI_DAILY_LIMIT` (default 60 AI calls per user per day), `OPENFDA_API_KEY`, `GEMINI_CHAIN_FAST`, `GEMINI_CHAIN_SMART`, `ALLOWED_ORIGINS`.

## Deploy
```bash
supabase db push           # migrations
vercel deploy --prod
```
The Google OAuth client lives in Google Cloud project "Dawai" (`gen-lang-client-0942836090`). Its consent screen is published ("In production"), with the redirect `https://stvaxwzghsfewdpgdswj.supabase.co/auth/v1/callback`.

## Known limits
- **Gemini free tier:** rate-limited, and Google may use inputs to improve its products. Users are told this and must opt in.
- **iPhone push:** only works after "Add to Home Screen" (iOS 16.4+). Onboarding explains the steps.
- **Data location:** data is hosted in Frankfurt (EU), and users consent to the cross-border transfer in the privacy policy.
