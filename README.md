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

- Players submit scores with their PIN. Nothing counts until the admin approves it, unless the admin switches on **auto mode** (Admin, Approvals): then a score counts the moment it is sent, and the admin fixes a wrong one in Results. A new submission for a match replaces the pending one.
- All writes go through Postgres functions that check the PIN. PINs are bcrypt-hashed and the browser cannot read the hash. 5 wrong tries locks that account for 15 minutes.
- Standings, awards, head-to-head and ratings are computed in `src/lib/stats.js` from approved matches only. Nothing is stored, so nothing can drift.
- The big screen updates live through Supabase Realtime.
- `supabase/seed.sql` is generated: change `src/lib/fixtures.js`, then `npm run seed`.

## Commands

`npm run dev` · `npm run build` · `npm test` (fixtures and stats unit tests) · `npm run seed`

## Settings you may want to change

- Can players predict their own match (Phase 2)? `update app_config set value='false' where key='predict_own_match';`
- Form trend thresholds, Golden Glove minimum games: top of `src/lib/stats.js`.

## Pages

Home, Table, Fixtures, Submit score, Players and profiles, Head-to-head, Awards, **Predictions**, **Title race**, **Seasons**, **All-time**, **Hall of fame**, Admin.

- **Predictions:** players unlock with their PIN, predict every match in a slot before the admin starts it (Admin, Slots). 3 points for the exact score, 1 for the right result. Picks stay hidden from everyone else until the slot starts, enforced in the database.
- **Admin, Predictions tab:** the admin sees every pick by every player, including hidden ones, and who has not predicted yet.
- **Title race:** points each player can still reach, who can still win, who is out, and points the leader needs to clinch.
- **Growing a season:** Admin, Fixtures. Add another cycle (a copy of cycle 1; home and away swap on even cycles), add a custom slot with the pairings you pick (a player once per slot), or remove the last slot if nothing in it has been played.
- **Seasons:** Admin, Seasons. Finish the current season, add any new players, pick an even number of players and start the next season. Fixtures are generated (circle method) and clubs carry over. Finished seasons stay in the archive.
- **All-time / Hall of fame:** titles, summed table, combined head-to-head, and each season's champion and award winners.
- **Power ranking and player cards:** All-time Elo (`src/lib/elo.js`): everyone starts at 1500, beating a stronger player or winning by more earns more. Each player gets a gold, silver or bronze card (overall from Elo, six ratings compared with the league average of 72) on their page and as a Share card.
- **Deadlines and forfeits:** Admin, Slots sets a deadline per slot; Home and Fixtures count down to it. Admin, Results has "didn't show" buttons for a 3-0 forfeit (shown as FF).
- **Reminders:** Admin, Reminders has ready messages for the WhatsApp group (the slot's fixtures, who still has to play, the last slot's results). Open WhatsApp fills the text in; pick the group and send.
- **Slot recaps:** once every game in a slot has a result, Home and Fixtures play a short story of that slot. `npm run voice` records its lines like the season recaps.

## Updating an existing database

`supabase/schema.sql` is the full install for an empty project. If your project already has the earlier version, apply only what is new (the Phase 2 and 3 block at the end of `schema.sql`, from "Phase 2: predictions stay hidden"), then each file in `supabase/migrations/` you have not run yet, oldest first.

## Status

All three phases are built. Not built: the prize pool (deliberately kept off the site).

## Share cards

`/share` makes branded PNGs for WhatsApp/Instagram: Match result, League table, Matchday preview, Award / Player of the Round, Slot results, Player profile, Title race, Title pick and Champion (after the season is finished), in Square (1080×1080) or Story (1080×1920). They are drawn in the browser on a canvas (`src/lib/cards.js`) from the live data. On phones the Share button opens the share sheet; on desktop it downloads the PNG. The matching pages (profile, Title race, Predictions, Seasons) carry a "Make a share card" link.

## Fun extras (no new pages)

- **Rivalry**: pick two players on Head-to-head for their record, goals, last meeting and a share card.
- **Player of the Round**: a lime banner on Home once every match of a slot is approved, with a share card.
- **Badges and a one-line quip** on each player profile (`src/lib/fun.js`).
- **Season recap**: on Seasons, once the admin finishes a season, tap a player to play their tap-through story (record, goals, best and worst night, rivals, awards, predictions, persona). Each slide can be shared or saved as a Story PNG.
- **Title pick**: on Predictions, each player backs who wins the league and can change it any week while the season is live. Picks are public (a guess, not a score). Table `title_picks`, function `set_title_pick`.
- **Recap motion**: recaps auto-play like stories (6 seconds a slide, progress bars on top). Tap the right or left half to skip, hold to pause. Numbers count up, headlines slam in, bars grow, and the champion, trophy and award slides get confetti. There is also a **League recap** button on Seasons: goals, craziest match, biggest hammering, champion, animated final table, cycle winners, Player of the Round and every award. Each slide can be shared or saved as a Story PNG. The animation is in `src/index.css` (`rc-*`) and `src/components/Recap.jsx`.

**Head-to-head and Did-you-know cards.** On Share, pick **Head-to-head** for any two players (all seasons, last meetings) or **Did you know** for an automatic fact (records, head-to-head quirks, season v season, banter) from `src/lib/facts.js`. A fact is only listed when the results back it, and *Surprise me* picks one at random. Both come in square and story sizes, and on Did you know a **Download all** button saves every fact card as one zip (`src/lib/zip.js`, no library). The Head-to-head page links straight to the card.

**Finished seasons.** Once a season is finished, Home swaps the matchday blocks for the champion banner, podium, season highlights, final table and past champions. Admin → Season has a **Delete season** button for a season that was started by mistake: it needs the admin PIN and the season's name typed in, and the database refuses to delete a finished season (`delete_season`, `supabase/migrations/20261217_delete_season.sql`).

**Odds history and match centre.** Odds are priced from every season, not just the live one: last season's games count half as much as this season's, the one before a quarter (`pastMatches` in `src/lib/odds.js`). Each fixture has a **Stats** link to `/match/:id` (head-to-head across seasons, last 5 meetings, each player's last 5, scoring trends). The same comparison is on Head-to-head for any two players, and each player profile has a career record, last 5 and record against everyone (`src/lib/matchStats.js`). Published odds are frozen per slot, so after a change like this the admin taps **Publish odds** again.

**Sound and voice.** Recaps play a synthesised soundtrack (`src/lib/recapSound.js`, Web Audio, no files; mute button top right) and a funny pundit narrator. The narrator is pre-recorded ElevenLabs clips in `public/voice/` (named by a hash of the line, listed in `manifest.json`). Re-record after a new season with `ELEVENLABS_API_KEY=... VOICE_ID=... npm run voice` (add `--dry` to count characters first); it only records lines that have no clip yet, and the key never goes in the repo. The free tier allows 10,000 characters a month. Pick a female narrator with `npm run voices` (lists voices with preview links; `-- --add=owner:id` adds one to your account). Narration uses `eleven_v3` with a mood tag per slide colour. The soundtrack and effects are generated with `ELEVENLABS_API_KEY=... npm run audio` into `public/audio/` (music per slide colour, whoosh, boom, cheer); until those files exist the built-in synth plays.

**Final card.** Every recap ends with a combined "season in one card" (league and per player), shareable as a PNG, and as a ~25 second video (`src/lib/recapVideo.js`, MP4 where the browser can, else WebM).

**Title race recap.** The league recap has racing rows and a line chart of the table slot by slot (callouts for lead changes, big swings and the title clinch). Each player recap has a highlighted race and a position rollercoaster. Built from `computeProgress` in `src/lib/fun.js`.

**Odds and bets.** Every game on Fixtures shows pretend odds (1 X 2 and over/under goals), priced from the games played before it; played games light up the winners. The Bets page has a fake-coin wallet (1000 to start), singles and multis, and a leaderboard. Admin → Bets publishes the odds that bets are priced at (`publish_odds`); `place_bet` re-checks the PIN, the slot lock and the stored odds. Settlement is never stored, it is worked out from results (`src/lib/bets.js`). Migration: `supabase/migrations/20261216_bets.sql`. No real money.

**Site motion.** Pages rise in on every tab change, card headers sweep and shine, numbers count up (and tick from old to new on a live result), table rows glide to their new place when positions change (climbers flash lime, fallers red), and Title race has animated bars. Helpers are in `src/components/Motion.jsx`, styles are the `mo-*` classes in `src/index.css`. Motion plays for everyone by choice.

**Motion system v2.** Two speeds: everyday UI is quick and smooth, big moments stay bold. Pages change with a view transition (the header and the phone tab bar stay still). Every card waits until it scrolls into view, then its rows stagger in (`useSiteMotion` in `Motion.jsx`, no per-page code; add `data-mo-list` to any other list to opt in). Loading shows shimmering skeletons. Actions answer back: the pressed button spins while it works (`aria-busy`), `Notice` pops a success with a check or shakes an error, and sending a score, placing a bet or saving predictions fires a confetti burst (`src/lib/celebrate.js`). On phones the nav is a bottom tab bar (Home, Table, Fixtures, Predict, More) with the other pages in a slide-up sheet. One field style (`inputCls`, `scoreInputCls`), one button family (`btnPrimary`, `btnSecondary`, `btnDanger`), one page title (`PageTitle`) and one empty state (`Empty`, with optional title and action).

## Friendlies

`/friendlies` is for casual games outside the league. One player logs the score with their PIN and it counts straight away (`friendly_submit`); the opponent does not confirm. At most 10 a day per person, and the admin can delete any friendly. They have their own table and head-to-head, and are never mixed into league matches, odds, awards, recaps or facts. Admins can delete any friendly. Migration: `supabase/migrations/20261218_friendlies.sql`.

## Match highlights (screenshot stats)

When submitting a league score or a friendly, a player can upload up to three pictures of the post-match screens (results, stats, highlights); each is read separately and merged. `api/read-highlights.js` (a Vercel function) asks Claude vision to read the score, goal times and match stats; the player checks them and sends as normal. The league still needs admin approval and a friendly still needs the opponent's confirmation; the stats and picture are copied onto the match only when it is approved (editing the score drops the goal times, because they would no longer add up).

- **Needs** `OPENROUTER_API_KEY` (tries `qwen/qwen4-35b-a3b` first, then free vision models; put your own choice first with `OPENROUTER_MODEL`) or `ANTHROPIC_API_KEY` in the Vercel project's environment variables. Without it the upload says the reader is off and the player types the score as before. The endpoint checks the player's PIN first, so strangers cannot spend credit.
- Pictures are shrunk in the browser to under 1 MB and stored in the public `highlights` bucket. `src/lib/highlights.js` clamps everything the AI returns and drops a goal timeline that does not match the score.
- `/stats` shows the awards built from it (quickest goal, bottler, comeback king, late goals, per-game stats); the match page shows the timeline, stat bars and picture; Share has Goal timeline and Match stats cards. League games only: friendlies keep their screenshots but feed no award.
- Migration: `supabase/migrations/20261219_highlights.sql`.
- Every labelled row on a stats tab is kept (`stats.rows`, home/away), so any tab (Summary, Shooting, Passing, Defending) works without a code change; rows whose label is a known stat also fill the headline stats. Up to six pictures per game.
