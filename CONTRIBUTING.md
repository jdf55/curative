# Contributing to Dawai · المساهمة في دوائي

Thank you for helping. Dawai is used by real patients, many of them older adults, so **safety, privacy and clarity come before features**.

## Ground rules
- **No medical advice in code or copy.** Never add text that tells a user to start, stop or change a medicine. Information features always end with "check with your doctor or pharmacist".
- **Arabic first.** All user-facing text is Arabic (RTL), in clear, simple language for older readers. Keep terms consistent: دواء، جرعة، تذكير، أخذته، تخطي، تراجع (undo)، إلغاء (cancel).
- **Accessibility is not optional.** Touch targets ≥ 44px (primary buttons 56px), visible focus, labels on every control, WCAG AA contrast in light, dark and high-contrast modes, and correct layout at the largest text size.
- **Privacy.** Don't send personal identifiers (name, email) to third parties. Every new table needs RLS. Photos stay in the private bucket.
- **The AI proposes and the user confirms.** Model output never writes data directly; it becomes a typed action shown to the user.

## Workflow
1. Open an issue first for anything bigger than a small fix.
2. Fork, create a branch (`feat/…`, `fix/…`), and keep PRs focused.
3. Run before pushing:
   ```bash
   npm run typecheck && npm test && npm run build
   ```
4. Database changes go in a **new** migration under `supabase/migrations/`. Never edit an applied one.
5. Logic shared by the app and the cron belongs in `shared/` with tests in `shared/*.test.ts`.
6. Fill in the PR template, including screenshots (light and dark, largest text size) for UI changes.

## Local setup
See **Self-hosting** and **Development** in the [README](README.md). Use your own Supabase project for development; never point a dev build at production.

## Code style
TypeScript strict, functional React components, no new dependencies without a reason. Comments explain *why*, not *what*.

By contributing you agree that your contributions are licensed under the [AGPL-3.0](LICENSE) and that you follow our [Code of Conduct](CODE_OF_CONDUCT.md).
