# Claude notes for Zirr POS

Zirr POS is the React (Vite + TypeScript) and Electron app of Arandas Tech's Zirr line, on the shared Zirr Supabase project. Arabic first, English second.

## Reviews and skills

- React changes: use `/react-review` (or the `react-reviewer` agent) and `/react-build` for build errors, if the ECC pack is installed.
- SQL and Supabase changes: use the `database-reviewer` agent or `postgres-patterns`. RLS on every table, `(select auth.uid())` in policies.
- Translations: follow `i18n-sync` against `src/locales/ar` and `src/locales/en`.

## Before a PR

- `npm run lint` (tsc + eslint)
- `npm run format:check` (Prettier, Markdown included)
- `npm run check:locales` (every key in Arabic and English)
- `npm run check:money` (sales, refunds, table bills and shifts add up)
- `npm run check:sync` (syncing never loses a sale or empties a till)
- `npm run check:updates` (a till always opens, and installs only what the release workflow built)
- `npm run check:design` and `npm run check:touch` (colours, corners, heights and titles come from `src/index.css`; buttons a finger can hit and text that can be read; without a screen, `xvfb-run -a npm run check:touch`)
- `npm run check:cloud-schema` and `npm run check:cloud-sql` when `supabase/` changes
- `npm run build`, then `npm run perf:check` (bundle budget; reads `dist/`)

Publishing a version updates every installed till at its next opening (README, "How a till updates itself"). Don't rename `.github/workflows/build-windows.yml`, and never weaken `electron/updateTrust.json`.

CI runs these on GitHub Actions; if Actions is unavailable (billing), run them by hand and post the results on the PR. Never commit `.env` or a Supabase service-role key.
