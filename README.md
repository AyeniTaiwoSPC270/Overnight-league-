<p align="center">
  <img src="docs/images/banner.png" alt="Overnight League: the 8-player FIFA league in Lagos" width="100%">
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React_19-0a0d13?style=flat-square&logo=react&logoColor=6b95ff">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-0a0d13?style=flat-square&logo=vite&logoColor=b8f33a">
  <img alt="Tailwind" src="https://img.shields.io/badge/Tailwind_v4-0a0d13?style=flat-square&logo=tailwindcss&logoColor=6b95ff">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-0a0d13?style=flat-square&logo=supabase&logoColor=b8f33a">
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-0a0d13?style=flat-square&logo=vercel&logoColor=f3f6fa">
  <img alt="No real money" src="https://img.shields.io/badge/real_money-never-2a5ff0?style=flat-square&labelColor=0a0d13">
</p>

<p align="center">
  <b><a href="https://overnight-league.vercel.app">Live site</a></b> ·
  <a href="#try-it-in-2-minutes">Try the demo</a> ·
  <a href="#set-up-the-real-thing">Set it up</a> ·
  <a href="#how-the-league-runs">Rules</a> ·
  <a href="#cup-rivals-and-banter">Cup and banter</a> ·
  <a href="#notifications">Notifications</a> ·
  <a href="#forecasts-records-and-stories">Forecasts</a> ·
  <a href="#admin-tools">Admin</a> ·
  <a href="#share-cards">Share cards</a> ·
  <a href="#under-the-hood">Under the hood</a>
</p>

Website for the 8-player FIFA league in Lagos. It replaces the spreadsheet: the table, fixtures and awards update the moment a result counts, and everything is built to be used on a phone in the group chat. Players predict scores, make pretend bets, collect a gold, silver or bronze player card and get a short recap story after every slot. Nothing ever stakes real money.

| Area | What you get |
|---|---|
| **The league** | Live table, fixtures and results, title race, head-to-head, seasons, all-time and hall of fame |
| **Scores** | Submitted with a PIN. The admin approves them, or switches on **auto mode** and they count at once |
| **Play along** | Score predictions, a title pick, and fake-coin bets with odds priced from past results |
| **Awards and ratings** | Player of the Round, Cycle and Tournament, Golden Boot and Glove, stat awards from screenshots |
| **Power ranking** | All-time Elo across every season, and a FIFA-style player card for each player |
| **Recaps** | A tap-through story after every slot and every season, with a recorded voice, music and effects |
| **Share cards** | Branded PNGs for WhatsApp and Instagram, drawn in the browser. Eight "How it works" cards explain the rules |
| **Cup and events** | A knockout or group-stage cup on the Events page, set up by the admin |
| **Social** | Banter on every match, challenges (direct or an open board), rivalries worked out from results, and rating and position charts on each profile |
| **Forecasts and records** | Title odds on Title race, a favoured-to-win prediction for any two players, and all-time streaks and records on Hall of fame |
| **Live draw** | The admin draws the season order, the cup seeding or reveals a cycle's fixtures, as a lottery ball or flip cards, on one screen or live on every player's phone |
| **Year in review** | The admin plays the whole calendar year full-screen (league plus friendlies), then releases it so each player can play their own year from their profile |
| **Notifications** | Optional phone notifications: a slot starts, deadline reminders, a challenge, banter on your match |
| **Admin** | Approvals, deadlines, 3-0 forfeits, WhatsApp reminders, cup setup, awards night, spreadsheet export, an activity log, season management, all behind a PIN |
| **Light and dark** | A theme switch in the header (dark by default, remembered on the device), and a one-page printable **season poster** |
| **Installable** | Add it to your home screen. The site opens offline with a banner, and results always come live from the database |

<a id="screens"></a>
<img src="docs/images/h-screens.png" alt="Screens" width="100%">

<p align="center"><img src="docs/images/screens-phone.png" alt="Home, table, fixtures, player page and predictions on a phone" width="100%"></p>
<p align="center"><img src="docs/images/screens-phone2.png" alt="Power ranking, awards, submit score and the slot recap on a phone" width="100%"></p>
<p align="center"><img src="docs/images/screens-desktop.png" alt="The site on a desktop" width="100%"></p>

<sub>Pictures are the real site in demo mode (fake players). Re-make them with `node scripts/readme-images.cjs`, see [Commands](#commands-and-settings).</sub>

<a id="try-it-in-2-minutes"></a>
<img src="docs/images/h-quickstart.png" alt="Try it in 2 minutes" width="100%">

```bash
npm install
npm run dev
```

With no Supabase keys the site runs on fake data stored in your browser. **Admin PIN `1234`, every player PIN `1111`.** Handy for trying everything: submit a score, switch on auto mode, set a deadline, play a slot recap.

<a id="set-up-the-real-thing"></a>
<img src="docs/images/h-setup.png" alt="Set up the real thing" width="100%">

1. Create a Supabase project.
2. SQL editor: run `supabase/schema.sql`, then `supabase/seed.sql` (Season 2, 8 placeholder players, 56 fixtures, 14 slots).
3. Nothing else to run: `schema.sql` already contains every migration up to `20261225_push.sql` (see [Updating a database](#updating-a-database)). Notifications also need the `pg_net` and `pg_cron` extensions, the `push-send` function in `supabase/functions/`, and the `push_settings` rows described in `20261225_push.sql`.
4. **Set your admin PIN** (nobody has a PIN until you do this). Pick your own 4 to 6 digits:
   ```sql
   update players set pin_hash = extensions.crypt('YOUR_PIN', extensions.gen_salt('bf')) where is_admin;
   ```
5. Copy `.env.example` to `.env.local` and fill in the project URL and anon key (Project settings, API). Run `npm run dev`.
6. Open **Admin**, unlock with your PIN, then on **Players**: rename each player, set their clubs (any number), and set their PIN. Tell each player their PIN privately. Forgot a PIN? Set a new one there; there is no self-service reset.

<a id="deploy"></a>
<img src="docs/images/h-deploy.png" alt="Deploy" width="100%">

Import the repo into Vercel and add these as environment variables in Vercel (never in the repo). `vercel.json` already handles page refreshes.

| Variable | Needed for |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | The site itself |
| `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` | Reading match screenshots ([details](#match-highlights-screenshot-stats)). Optional: without it players just type the score |
| `OPENROUTER_MODEL` | Optional: your own first-choice vision model |

<a id="how-the-league-runs"></a>
<img src="docs/images/h-league.png" alt="How the league runs" width="100%">

| Topic | How it works |
|---|---|
| **Format** | Everyone plays everyone, home and away, in two cycles. Matches come in **slots**, one game per player per slot |
| **Points** | Win 3, draw 1, loss 0. Level on points: goal difference, then goals scored, then head-to-head |
| **Getting a score in** | The player opens **Submit score** and picks their name; only their own unplayed games are offered, with the next one already chosen. They send the result with their own PIN. A new submission for the same match replaces the pending one |
| **Approval** | By default nothing counts until the admin approves it. With **auto mode** on (Admin, Approvals) it counts the moment it is sent, and the admin fixes a wrong one in Results |
| **Deadlines** | The admin sets a deadline per slot. Home and Fixtures count down to it |
| **No-shows** | The admin records a **3-0 forfeit** against the player who missed it (shown as FF). A freeze or disconnect: don't approve the abandoned score, replay |
| **PINs** | PINs are bcrypt-hashed and the browser cannot read the hash. 5 wrong tries locks that account for 15 minutes. A player enters it once and it holds on every page until they tap **Switch player** or close the site; it is kept in memory only, never saved on the device |
| **Predictions** | Predict every match in a slot before the admin starts it. 3 points for the exact score, 1 for the right result. Picks stay hidden from everyone else until the slot starts, enforced in the database |
| **Title pick** | Back who wins the league. Change it any week while the season is live. Picks are public |
| **Bets** | 1000 fake coins each, singles and multis (up to 8 picks, smallest stake 10). A multi only pays if every pick wins. Leaderboard only, no real money |
| **Friendlies** | Any two league players can log a casual game. It counts at once, never touches the league ([details](#friendlies)) |

Standings, awards, head-to-head and ratings are computed in `src/lib/stats.js` from confirmed matches only. Nothing is stored, so nothing can drift.

<a id="ratings-and-player-cards"></a>
<img src="docs/images/h-cards.png" alt="Ratings and player cards" width="100%">

<p align="center"><img src="docs/images/cards-feature.png" alt="A gold player card, its share card and the power ranking" width="100%"></p>

**Power ranking.** All-time Elo (`src/lib/elo.js`): everyone starts at 1500 and it carries across seasons. After every league game the winner takes points off the loser. Beating someone rated above you earns more, and a bigger winning margin counts for more (1.5x for two goals, 1.75x for three). The ranking is the top of the **All-time** page, with arrows for the last slot.

**Player cards.** Each player gets a gold (80+), silver (70+) or bronze card, on their page and as a Share card. The overall comes from Elo (1500 is 72, every 10 Elo is 1 point). The six ratings compare you with the rest of the league, where 72 is the average and the scale runs from 30 to 99. Cards update after every result.

| Rating | What it measures |
|---|---|
| **OVR** | Overall, from the all-time Elo |
| **ATT** | Goals you score per game |
| **DEF** | Goals you let in per game (fewer is better) |
| **WIN** | The share of your games you win |
| **FRM** | Points per game over your last 5 league games |
| **CS** | Games where you let in nothing |
| **EXP** | Experience: 40, plus 1.5 for every league game you have played |

Only league games count, across every season. Friendlies never do. The numbers live as constants at the top of `src/lib/elo.js`, and the explainer share cards read them from there, so the cards and the site cannot disagree.

**Player of the Round.** One winner per slot: the best single match by rating. A rating starts at 6, then +2 for a win, +0.5 for a draw, -1 for a loss, +0.3 per goal scored, -0.2 per goal conceded and +0.5 for a clean sheet. Beating an opponent who came into the slot in form counts for up to 30% more (judged from games in earlier slots only, so a winner never changes after the slot is played). Range 1 to 10.

**Other awards.** Player of the Cycle (best form over one cycle), Player of the Tournament, Golden Boot, Golden Glove (once you have played 5 games), Most Improved, Giant Killer, Clean Sheet King, Biggest Bully, Biggest Blowout, Wooden Spoon and Bottle Job. Ties go to whoever is listed first.

<a id="admin-tools"></a>
<img src="docs/images/h-admin.png" alt="Admin tools" width="100%">

<p align="center"><img src="docs/images/screens-admin.png" alt="Auto mode, slot deadlines and WhatsApp reminders in Admin" width="100%"></p>

Open **Admin** and unlock with the admin PIN (the nav lock icon locks it again). The tools sit in four sections: **Matchday** (Approvals, Results, Slots, Reminders), **Players** (Players, Predictions, Bets, Friendlies), **Season** (Seasons, Fixtures, Draw, Cup) and **Extras** (Awards night, Year in review, Export, Log).

| Tab | What it does |
|---|---|
| **Approvals** | Approve, edit or reject pending scores. The **Auto mode** switch at the top makes scores count the moment they are sent |
| **Reminders** | Ready-made messages for the WhatsApp group: the slot's fixtures with the deadline, who still has to play (with a forfeit warning after the deadline), and the last slot's results with the top 3. **Open WhatsApp** fills the text in, then you pick the group |
| **Results** | Type or correct a result, undo one, or record a **3-0 forfeit** with a "didn't show" button. Undo and forfeit ask you to confirm first |
| **Predictions** | Every pick by every player, including hidden ones, and who has not predicted yet |
| **Bets** | Publish the odds that bets are priced at. Publish again after results come in to refresh them. A slot's odds freeze when you start it |
| **Friendlies** | Correct or delete any friendly |
| **Players** | Rename, set clubs, reset a PIN |
| **Cup** | Start a knockout or group-stage cup, enter each tie's score and change the players or seeding while it runs. Shows on the Events page |
| **Slots** | Start a slot (locks its predictions and bets) and set its deadline |
| **Fixtures** | Grow a season: add another cycle (a copy of cycle 1; home and away swap on even cycles), add a custom slot with the pairings you pick (a player once per slot), or remove the last slot if nothing in it has been played |
| **Awards night** | A full-screen ceremony for the end of a season: an envelope, then the winner, one award at a time, ending with the champion. Start it on your own screen so nobody sees a result early |
| **Export** | Download results, the league table or the players as a spreadsheet (CSV that opens in Excel or Google Sheets) |
| **Log** | The activity log: who changed what and when (results, approvals, PIN resets, settings). Admin only, recorded by the database itself |
| **Seasons** | Finish the current season, add new players, pick an even number of players and start the next one. Fixtures are generated (circle method) and clubs carry over. **Delete season** is for a season started by mistake: it needs the admin PIN and the season's name typed in, and the database refuses to delete a finished season |

<a id="share-cards"></a>
<img src="docs/images/h-share.png" alt="Share cards" width="100%">

<p align="center"><img src="docs/images/share-cards.png" alt="Match result, league table, player card, slot digest and a rules card" width="100%"></p>

`/share` makes branded PNGs for WhatsApp and Instagram, in Square (1080×1080) or Story (1080×1920). They are drawn in the browser on a canvas (`src/lib/cards.js`) from the live data. On phones the Share button opens the share sheet; on desktop it downloads the PNG. The matching pages carry a "Make a share card" link.

**Cards:** Title odds, Matchup (who is favoured), Match result, League table, Matchday preview, Award / Player of the Round, Slot results, Player profile, **Player card**, Title race, Title pick, Champion (once the season is finished), Head-to-head, Did you know, Friendly, Goal timeline, Match stats, **Slot digest** and **How it works**.

**Slot digest.** One picture for the group chat after a slot: the results, the table with who moved, and the Player of the Round. Admin → Reminders also writes the same thing as WhatsApp text (`src/lib/digest.js`); tap **Make the picture** there to open the card.

**How it works** is a set of eight story cards that explain the competition in plain language, with the real numbers (they are built from the same constants the site uses, `src/lib/rules.js`). **Download all 8 as zip** saves the set.

<p align="center"><img src="docs/images/share-rules.png" alt="The how it works cards: the league, scores, awards, player cards and power ranking" width="100%"></p>

| Card | What it explains |
|---|---|
| The league | Format, slots, points, tiebreakers, the title |
| Scores | From final whistle to the table, approval or auto mode, the PIN lock |
| Predictions and bets | Scoring, no peeking, the title pick, fake coins |
| Awards | How each award is decided |
| Match stats | Screenshots, story awards and stat awards |
| Friendlies | Play any time, log it, fair play |
| Player cards | What OVR, ATT, DEF, WIN, FRM, CS and EXP mean and how each is worked out |
| Power ranking | How the all-time Elo moves |

**Head-to-head and Did-you-know.** Pick **Head-to-head** for any two players (all seasons, last meetings) or **Did you know** for an automatic fact (records, head-to-head quirks, season v season, banter) from `src/lib/facts.js`. A fact is only listed when the results back it, and *Surprise me* picks one at random. On Did you know a **Download all** button saves every fact card as one zip (`src/lib/zip.js`, no library).

<a id="recaps-voice-and-sound"></a>
<img src="docs/images/h-recaps.png" alt="Recaps, voice and sound" width="100%">

Recaps are tap-through stories that auto-play like Instagram stories: 6 seconds a slide with progress bars on top. Tap the right or left half to skip, hold to pause. Numbers count up, headlines slam in, bars grow, and the champion, trophy and award slides get confetti. Every slide can be shared or saved as a Story PNG.

- **Slot recap.** Once every game in a slot has a result, Home (the Player of the Round banner) and Fixtures play a short story of that slot: the results, the statement win, Player of the Round, the biggest climber, the table and the best predictor.
- **Season recap.** On **Seasons**, once the admin finishes a season, tap a player to play their story (record, goals, best and worst night, rivals, awards, predictions, persona), or tap **League recap** for goals, the craziest match, the biggest hammering, the champion, an animated final table, cycle winners, Player of the Round and every award.
- **Title race recap.** The league recap has racing rows and a line chart of the table slot by slot, with callouts for lead changes, big swings and the title clinch. Each player recap has a highlighted race and a position rollercoaster (`computeProgress` in `src/lib/fun.js`).
- **Final card.** Every season recap ends with a combined "season in one card" (league and per player), shareable as a PNG and as a ~25 second video (`src/lib/recapVideo.js`, MP4 where the browser can, else WebM).

**Voice.** The lines are written in `src/lib/fun.js` (`slide.say`, 70 characters at most) and recorded once into `public/voice/<hash>.mp3`, listed in `manifest.json`. The page never talks to a speech service and holds no key: it looks a line up by its hash and plays the file if there is one. No file means no voice; the music and animation carry on.

```bash
# Groq (Orpheus voice "autumn", needs ffmpeg). The free tier has a daily limit: the script stops cleanly and carries on next run.
GROQ_API_KEY=... PROVIDER=groq VOICE_ID=autumn npm run voice

# ElevenLabs (eleven_v3 with a mood tag per slide colour)
ELEVENLABS_API_KEY=... VOICE_ID=... npm run voice
```

Add `-- --dry` to count lines and characters first (every character is billed), and `-- --data=league.json` to read a saved copy of the tables when the database is not reachable from where you run it. It records finished seasons and every finished slot, only lines that have no clip yet, and the key never goes in the repo. Changing the voice or model re-records everything. After each new slot, run it again so the slot recap speaks. `npm run voices` lists ElevenLabs voices (`-- --add=owner:id` adds one to your account).

**Sound.** `npm run audio` (`ELEVENLABS_API_KEY`) generates the sound effects (whoosh, boom, cheer) into `public/audio/`, and a soundtrack per slide colour on a paid ElevenLabs plan. Without those files the recaps play a built-in synthesised soundtrack (`src/lib/recapSound.js`, Web Audio, no files; mute button top right).

The 30 second hype trailer at `public/overnight-league-trailer.mp4` is made by `promo/` (see `promo/README.md`). The Season 3 trailer and hype video are made by `promo/daddy/` (see `promo/daddy/README.md`).

<a id="cup-rivals-and-banter"></a>
<img src="docs/images/h-social.png" alt="Cup, rivals and banter" width="100%">

<p align="center"><img src="docs/images/screens-social.png" alt="The cup on the Events page, challenges, banter on a match and the rating and position charts" width="100%"></p>

- **Cup and Events.** `/events` shows the cup. Admin → **Cup** picks the format, **Knockout** (seeds 1 v 8, 4 v 5, 2 v 7, 3 v 6) or **Groups** (two groups of four, the top two of each reach the semi-finals), and types in each tie's score. Seeds come from the league table. The cup is stored as one row in `app_config` (key `cups`, function `admin_set_cups`); the maths is `src/lib/cup.js`.
- **Banter.** Every match page has a comment wall. A player posts with their PIN (up to 280 characters), can delete their own, and the admin can delete any (`post_comment`, `delete_comment`, `admin_delete_comment`).
- **Challenges.** `/challenges` lets a player dare one person or post to an open board that anyone can take. Once accepted and played, the result goes into **Friendlies**, never into the league. Four open challenges per player at a time.
- **Rivalries.** `/rivalries` ranks pairs by how often and how closely they have played (at least 3 games across all seasons, forfeits ignored). A player's profile also shows their biggest rival. Nothing is stored; it is worked out from results (`src/lib/rivals.js`).
- **Progress charts.** Each profile has the power-ranking rating after every slot and the league position over the season, drawn by hand (`src/components/Charts.jsx`).

Migrations: `20261222_cups.sql`, `20261224_banter_challenges.sql`.

<a id="notifications"></a>
<img src="docs/images/h-notify.png" alt="Notifications" width="100%">

<p align="center"><img src="docs/images/screens-notify.png" alt="The notifications page, cup setup, awards night and export in Admin" width="100%"></p>

**For players.** Open **Notifications** (More → Notifications), choose your name, enter your PIN and turn it on, once per phone or computer. You pick what to hear about: a slot starting (who you play), deadline reminders (about a day and a few hours before, only if you still owe a game), challenges, and banter on your matches. Nothing is sent about scores you submit or results being approved. On an iPhone, first use Share → Add to Home Screen and open the site from there; push only works from the installed site.

**How it works.** The browser registers with its push service and the PIN-checked `push_subscribe` stores the address (never readable by the browser). Database triggers work out who to tell and `_push()` hands the messages to the `push-send` Supabase Edge Function (`supabase/functions/push-send/index.ts`), which signs them with a VAPID key and delivers them with `web-push`. An hourly `pg_cron` job, `push_deadline_sweep()`, sends the deadline reminders once each. A failed notification can never block the score, comment or challenge that caused it, and dead addresses are removed automatically.

**Setting it up on your own project** (the `20261225_push.sql` migration only creates the tables and functions):

1. Enable the `pg_net` and `pg_cron` extensions.
2. Make a VAPID key pair (`npx web-push generate-vapid-keys`) and put the **public** key in `src/lib/push.js`.
3. Deploy `supabase/functions/push-send` with JWT checking off (it checks a shared secret instead).
4. Fill the private `push_settings` table (the browser cannot read it): `url` (the function's address), `secret` (any long random string), `vapid_public`, `vapid_private` and `vapid_subject` (your site's address).
5. Schedule the sweep: `select cron.schedule('push-deadlines', '0 * * * *', 'select public.push_deadline_sweep()');`

Until `push_settings` is filled in, every push is a silent no-op.

<a id="forecasts-records-and-stories"></a>
<img src="docs/images/h-forecast.png" alt="Forecasts, records and stories" width="100%">

<p align="center"><img src="docs/images/screens-forecast.png" alt="Title odds, who is favoured, all-time records and the year in review" width="100%"></p>

- **Title odds** (Title race). The rest of the season is played 10,000 times from each player's points now and their power rating (the Elo behind the player cards); draws happen at the league's own draw rate. Once a season is finished the card becomes **Next season: who is favoured**, a fresh double round-robin. It is an estimate: form, no-shows and forfeits are not in it. Share card: `/share?card=odds`. Code: `src/lib/forecast.js`.
- **Who is favoured** (Head-to-head, and each fixture's Stats page). Win, draw and loss chances for any two players from their power ratings, plus a likely score from how much each scores and concedes. Share card: `/share?card=matchup`.
- **All-time records** (Hall of fame). Longest winning, unbeaten and losing runs, biggest win, most goals in a game, highest-scoring draw and the best seasons, with ties listed. League games only; forfeits are ignored (`src/lib/records.js`).
- **Live draw.** **Admin → Draw** draws a new season (each player's number, which decides the whole schedule, with Draw again before you confirm) and reveals a cycle's fixtures slot by slot; the **Cup** tab can draw the seeding the same way. Pick Lottery ball or Flip cards, and either this screen only or **Show on everyone's phones**: players get a banner and watch each result land. Only the steps already revealed are ever shared, so nothing is spoiled. Needs the `live_draw` migration.
- **Year in review.** In **Admin → Year in review** pick a calendar year and start it on your own screen, so nothing is spoiled. It counts every game that year, league and friendlies together: the numbers, the champion of any season that finished that year, top scorer, best win rate and defence, biggest win, wildest game, longest run, rivalry of the year and most improved, then one story for every player (record, goals, clean sheets, best and worst day, run, toughest and favourite opponent). **Release** the year and each player gets a **Play ...'s year** button on their profile. Games are dated by when the result was approved (a friendly by when it was played). Spoken lines are recorded by `npm run voice`.

<p align="center"><img src="docs/images/screens-more.png" alt="The light theme and the season poster" width="100%"></p>

- **Light theme.** The sun/moon button in the header. Dark stays the default and the choice is remembered on that device.
- **Season poster.** `/poster` (also a **Poster** link on each Hall of fame card) lays out the champion, the final table and the awards on one page. **Print or save as PDF** uses the browser's print dialog.
- **Edit a running cup.** Admin, Cup, **Change players or seeding**: swap a player in, change the seeding or rename it. Scores that were played by a line-up that no longer exists are dropped, the rest stay.
- **Notification nudge.** After a score goes through, the Submit page offers to turn on notifications (once; it stays away if you say no thanks or already have them on).

<a id="more-features"></a>
<img src="docs/images/h-more.png" alt="More features" width="100%">

<details>
<summary><b>Odds, bets and the match centre</b></summary>

Every game on Fixtures shows pretend odds (1 X 2 and over/under goals), priced from the games played before it; played games light up the winners. The **Bets** page has a fake-coin wallet (1000 to start), singles and multis, and a leaderboard. Admin → Bets publishes the odds that bets are priced at (`publish_odds`); `place_bet` re-checks the PIN, the slot lock and the stored odds. Settlement is never stored, it is worked out from results (`src/lib/bets.js`). Migration: `supabase/migrations/20261216_bets.sql`.

Odds are priced from every season, not just the live one: last season's games count half as much as this season's, the one before a quarter (`pastMatches` in `src/lib/odds.js`). Published odds are frozen per slot, so after a change like this the admin taps **Publish odds** again.

Each fixture has a **Stats** link to `/match/:id`: head-to-head across seasons, last 5 meetings, each player's last 5 and scoring trends. The same comparison is on Head-to-head for any two players, and each player profile has a career record, last 5 and record against everyone (`src/lib/matchStats.js`).
</details>

<a id="friendlies"></a>
<details>
<summary><b>Friendlies</b></summary>

`/friendlies` is for casual games outside the league. One player logs the score on **Submit score** with their PIN and it counts straight away (`friendly_submit`); the opponent does not confirm. At most 10 a day per person, and the admin can correct or delete any friendly. They have their own table and head-to-head, and are never mixed into league matches, odds, awards, recaps, player cards or facts. Migrations: `20261218_friendlies.sql`, then `20261220_friendlies_no_confirm.sql`.
</details>

<a id="match-highlights-screenshot-stats"></a>
<details>
<summary><b>Match highlights (screenshot stats)</b></summary>

When submitting a league score or a friendly, a player can upload up to three pictures of the post-match screens (results, stats, highlights); each is read separately and merged (up to six per game). `api/read-highlights.js` (a Vercel function) asks Claude vision to read the score, goal times and match stats; the player checks them and sends as normal. The league score still follows the approval mode (admin approval, or auto mode), and the stats and picture are copied onto the match only when it is confirmed (editing the score drops the goal times, because they would no longer add up).

- **Needs** `OPENROUTER_API_KEY` (tries `qwen/qwen4-35b-a3b` first, then free vision models; put your own choice first with `OPENROUTER_MODEL`) or `ANTHROPIC_API_KEY` in the Vercel project's environment variables. Without it the upload says the reader is off and the player types the score as before. The endpoint checks the player's PIN first, so strangers cannot spend credit.
- Pictures are shrunk in the browser to under 1 MB and stored in the public `highlights` bucket. `src/lib/highlights.js` clamps everything the AI returns and drops a goal timeline that does not match the score.
- `/stats` shows the awards built from it (quickest goal, bottler, comeback king, late goals, per-game stats); the match page shows the timeline, stat bars and picture; Share has Goal timeline and Match stats cards. League games only: friendlies keep their screenshots but feed no award.
- Every labelled row on a stats tab is kept (`stats.rows`, home/away), so any tab (Summary, Shooting, Passing, Defending) works without a code change; rows whose label is a known stat also fill the headline stats.
- Migration: `supabase/migrations/20261219_highlights.sql`.
</details>

<details>
<summary><b>Finished seasons, rivalry, badges</b></summary>

- **Finished seasons.** Once a season is finished, Home swaps the matchday blocks for the champion banner, podium, season highlights, final table and past champions.
- **Rivalry.** Pick two players on Head-to-head for their record, goals, last meeting and a share card.
- **Badges and a one-line quip** on each player profile (`src/lib/fun.js`).
- **Title pick.** Table `title_picks`, function `set_title_pick`.
</details>

<details>
<summary><b>Motion and design system</b></summary>

Two speeds: everyday UI is quick and smooth, big moments stay bold. Pages change with a view transition (the header and the phone tab bar stay still). Every card waits until it scrolls into view, then its rows stagger in (`useSiteMotion` in `Motion.jsx`, no per-page code; add `data-mo-list` to any other list to opt in). Card headers sweep and shine, numbers count up (and tick from old to new on a live result), table rows glide to their new place when positions change (climbers flash lime, fallers red), and Title race has animated bars. Loading shows shimmering skeletons.

Actions answer back: the pressed button spins while it works (`aria-busy`), `Notice` pops a success with a check or shakes an error, and sending a score, placing a bet or saving predictions fires a confetti burst (`src/lib/celebrate.js`). On phones the nav is a bottom tab bar (Home, Table, Fixtures, Predict, More) with the other pages in a slide-up sheet.

One field style (`inputCls`, `scoreInputCls`), one button family (`btnPrimary`, `btnSecondary`, `btnDanger`), one page title (`PageTitle`), one switch (`Switch`) and one empty state (`Empty`, with optional title and action), all in `src/components/ui.jsx`. Helpers are in `src/components/Motion.jsx`; styles are the `mo-*` classes in `src/index.css`. Palette: ground `#0a0d13`, broadcast blue `#2a5ff0`, lime `#b8f33a` for the numbers that matter, with Barlow Condensed headings and Inter text.
</details>

<a id="commands-and-settings"></a>
<img src="docs/images/h-dev.png" alt="Commands and settings" width="100%">

| Command | What it does |
|---|---|
| `npm run dev` | Start the site (demo mode with no `.env.local`) |
| `npm run build` | Production build |
| `npm test` | Unit tests for the maths: fixtures, stats, ratings, Elo, odds, recaps, reminders, highlights, zip, cup, rivalries, export, digest, awards night, challenges, forecasts, records, push, and what gets loaded and reloaded |
| `npm run e2e` | Click-through tests of the real flows in a browser (needs Playwright's Chromium). GitHub Actions runs the unit tests, the build and these on every push |
| `npm run seed` | Regenerate `supabase/seed.sql` after changing `src/lib/fixtures.js` |
| `npm run voice` | Record recap voice lines ([Recaps](#recaps-voice-and-sound)) |
| `npm run voices` | List ElevenLabs voices |
| `npm run audio` | Generate sound effects and music |
| `node scripts/readme-images.cjs` | Re-make the pictures in this README. Run `npm run dev -- --port 5199` first; it needs Playwright's Chromium |

**Settings you may want to change**

- **Auto mode:** the switch in Admin, Approvals. Or in SQL: `update app_config set value='true' where key='auto_approve';`
- **Can players predict their own match?** `update app_config set value='false' where key='predict_own_match';`
- **Rating and card numbers:** top of `src/lib/elo.js`. Form trend thresholds and the Golden Glove minimum games: top of `src/lib/stats.js`.
- **Event flyer on Home:** replace `public/flyer.jpg` (1080×1920), or set `FLYER` to `null` in `src/pages/Home.jsx`.

<a id="under-the-hood"></a>
<img src="docs/images/h-inside.png" alt="Under the hood" width="100%">

- **Stack.** React 19, Vite, Tailwind v4, react-router (with view transitions), Supabase (Postgres, RPC, Realtime, an Edge Function for push) and Vercel. No chart or UI library: the charts, zip, confetti and share cards are drawn by hand.
- **Writes go through Postgres functions** that check the PIN (`_check_pin`, `_check_admin`). The browser can only read tables and call those functions. The big screen updates live through Supabase Realtime.
- **Light on data.** A live change reloads only the parts it can affect (`src/lib/refresh.js`); past seasons are read again only when a result, a season or a name changes. Tables that grow every season are read in pages (`src/lib/paging.js`), because Supabase stops at 1000 rows per request. Each page's code is fetched when it is first opened (`src/lib/lazyPage.js`).
- **Two interchangeable data layers** in `src/lib/data.js`: the Supabase store and a demo store with the same shape (localStorage, so the site runs before Supabase is set up). Every feature is written for both.
- **Installable and offline.** `public/sw.js` caches only the site's own files (never data) so it opens offline with a banner, and shows push notifications. It is registered in production only.
- **Checked on every push.** `npm test`, the build and the click-through tests run in GitHub Actions (`.github/workflows/ci.yml`).
- **Nothing derived is stored.** Tables, awards, ratings, Elo, cards, settlement of bets and recaps are all functions of the results.

```
src/
  pages/        one file per page (Home, Table, Fixtures, Admin, Share, ...)
  components/   ui.jsx (layout, buttons, notices), Motion.jsx, Recap.jsx, PlayerCard.jsx
  lib/
    data.js     Supabase and demo stores            stats.js   table, ratings, awards
    elo.js      power ranking and player cards      fun.js     recaps, badges, rivalry
    rules.js    "How it works" card text            cards.js   every share card drawing
    refresh.js, paging.js  what to reload, and reading long tables
    odds.js, bets.js, facts.js, reminders.js, voice.js, recapSound.js, zip.js ...
api/            read-highlights.js (Vercel function: reads match screenshots)
.github/        ci.yml (tests, build and browser tests on every push)
supabase/       schema.sql, seed.sql, migrations/, functions/push-send (Edge Function)
scripts/        make-voice, make-audio, find-voices, gen-seed, readme-images
promo/          the trailer
docs/images/    pictures used by this README
```

<a id="updating-a-database"></a>
<img src="docs/images/h-db.png" alt="Updating a database" width="100%">

`supabase/schema.sql` is the full install for an empty project, and it already contains every file in `supabase/migrations/` (up to `20261225_push.sql`). If your project already has an earlier version, apply only what is new: the Phase 2 and 3 block at the end of `schema.sql` (from "Phase 2: predictions stay hidden"), then each file in `supabase/migrations/` you have not run yet, oldest first.

| Migration | Adds |
|---|---|
| `20261216_bets.sql` | Odds and fake-coin bets |
| `20261217_delete_season.sql` | Delete a season started by mistake |
| `20261218_friendlies.sql` | Friendlies |
| `20261219_highlights.sql` | Screenshot stats and pictures on matches and friendlies |
| `20261220_friendlies_no_confirm.sql` | Friendlies count at once, with no confirm step |
| `20261221_auto_approve_deadlines.sql` | Auto mode, slot deadlines, 3-0 forfeits |
| `20261222_cups.sql` | Cup competition (Events page) |
| `20261223_audit_log.sql` | Admin audit log |
| `20261224_banter_challenges.sql` | Match banter and challenges |
| `20261225_push.sql` | Web push notifications (needs `pg_net`, `pg_cron` and the `push-send` function) |

**Status.** All three phases are built, plus the extras above. Not built: the prize pool (deliberately kept off the site). Ideas for later: a live match-day page, a custom domain, recording the remaining recap voice lines (`npm run voice`).
