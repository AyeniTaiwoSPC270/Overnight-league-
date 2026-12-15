# Overnight League

Website for the 8-player FIFA league in Lagos. Replaces the spreadsheet. React + Vite + Tailwind, Supabase (Postgres, RPC, Realtime), hosted on Vercel.

## Run it now (demo mode, no setup)

```bash
npm install
npm run dev
```

With no Supabase keys the site runs on fake data stored in your browser. Admin PIN `1234`, every player PIN `1111`. Handy for trying everything.

## Set up the real thing

1. Create a Supabase project.
2. SQL editor: run `supabase/schema.sql`, then `supabase/seed.sql` (Season 2, 8 placeholder players, 56 fixtures, 14 slots).
3. **Set your admin PIN** (nobody has a PIN until you do this). Pick your own 4 to 6 digits:
   ```sql
   update players set pin_hash = extensions.crypt('YOUR_PIN', extensions.gen_salt('bf')) where is_admin;
   ```
4. Copy `.env.example` to `.env.local` and fill in the project URL and anon key (Project settings, API). Run `npm run dev`.
5. Open **Admin**, unlock with your PIN, then on **Players**: rename each player, set their clubs (any number), and set their PIN. Tell each player their PIN privately. Forgot a PIN? Set a new one there; there is no self-service reset.

## Deploy (Vercel)

Import the repo, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables in Vercel (never in the repo). `vercel.json` already handles page refreshes.

## How it works

- Players submit scores with their PIN. Nothing counts until the admin approves it. A new submission for a match replaces the pending one.
- All writes go through Postgres functions that check the PIN. PINs are bcrypt-hashed and the browser cannot read the hash. 5 wrong tries locks that account for 15 minutes.
- Standings, awards, head-to-head and ratings are computed in `src/lib/stats.js` from approved matches only. Nothing is stored, so nothing can drift.
- The big screen updates live through Supabase Realtime.
- `supabase/seed.sql` is generated: change `src/lib/fixtures.js`, then `npm run seed`.

## Commands

`npm run dev` · `npm run build` · `npm test` (fixtures and stats unit tests) · `npm run seed`

## Settings you may want to change

- Can players predict their own match (Phase 2)? `update app_config set value='false' where key='predict_own_match';`
- Form trend thresholds, Golden Glove minimum games: top of `src/lib/stats.js`.

## Status

Phase 1 is built (home, table, fixtures, submit, approvals, profiles, head-to-head, awards, admin). Not built yet: Phase 2 pages (Predictions screen, Title race; the database side of predictions exists) and Phase 3 (Seasons, all-time stats, Hall of fame).
