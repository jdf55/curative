# Security Policy · سياسة الأمان

Dawai stores health-related personal data, so we take security reports seriously.

## Reporting a vulnerability
**Please do not open a public issue.** Report privately through either channel:
- GitHub: **Security → Report a vulnerability** on this repository (private advisory), or
- Email: **admin@huloolfuture.sa** with the subject `SECURITY: <short title>`

Include the affected endpoint, file or flow, steps to reproduce, and the impact. Please don't access other users' data beyond what you need to show the issue, don't run load or denial-of-service tests, and don't use social engineering.

We aim to acknowledge reports within **3 days** and to fix confirmed high-impact issues as quickly as possible. We're happy to credit you once a fix ships, if you'd like.

## Scope
- Production: `https://mydawai.vercel.app` and its `/api/*` functions
- The Telegram bot `@MyDawaiBot`
- The code in this repository

Out of scope: third-party services themselves (Supabase, Vercel, Google, Telegram), and self-hosted copies run by others.

## Design notes for reviewers
- Postgres Row-Level Security on every user table; server-only tables have no client policies.
- The service role is used only in serverless functions, after the caller is authenticated and scoped to their user id.
- Reminder cron: authenticated with a shared secret stored in Supabase Vault. Telegram webhook: Telegram's secret token header.
- Push and Telegram «taken» actions use short-lived HMAC tokens or chat-to-account binding.
- Strict CSP, `frame-ancestors 'none'`, HSTS, no third-party scripts or trackers.
