// Data layer. Two interchangeable backends with the same shape:
//   - supabaseStore: the real thing (reads tables, writes through RPC functions that check PINs)
//   - demoStore:     fake data in the browser so the site runs before Supabase is set up
//
// Snapshot shape used by every page:
//   { season: {id,name}, players: [{id,name,entryId,clubs:[...]}],
//     matches: [{id,no,slot,round,cycle,home,away,homeEntry,awayEntry,hg,ag,homeClub,awayClub,status,approvedAt,forfeit}],
//     submissions: [{id,matchId,hg,ag,homeClub,awayClub,by,createdAt}]   (pending only)
//     slots: [{slot,startedAt}],
//     predictions: [{id,matchId,playerId,hg,ag,points}]   (only those already visible: slot started or match final)
//     titlePicks, odds: [{matchId,home,draw,away,line,over,under}] (published by the admin),
//     slips: [{id,playerId,stake,totalOdds,placedAt,legs:[{matchId,market,pick,odds,line}]}] (fake-coin bets)
//     seasons: [{id,name,status}], config: {predictOwnMatch,autoApprove} }
// home/away are PLAYER ids. Every action throws Error(message) on failure.

import { createClient } from '@supabase/supabase-js'
import { season2Fixtures, generateFixtures } from './fixtures.js'
import { parseLiveDraw } from './draw.js'
import { checkSlip, combinedOdds, wallet } from './bets.js'
import { allRows } from './paging.js'
import { partsFor, tableOf } from './refresh.js'

const byId_ = (ms) => new Map(ms.map((m) => [m.id, m]))

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isDemo = !URL || !KEY
/** Public address of a stored highlights picture. */
export const highlightUrl = (path) => (path && URL ? `${URL}/storage/v1/object/public/highlights/${path}` : null)

// ---------------------------------------------------------------- Supabase
export function makeSupabaseStore(sb = createClient(URL, KEY)) {
  // Every RPC returns { ok, error }. We turn a failure into a thrown Error.
  const rpc = async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args)
    if (error) throw new Error(error.message)
    if (!data?.ok) throw new Error(data?.error || 'Something went wrong')
    return data
  }
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }
  const exact = { count: 'exact' }

  // The season in parts, one request each, so a change can reload only what it touched (see refresh.js).
  const PARTS = {
    entries: (id) => sb.from('entries').select('id,clubs,player:players(id,name)').eq('season_id', id).then(must),
    matches: (id) => sb.from('matches').select('*').eq('season_id', id).order('match_no').then(must),
    submissions: (id) => sb.from('submissions').select('*, match:matches!inner(season_id)').eq('match.season_id', id).eq('status', 'pending').then(must),
    slots: (id) => sb.from('slots').select('*').eq('season_id', id).order('slot_no').then(must),
    predictions: (id) => allRows(() => sb.from('predictions').select('id,match_id,player_id,home_goals,away_goals,points,match:matches!inner(season_id)', exact).eq('match.season_id', id).order('id')),
    config: () => sb.from('app_config').select('key,value').then(must),
    everyone: () => sb.from('players').select('id,name').eq('is_admin', false).order('name').then(must),
    titlePicks: (id) => sb.from('title_picks').select('player_id,pick_id').eq('season_id', id).then(must),
    odds: (id) => sb.from('match_odds').select('match_id,home,draw,away,line,over,under,match:matches!inner(season_id)').eq('match.season_id', id).then(must),
    slips: (id) => allRows(() => sb.from('bet_slips').select('id,player_id,stake,total_odds,placed_at,legs:bet_legs(match_id,market,pick,odds,line)', exact).eq('season_id', id).order('placed_at').order('id')),
    // Friendlies are casual games outside the league: read here, but never mixed into matches.
    friendlies: () => allRows(() => sb.from('friendlies').select('*', exact).order('created_at', { ascending: false }).order('id')),
    // Banter and challenges are small: the latest of each is plenty (older comments sit on old matches).
    comments: () => sb.from('match_comments').select('id,match_id,player_id,body,created_at').order('created_at', { ascending: false }).limit(1000).then(must),
    challenges: () => sb.from('challenges').select('id,from_id,to_id,message,status,accepted_by,friendly_id,created_at').order('created_at', { ascending: false }).limit(200).then(must),
  }
  // What was last read: { season, parts, at }. `at` remembers which load filled each part, so a slow answer that
  // arrives late never overwrites a newer one.
  let kept = null
  let loads = 0

  const snapshot = ({ season, seasons, parts }) => {
    const { entries, matches, submissions, slots, predictions, config, everyone, titlePicks, odds, slips, friendlies, comments, challenges } = parts
    const cfg = (key) => config.find((c) => c.key === key)?.value
    const byEntry = new Map(entries.map((e) => [e.id, e.player.id]))
    return {
      season,
      players: entries.map((e) => ({ id: e.player.id, name: e.player.name, entryId: e.id, clubs: e.clubs ?? [] }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
      matches: matches.map((m) => ({
        id: m.id, no: m.match_no, slot: m.slot, round: m.round, cycle: m.cycle,
        home: byEntry.get(m.home_entry_id), away: byEntry.get(m.away_entry_id),
        homeEntry: m.home_entry_id, awayEntry: m.away_entry_id,
        hg: m.home_goals, ag: m.away_goals, homeClub: m.home_club, awayClub: m.away_club,
        status: m.status, approvedAt: m.approved_at, stats: m.stats, imagePath: m.image_path, forfeit: m.forfeit ?? null,
      })),
      submissions: submissions.map((s) => ({ id: s.id, matchId: s.match_id, hg: s.home_goals, ag: s.away_goals, homeClub: s.home_club, awayClub: s.away_club, by: s.submitted_by, createdAt: s.created_at, stats: s.stats, imagePath: s.image_path })),
      slots: slots.map((s) => ({ slot: s.slot_no, startedAt: s.started_at, deadline: s.deadline ?? null })),
      predictions: predictions.map((x) => ({ id: x.id, matchId: x.match_id, playerId: x.player_id, hg: x.home_goals, ag: x.away_goals, points: x.points })),
      titlePicks: titlePicks.map((x) => ({ playerId: x.player_id, pickId: x.pick_id })),
      odds: odds.map((o) => ({ matchId: o.match_id, home: Number(o.home), draw: Number(o.draw), away: Number(o.away), line: Number(o.line), over: Number(o.over), under: Number(o.under) })),
      slips: slips.map((x) => ({ id: x.id, playerId: x.player_id, stake: x.stake, totalOdds: Number(x.total_odds), placedAt: x.placed_at,
        legs: x.legs.map((l) => ({ matchId: l.match_id, market: l.market, pick: l.pick, odds: Number(l.odds), line: l.line == null ? null : Number(l.line) })) })),
      friendlies: friendlies.map((f) => ({ id: f.id, home: f.home_id, away: f.away_id, hg: f.home_goals, ag: f.away_goals, status: f.status, createdAt: f.created_at, stats: f.stats, imagePath: f.image_path })),
      allPlayers: everyone, seasons, config: {
        predictOwnMatch: (cfg('predict_own_match') ?? 'true') === 'true',
        autoApprove: cfg('auto_approve') === 'true',
      },
      comments: comments.map((c) => ({ id: c.id, matchId: c.match_id, playerId: c.player_id, body: c.body, createdAt: c.created_at })).reverse(),
      challenges: challenges.map((c) => ({ id: c.id, from: c.from_id, to: c.to_id, message: c.message, status: c.status, acceptedBy: c.accepted_by, friendlyId: c.friendly_id, createdAt: c.created_at })),
      cups: parseCups(cfg('cups')),
      yearsReleased: parseYears(cfg('year_recap_released')),
    }
  }

  return {
    /** Loads the season. `tables`: only what a change to these tables can affect; leave it out to load everything. */
    async load(tables) {
      const turn = ++loads
      const read = async (names, id) => Object.fromEntries(await Promise.all(names.map(async (n) => [n, await PARTS[n](id)])))
      const readSeasons = () => sb.from('seasons').select('id,name,status').order('created_at', { ascending: false }).then(must)
      const some = kept && partsFor(tables)
      const was = kept?.season
      // Seasons and settings send no live events of their own, so they ride along with every reload (two tiny reads).
      const [seasons, fresh] = await Promise.all([readSeasons(), some ? read([...some, 'config'], was.id) : null])
      // The live season if there is one, else the latest (for example right after finishing a season).
      const season = seasons.find((x) => x.status === 'live') ?? seasons[0]
      if (!season) throw new Error('No season found. Did you run seed.sql?')
      const same = fresh && kept.season.id === was.id && season.id === was.id
      const parts = same ? fresh : await read(Object.keys(PARTS), season.id)
      if (kept?.season.id !== season.id) {
        if (kept && turn < kept.turn) return snapshot(kept) // a newer load already moved on to another season
        kept = { parts: {}, at: {} }
      }
      for (const [name, rows] of Object.entries(parts)) if (turn > (kept.at[name] ?? 0)) { kept.parts[name] = rows; kept.at[name] = turn }
      if (turn > (kept.turn ?? 0)) Object.assign(kept, { season, seasons, turn })
      return snapshot(kept)
    },
    // Every season's finished matches, for Seasons / All-time / Hall of fame. Player ids are global.
    async loadHistory() {
      const [seasons, entries, matches, preds] = await Promise.all([
        sb.from('seasons').select('id,name,status,created_at').order('created_at').then(must),
        sb.from('entries').select('id,season_id,player:players(id,name)').then(must),
        // These two grow every season, so they are read in pages: one request stops at 1000 rows without saying so.
        allRows(() => sb.from('matches').select('id,season_id,match_no,slot,cycle,home_entry_id,away_entry_id,home_goals,away_goals,stats,image_path,forfeit,approved_at', exact).eq('status', 'final').order('id')).then((rows) => rows.sort((a, b) => a.match_no - b.match_no)),
        allRows(() => sb.from('predictions').select('player_id,match_id,home_goals,away_goals,points,match:matches!inner(season_id)', exact).order('id')),
      ])
      const entry = new Map(entries.map((e) => [e.id, e]))
      return seasons.map((season) => ({
        season,
        players: entries.filter((e) => e.season_id === season.id).map((e) => ({ id: e.player.id, name: e.player.name }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
        matches: matches.filter((m) => m.season_id === season.id).map((m) => ({
          id: m.id, no: m.match_no, slot: m.slot, cycle: m.cycle,
          home: entry.get(m.home_entry_id).player.id, away: entry.get(m.away_entry_id).player.id, hg: m.home_goals, ag: m.away_goals, stats: m.stats, imagePath: m.image_path, forfeit: m.forfeit ?? null, playedAt: m.approved_at,
        })),
        predictions: preds.filter((x) => x.match.season_id === season.id).map((x) => ({ playerId: x.player_id, matchId: x.match_id, hg: x.home_goals, ag: x.away_goals, points: x.points })),
      }))
    },
    // Live updates: any change is passed on as the table to reload (null = everything).
    subscribe(onChange) {
      const ch = sb.channel('league')
      for (const table of ['matches', 'submissions', 'slots', 'predictions', 'title_picks', 'match_odds', 'bet_slips', 'bet_legs', 'friendlies', 'match_comments', 'challenges']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, (e) => onChange(tableOf(e)))
      ch.subscribe()
      return () => sb.removeChannel(ch)
    },
    verifyAdmin: (pin) => rpc('verify_admin', { p_pin: pin }),
    verifyPlayer: (playerId, pin) => rpc('verify_player', { p_player: playerId, p_pin: pin }),
    // Highlights: the picture goes to the public `highlights` bucket; the reader endpoint (api/read-highlights.js) never stores it.
    async uploadHighlight(blob) {
      const path = `${crypto.randomUUID()}.jpg`
      const { error } = await sb.storage.from('highlights').upload(path, blob, { contentType: 'image/jpeg' })
      if (error) throw new Error(error.message)
      return path
    },
    async readHighlights(playerId, pin, base64) {
      const r = await fetch('/api/read-highlights', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playerId, pin, image: base64 }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'The screenshot reader is not available right now. Type the score instead.')
      return j.reading
    },
    friendlySubmit: (a) => rpc('friendly_submit', { p_player: a.playerId, p_pin: a.pin, p_opponent: a.opponentId, p_my_goals: a.myGoals, p_their_goals: a.theirGoals, p_stats: a.stats || null, p_image: a.imagePath || null }),
    friendlyEdit: (id, adminPin, hg, ag) => rpc('friendly_admin_edit', { p_id: id, p_admin_pin: adminPin, p_home_goals: hg, p_away_goals: ag }),
    friendlyDelete: (id, adminPin) => rpc('friendly_admin_delete', { p_id: id, p_admin_pin: adminPin }),
    submitScore: (a) => rpc('submit_score', { p_match: a.matchId, p_player: a.playerId, p_pin: a.pin, p_hg: a.hg, p_ag: a.ag, p_home_club: a.homeClub || null, p_away_club: a.awayClub || null, p_stats: a.stats || null, p_image: a.imagePath || null }),
    approve: (id, pin) => rpc('approve_submission', { p_sub: id, p_admin_pin: pin }),
    editApprove: (id, pin, r) => rpc('edit_and_approve', { p_sub: id, p_admin_pin: pin, p_hg: r.hg, p_ag: r.ag, p_home_club: r.homeClub || null, p_away_club: r.awayClub || null }),
    reject: (id, pin) => rpc('reject_submission', { p_sub: id, p_admin_pin: pin }),
    setResult: (matchId, pin, r) => rpc('admin_set_result', { p_match: matchId, p_admin_pin: pin, p_hg: r.hg, p_ag: r.ag, p_home_club: r.homeClub || null, p_away_club: r.awayClub || null }),
    clearResult: (matchId, pin) => rpc('clear_result', { p_match: matchId, p_admin_pin: pin }),
    // loser = 'home' | 'away': the player who didn't show loses 0-3.
    forfeit: (matchId, loser, pin) => rpc('admin_forfeit', { p_match: matchId, p_loser: loser, p_admin_pin: pin }),
    // key = 'autoApprove' | 'predictOwnMatch'
    postComment: (a) => rpc('post_comment', { p_match: a.matchId, p_player: a.playerId, p_pin: a.pin, p_body: a.body }),
    deleteComment: (a) => rpc('delete_comment', { p_id: a.id, p_player: a.playerId, p_pin: a.pin }),
    adminDeleteComment: (id, pin) => rpc('admin_delete_comment', { p_id: id, p_admin_pin: pin }),
    challengeCreate: (a) => rpc('challenge_create', { p_player: a.playerId, p_pin: a.pin, p_to: a.toId || null, p_message: a.message || null }),
    challengeRespond: (a) => rpc('challenge_respond', { p_id: a.id, p_player: a.playerId, p_pin: a.pin, p_accept: !!a.accept }),
    challengeCancel: (a) => rpc('challenge_cancel', { p_id: a.id, p_player: a.playerId, p_pin: a.pin }),
    challengeComplete: (a) => rpc('challenge_complete', { p_id: a.id, p_player: a.playerId, p_pin: a.pin, p_my_goals: a.myGoals, p_their_goals: a.theirGoals }),
    adminDeleteChallenge: (id, pin) => rpc('admin_delete_challenge', { p_id: id, p_admin_pin: pin }),
    pushSubscribe: (a) => rpc('push_subscribe', { p_player: a.playerId, p_pin: a.pin, p_endpoint: a.endpoint, p_p256dh: a.p256dh, p_auth: a.auth, p_kinds: a.kinds }),
    pushUnsubscribe: (a) => rpc('push_unsubscribe', { p_player: a.playerId, p_pin: a.pin, p_endpoint: a.endpoint }),
    pushStatus: (a) => rpc('push_status', { p_player: a.playerId, p_pin: a.pin, p_endpoint: a.endpoint }),
    adminAudit: async (pin) => (await rpc('admin_audit', { p_admin_pin: pin, p_limit: 300 })).rows,
    setCups: (cups, pin) => rpc('admin_set_cups', { p_cups: JSON.stringify(cups), p_admin_pin: pin }),
    // The draw being shown right now (null when there is none). Read on its own so players can poll it cheaply.
    async loadLiveDraw() { const r = await sb.from('app_config').select('value').eq('key', 'live_draw').then(must); return parseLiveDraw(r[0]?.value) },
    setLiveDraw: (draw, pin) => rpc('admin_set_live_draw', { p_draw: draw ? JSON.stringify(draw) : '', p_admin_pin: pin }),
    setYearsReleased: (years, pin) => rpc('admin_set_year_release', { p_years: JSON.stringify(years), p_admin_pin: pin }),
    setConfig: (key, on, pin) => rpc('admin_set_config', { p_key: CONFIG_KEYS[key], p_value: String(!!on), p_admin_pin: pin }),
    setSlotDeadline: (seasonId, slot, deadline, pin) => rpc('set_slot_deadline', { p_season: seasonId, p_slot: slot, p_deadline: deadline, p_admin_pin: pin }),
    resetPin: (playerId, newPin, pin) => rpc('reset_pin', { p_player: playerId, p_new_pin: newPin, p_admin_pin: pin }),
    renamePlayer: (playerId, name, pin) => rpc('rename_player', { p_player: playerId, p_name: name, p_admin_pin: pin }),
    setClubs: (entryId, clubs, pin) => rpc('set_clubs', { p_entry: entryId, p_clubs: clubs, p_admin_pin: pin }),
    setSlotStarted: (seasonId, slot, started, pin) => rpc('set_slot_started', { p_season: seasonId, p_slot: slot, p_started: started, p_admin_pin: pin }),
    setTitlePick: (a) => rpc('set_title_pick', { p_season: a.seasonId, p_player: a.playerId, p_pin: a.pin, p_pick: a.pickId }),
    // The admin's page works the odds out (src/lib/odds.js) and sends them; players' bets are priced from what is stored.
    publishOdds: (seasonId, odds, pin) => rpc('publish_odds', { p_season: seasonId, p_admin_pin: pin, p_odds: odds }),
    placeBet: (a) => rpc('place_bet', { p_season: a.seasonId, p_player: a.playerId, p_pin: a.pin, p_stake: a.stake, p_legs: a.legs }),
    submitPrediction: (a) => rpc('submit_prediction', { p_match: a.matchId, p_player: a.playerId, p_pin: a.pin, p_hg: a.hg, p_ag: a.ag }),
    // Reading your own picks needs your PIN, because other people's picks stay hidden until the slot starts.
    async myPredictions(playerId, pin) { return (await rpc('my_predictions', { p_player: playerId, p_pin: pin })).predictions },
    async adminPredictions(seasonId, pin) { return (await rpc('admin_predictions', { p_season: seasonId, p_admin_pin: pin })).predictions },
    addPlayer: (name, pin) => rpc('add_player', { p_name: name, p_admin_pin: pin }),
    finishSeason: (seasonId, pin) => rpc('finish_season', { p_season: seasonId, p_admin_pin: pin }),
    // Only an unfinished season can go; the database refuses a finished one.
    deleteSeason: (seasonId, pin) => rpc('delete_season', { p_season: seasonId, p_admin_pin: pin }),
    // playerIds order = player numbers 1..n in the fixtures.
    // pairs = [{ home: playerId, away: playerId }]; all in one new slot at the end of the season.
    addSlot: (seasonId, pairs, pin) => rpc('add_slot', { p_season: seasonId, p_matches: pairs, p_admin_pin: pin }),
    addCycle: (seasonId, pin) => rpc('add_cycle', { p_season: seasonId, p_admin_pin: pin }),
    removeSlot: (seasonId, slot, pin) => rpc('remove_slot', { p_season: seasonId, p_slot: slot, p_admin_pin: pin }),
    createSeason: (name, playerIds, pin) => rpc('create_season', {
      p_name: name, p_player_ids: playerIds, p_admin_pin: pin,
      p_fixtures: generateFixtures(playerIds.length).map((f) => ({ match_no: f.matchNo, slot: f.slot, round: f.round, cycle: f.cycle, home: f.home, away: f.away })),
    }),
  }
}

// ---------------------------------------------------------------- Demo
// Admin PIN 1234, every player PIN 1111. Plain strings are fine here: it is fake data in your own browser.
function makeDemoStore() {
  const listeners = new Set()
  const KEY_LS = 'overnight-league-demo-v1'
  const ADMIN_PIN = '1234', PLAYER_PIN = '1111'

  const seed = () => {
    const players = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i + 1}`, name: `Player ${i + 1}`, entryId: `e${i + 1}`,
      clubs: [`Club ${i + 1}A`, `Club ${i + 1}B`],
    }))
    let seedN = 7
    const rnd = () => { seedN = (seedN * 48271) % 2147483647; return seedN / 2147483647 }
    const goals = () => { const r = rnd(); return r < 0.25 ? 0 : r < 0.55 ? 1 : r < 0.8 ? 2 : r < 0.93 ? 3 : 4 }
    const matches = season2Fixtures().map((f) => {
      const played = f.slot <= 6
      return {
        id: `m${f.matchNo}`, no: f.matchNo, slot: f.slot, round: f.round, cycle: f.cycle,
        home: `p${f.home}`, away: `p${f.away}`, homeEntry: `e${f.home}`, awayEntry: `e${f.away}`,
        hg: played ? goals() : null, ag: played ? goals() : null,
        homeClub: played ? `Club ${f.home}A` : null, awayClub: played ? `Club ${f.away}B` : null,
        status: played ? 'final' : 'scheduled', approvedAt: played ? new Date(2026, 11, f.slot).toISOString() : null,
      }
    })
    return {
      season: { id: 'demo', name: 'Season 2', status: 'live' }, players, matches,
      submissions: [{ id: 's1', matchId: 'm25', hg: 2, ag: 1, homeClub: 'Club 1A', awayClub: 'Club 5B', by: 'p1', createdAt: new Date().toISOString() }],
      slots: Array.from({ length: 14 }, (_, i) => ({ slot: i + 1, startedAt: i < 6 ? new Date(2026, 11, i + 1).toISOString() : null })),
      predictions: [], titlePicks: [], odds: [], slips: [], friendlies: [], myPicks: [], archive: [], extras: [], cups: [], comments: [], challenges: [], config: { predictOwnMatch: true, autoApprove: false },
      seasons: [{ id: 'demo', name: 'Season 2', status: 'live' }],
    }
  }
  let state
  try { state = JSON.parse(localStorage.getItem(KEY_LS)) } catch { /* fall through */ }
  state = state || seed()
  const save = () => { try { localStorage.setItem(KEY_LS, JSON.stringify(state)) } catch { /* private mode */ } listeners.forEach((f) => f()) }
  const adminOk = (pin) => { if (pin !== ADMIN_PIN) throw new Error('Wrong PIN') }
  const match = (id) => state.matches.find((m) => m.id === id)
  const finalize = (id, r) => {
    Object.assign(match(id), { hg: r.hg, ag: r.ag, homeClub: r.homeClub || null, awayClub: r.awayClub || null, status: 'final', approvedAt: new Date().toISOString() })
    // Same scoring as the database: 3 exact, 1 right result, else 0.
    for (const x of state.predictions.filter((q) => q.matchId === id)) x.points = x.hg === r.hg && x.ag === r.ag ? 3 : Math.sign(x.hg - x.ag) === Math.sign(r.hg - r.ag) ? 1 : 0
  }
  const dropPending = (matchId) => { state.submissions = state.submissions.filter((s) => s.matchId !== matchId) }

  return {
    async load() {
      const snap = structuredClone(state)
      // Picks become visible once their slot has started or the match is final.
      const visible = (matchId) => { const m = match(matchId); return m.status === 'final' || state.slots.find((x) => x.slot === m.slot)?.startedAt }
      snap.predictions = state.predictions.filter((x) => visible(x.matchId))
      delete snap.myPicks; delete snap.archive; delete snap.extras
      snap.seasons = [...state.archive.map((a) => a.season), state.season]
      const seen = new Map([...state.archive.flatMap((a) => a.players), ...state.players, ...(state.extras || [])].map((p) => [p.id, { id: p.id, name: p.name }]))
      snap.allPlayers = [...seen.values()]
      snap.cups = state.cups || []
      snap.yearsReleased = state.yearsReleased || []
      snap.comments = state.comments || []; snap.challenges = state.challenges || []
      return snap
    },
    async loadHistory() {
      const done = (ps, ms) => ms.filter((m) => m.status === 'final').map((m) => ({ id: m.id, no: m.no, slot: m.slot, cycle: m.cycle, home: m.home, away: m.away, hg: m.hg, ag: m.ag, stats: m.stats, imagePath: m.imagePath, forfeit: m.forfeit ?? null, playedAt: m.approvedAt ?? null }))
      return [...state.archive, { season: state.season, players: state.players, matches: state.matches }]
        .map((x) => ({ season: x.season, players: x.players.map((p) => ({ id: p.id, name: p.name })), matches: done(x.players, x.matches), predictions: (x.predictions || state.predictions || []).filter((q) => x.matches.some((m) => m.id === q.matchId)) }))
    },
    async publishOdds(_seasonId, odds, pin) {
      adminOk(pin)
      let n = 0
      for (const o of odds) {
        const m = match(o.match)
        if (!m || m.status === 'final' || state.slots.find((x) => x.slot === m.slot)?.startedAt) continue
        state.odds = (state.odds || []).filter((x) => x.matchId !== m.id)
        state.odds.push({ matchId: m.id, home: o.home, draw: o.draw, away: o.away, line: o.line, over: o.over, under: o.under }); n++
      }
      save(); return { ok: true, published: n }
    },
    // Same checks as place_bet in supabase/schema.sql. Coins are worked out by the shared rules in bets.js.
    async placeBet(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      if (state.season.status !== 'live') throw new Error('This season is finished.')
      const byId = new Map(state.matches.map((m) => [m.id, m]))
      const legs = a.legs.map((l) => {
        const m = byId.get(l.match), o = (state.odds || []).find((x) => x.matchId === l.match)
        if (!m) throw new Error('Game not found.')
        if (m.status === 'final') throw new Error(`Match ${m.no} is already played.`)
        if (state.slots.find((x) => x.slot === m.slot)?.startedAt) throw new Error(`Betting is closed for slot ${m.slot}.`)
        if (!o) throw new Error(`No odds yet for match ${m.no}.`)
        const odds = l.market === 'result' ? { H: o.home, D: o.draw, A: o.away }[l.pick] : { O: o.over, U: o.under }[l.pick]
        if (!odds) throw new Error('Unknown pick.')
        return { matchId: l.match, market: l.market, pick: l.pick, odds, line: l.market === 'total' ? o.line : null }
      })
      const err = checkSlip({ legs, stake: a.stake, free: wallet(state.slips || [], a.playerId, byId_(state.matches)).free })
      if (err) throw new Error(err)
      state.slips = [...(state.slips || []), { id: `b${Date.now()}`, playerId: a.playerId, stake: a.stake, totalOdds: Math.max(1.01, combinedOdds(legs)), placedAt: new Date().toISOString(), legs }]
      save(); return { ok: true }
    },
    async setTitlePick(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      if (state.season.status !== 'live') throw new Error('This season is finished.')
      state.titlePicks = (state.titlePicks || []).filter((x) => x.playerId !== a.playerId)
      state.titlePicks.push({ playerId: a.playerId, pickId: a.pickId })
      save(); return { ok: true }
    },
    async submitPrediction(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const m = match(a.matchId)
      if (m.status === 'final') throw new Error('Match already played.')
      if (state.slots.find((x) => x.slot === m.slot)?.startedAt) throw new Error('Predictions for this slot are locked.')
      if (!state.config.predictOwnMatch && [m.home, m.away].includes(a.playerId)) throw new Error('You cannot predict your own match.')
      state.predictions = state.predictions.filter((x) => !(x.matchId === a.matchId && x.playerId === a.playerId))
      state.predictions.push({ id: `pr${Date.now()}${a.matchId}`, matchId: a.matchId, playerId: a.playerId, hg: a.hg, ag: a.ag, points: null })
      save(); return { ok: true }
    },
    async myPredictions(playerId, pin) {
      if (pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      return state.predictions.filter((x) => x.playerId === playerId).map((x) => ({ matchId: x.matchId, hg: x.hg, ag: x.ag }))
    },
    async adminPredictions(_seasonId, pin) { adminOk(pin); return structuredClone(state.predictions) },
    async addPlayer(name, pin) { adminOk(pin); if (!name.trim()) throw new Error('Name must be 1 to 30 characters.'); const id = `p${Date.now()}`; state.extras = [...(state.extras || []), { id, name: name.trim(), entryId: `e${id}`, clubs: [] }]; save(); return { ok: true, id } },
    async addSlot(_seasonId, pairs, pin) {
      adminOk(pin)
      const ids = pairs.flatMap((p) => [p.home, p.away])
      if (!pairs.length || pairs.length > 10) throw new Error('Add 1 to 10 matches.')
      if (pairs.some((p) => !p.home || !p.away || p.home === p.away)) throw new Error('Pick two different players from this season for every match.')
      if (new Set(ids).size !== ids.length) throw new Error('A player can only play once per slot.')
      const slot = Math.max(...state.matches.map((m) => m.slot)) + 1
      let no = Math.max(...state.matches.map((m) => m.no))
      const round = Math.max(...state.matches.map((m) => m.round)) + 1, cycle = Math.max(...state.matches.map((m) => m.cycle))
      const ent = (id) => state.players.find((p) => p.id === id).entryId
      state.slots.push({ slot, startedAt: null })
      for (const p of pairs) state.matches.push({ id: `m${++no}`, no, slot, round, cycle, home: p.home, away: p.away, homeEntry: ent(p.home), awayEntry: ent(p.away), hg: null, ag: null, homeClub: null, awayClub: null, status: 'scheduled', approvedAt: null })
      save(); return { ok: true, slot }
    },
    async addCycle(_seasonId, pin) {
      adminOk(pin)
      const base = state.matches.filter((m) => m.cycle === 1)
      if (!base.length) throw new Error('There is no first cycle to copy.')
      const cycle = Math.max(...state.matches.map((m) => m.cycle)) + 1, maxSlot = Math.max(...state.matches.map((m) => m.slot)), maxNo = Math.max(...state.matches.map((m) => m.no))
      const slotsOf = [...new Set(base.map((m) => m.slot))].sort((a, b) => a - b)
      slotsOf.forEach((_, i) => state.slots.push({ slot: maxSlot + i + 1, startedAt: null }))
      base.slice().sort((a, b) => a.no - b.no).forEach((m, i) => {
        const swap = cycle % 2 === 0
        state.matches.push({ ...m, id: `m${maxNo + i + 1}`, no: maxNo + i + 1, slot: maxSlot + slotsOf.indexOf(m.slot) + 1, cycle,
          home: swap ? m.away : m.home, away: swap ? m.home : m.away, homeEntry: swap ? m.awayEntry : m.homeEntry, awayEntry: swap ? m.homeEntry : m.awayEntry,
          hg: null, ag: null, homeClub: null, awayClub: null, status: 'scheduled', approvedAt: null })
      })
      save(); return { ok: true, cycle }
    },
    async removeSlot(_seasonId, slot, pin) {
      adminOk(pin)
      if (slot !== Math.max(...state.slots.map((s) => s.slot))) throw new Error('Only the last slot can be removed.')
      if (state.slots.length <= 1) throw new Error('A season needs at least one slot.')
      if (state.matches.some((m) => m.slot === slot && m.status === 'final')) throw new Error('That slot has played matches. Undo those results first.')
      const gone = new Set(state.matches.filter((m) => m.slot === slot).map((m) => m.id))
      state.matches = state.matches.filter((m) => !gone.has(m.id)); state.slots = state.slots.filter((s) => s.slot !== slot)
      state.submissions = state.submissions.filter((x) => !gone.has(x.matchId)); state.predictions = state.predictions.filter((x) => !gone.has(x.matchId))
      save(); return { ok: true }
    },
    async deleteSeason(_id, pin) {
      adminOk(pin)
      if (state.season.status === 'finished') throw new Error('A finished season is part of the league history and cannot be deleted.')
      throw new Error('Deleting a season is not available in the demo.')
    },
    async finishSeason(_id, pin) { adminOk(pin); state.season.status = 'finished'; save(); return { ok: true } },
    async createSeason(name, playerIds, pin) {
      adminOk(pin)
      if (playerIds.length < 2 || playerIds.length % 2) throw new Error('A season needs an even number of players.')
      state.archive.push({ season: { ...state.season, status: 'finished' }, players: state.players, matches: state.matches, predictions: structuredClone(state.predictions) })
      const pool = [...state.players, ...state.archive.flatMap((a) => a.players), ...(state.extras || [])]
      const chosen = playerIds.map((id) => pool.find((p) => p.id === id))
      const id = `demo${state.archive.length + 1}`
      state.season = { id, name, status: 'live' }
      state.players = chosen
      state.matches = generateFixtures(chosen.length).map((f) => ({ id: `${id}m${f.matchNo}`, no: f.matchNo, slot: f.slot, round: f.round, cycle: f.cycle, home: chosen[f.home - 1].id, away: chosen[f.away - 1].id, homeEntry: chosen[f.home - 1].entryId, awayEntry: chosen[f.away - 1].entryId, hg: null, ag: null, homeClub: null, awayClub: null, status: 'scheduled', approvedAt: null }))
      state.slots = Array.from({ length: Math.max(...state.matches.map((m) => m.slot)) }, (_, i) => ({ slot: i + 1, startedAt: null }))
      state.submissions = []; state.predictions = []; state.titlePicks = []; state.odds = []; state.slips = []
      save(); return { ok: true, id }
    },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    async verifyAdmin(pin) { adminOk(pin); return { ok: true } },
    async verifyPlayer(_playerId, pin) { if (pin !== PLAYER_PIN) throw new Error('Wrong PIN'); return { ok: true } },
    async uploadHighlight() { return null },
    async readHighlights() { throw new Error('Reading screenshots needs the live site. Type the score instead.') },
    async friendlySubmit(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      if (!a.opponentId || a.opponentId === a.playerId) throw new Error('Pick an opponent who is not you.')
      state.friendlies = state.friendlies || []
      state.friendlies.unshift({ id: `f${Date.now()}`, home: a.playerId, away: a.opponentId, hg: a.myGoals, ag: a.theirGoals, status: 'confirmed', createdAt: new Date().toISOString() })
      save(); return { ok: true }
    },
    // Banter and challenges in the demo: same rules as the database functions, with the demo player PIN.
    async postComment(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const body = (a.body || '').trim()
      if (body.length < 1 || body.length > 280) throw new Error('Write between 1 and 280 characters.')
      state.comments = [...(state.comments || []), { id: `c${Date.now()}${Math.random()}`, matchId: a.matchId, playerId: a.playerId, body, createdAt: new Date().toISOString() }]
      save(); return { ok: true }
    },
    async deleteComment(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const c = (state.comments || []).find((x) => x.id === a.id)
      if (!c || c.playerId !== a.playerId) throw new Error('You can only delete your own comments.')
      state.comments = state.comments.filter((x) => x.id !== a.id); save(); return { ok: true }
    },
    async adminDeleteComment(id, pin) { adminOk(pin); state.comments = (state.comments || []).filter((x) => x.id !== id); save(); return { ok: true } },
    async challengeCreate(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const list = state.challenges || []
      if (a.toId === a.playerId) throw new Error('Pick another league player, or leave it open to everyone.')
      if (list.filter((c) => c.from === a.playerId && ['open', 'accepted'].includes(c.status)).length >= 4) throw new Error('You already have 4 challenges going. Wait for one to be played or cancel one.')
      if (a.toId && list.some((c) => c.from === a.playerId && c.to === a.toId && ['open', 'accepted'].includes(c.status))) throw new Error('You already challenged them.')
      state.challenges = [{ id: `ch${Date.now()}${Math.random()}`, from: a.playerId, to: a.toId || null, message: (a.message || '').trim().slice(0, 140) || null, status: 'open', acceptedBy: null, friendlyId: null, createdAt: new Date().toISOString() }, ...list]
      save(); return { ok: true }
    },
    async challengeRespond(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const c = (state.challenges || []).find((x) => x.id === a.id)
      if (!c) throw new Error('That challenge is gone.')
      if (c.status !== 'open') throw new Error('That challenge has already been answered.')
      if (a.playerId === c.from) throw new Error('You cannot answer your own challenge. Cancel it instead.')
      if (c.to && c.to !== a.playerId) throw new Error('This challenge is for someone else.')
      if (!c.to && !a.accept) throw new Error('An open challenge just waits for someone to take it.')
      Object.assign(c, { status: a.accept ? 'accepted' : 'declined', acceptedBy: a.accept ? a.playerId : null }); save(); return { ok: true }
    },
    async challengeCancel(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const c = (state.challenges || []).find((x) => x.id === a.id)
      if (!c || c.from !== a.playerId || !['open', 'accepted'].includes(c.status)) throw new Error('You can only cancel your own challenge while it is open or accepted.')
      c.status = 'cancelled'; save(); return { ok: true }
    },
    async challengeComplete(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const c = (state.challenges || []).find((x) => x.id === a.id)
      if (!c || c.status !== 'accepted') throw new Error('Only an accepted challenge can be played.')
      if (![c.from, c.acceptedBy].includes(a.playerId)) throw new Error('Only the two players can log this.')
      if (![a.myGoals, a.theirGoals].every((g) => Number.isInteger(g) && g >= 0 && g <= 30)) throw new Error('Enter scores between 0 and 30.')
      const fid = `f${Date.now()}`
      state.friendlies = [{ id: fid, home: a.playerId, away: a.playerId === c.from ? c.acceptedBy : c.from, hg: a.myGoals, ag: a.theirGoals, status: 'confirmed', createdAt: new Date().toISOString() }, ...(state.friendlies || [])]
      Object.assign(c, { status: 'played', friendlyId: fid }); save(); return { ok: true }
    },
    async adminDeleteChallenge(id, pin) { adminOk(pin); state.challenges = (state.challenges || []).filter((x) => x.id !== id); save(); return { ok: true } },
    async friendlyEdit(id, pin, hg, ag) { adminOk(pin); const f = (state.friendlies || []).find((x) => x.id === id); if (!f) throw new Error('That friendly no longer exists.'); Object.assign(f, { hg, ag }); save(); return { ok: true } },
    async friendlyDelete(id, pin) { adminOk(pin); state.friendlies = (state.friendlies || []).filter((x) => x.id !== id); save(); return { ok: true } },
    async submitScore(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const m = match(a.matchId)
      if (!m) throw new Error('Match not found')
      if (m.status === 'final') throw new Error('This match already has an approved result. Ask the admin to correct it.')
      if (![m.home, m.away].includes(a.playerId)) throw new Error('You can only submit a score for a match you play in.')
      dropPending(m.id)
      if (state.config.autoApprove) { finalize(m.id, a); m.stats = a.stats || null; save(); return { ok: true, final: true } }
      state.submissions.push({ id: `s${Date.now()}`, matchId: m.id, hg: a.hg, ag: a.ag, homeClub: a.homeClub || null, awayClub: a.awayClub || null, by: a.playerId, createdAt: new Date().toISOString() })
      save(); return { ok: true }
    },
    async approve(id, pin) { adminOk(pin); const s = state.submissions.find((x) => x.id === id); if (!s) throw new Error('No longer pending'); finalize(s.matchId, s); dropPending(s.matchId); save(); return { ok: true } },
    async editApprove(id, pin, r) { adminOk(pin); const s = state.submissions.find((x) => x.id === id); if (!s) throw new Error('No longer pending'); finalize(s.matchId, r); dropPending(s.matchId); save(); return { ok: true } },
    async reject(id, pin) { adminOk(pin); state.submissions = state.submissions.filter((x) => x.id !== id); save(); return { ok: true } },
    async setResult(matchId, pin, r) { adminOk(pin); finalize(matchId, r); match(matchId).forfeit = null; dropPending(matchId); save(); return { ok: true } },
    async clearResult(matchId, pin) { adminOk(pin); Object.assign(match(matchId), { hg: null, ag: null, homeClub: null, awayClub: null, status: 'scheduled', approvedAt: null, forfeit: null }); for (const x of state.predictions.filter((q) => q.matchId === matchId)) x.points = null; save(); return { ok: true } },
    async forfeit(matchId, loser, pin) {
      adminOk(pin)
      if (!['home', 'away'].includes(loser)) throw new Error('Pick who did not show.')
      finalize(matchId, loser === 'home' ? { hg: 0, ag: 3 } : { hg: 3, ag: 0 })
      Object.assign(match(matchId), { forfeit: loser, stats: null, imagePath: null }); dropPending(matchId); save(); return { ok: true }
    },
    // The demo keeps no log: it is a private sandbox in this browser. The live site records every change in the database.
    // The demo has no push server: it just remembers the choice so the page can be tried.
    async pushSubscribe(a) { if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN'); return { ok: true } },
    async pushUnsubscribe(a) { if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN'); return { ok: true } },
    async pushStatus(a) { if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN'); return { ok: true, on: false, kinds: [] } },
    async adminAudit(pin) { adminOk(pin); return [] },
    async setCups(cups, pin) { adminOk(pin); state.cups = structuredClone(cups); save(); return { ok: true } },
    async loadLiveDraw() { try { return parseLiveDraw(JSON.parse(localStorage.getItem(KEY_LS))?.liveDraw) } catch { return null } },
    async setLiveDraw(draw, pin) { adminOk(pin); state.liveDraw = draw || null; save(); return { ok: true } },
    async setYearsReleased(years, pin) { adminOk(pin); state.yearsReleased = years.filter((y) => Number.isInteger(y)); save(); return { ok: true } },
    async setConfig(key, on, pin) { adminOk(pin); if (!CONFIG_KEYS[key]) throw new Error('Unknown setting.'); state.config = { ...state.config, [key]: !!on }; save(); return { ok: true } },
    async setSlotDeadline(_s, slot, deadline, pin) { adminOk(pin); const x = state.slots.find((s) => s.slot === slot); if (!x) throw new Error('Slot not found'); x.deadline = deadline; save(); return { ok: true } },
    async resetPin(_p, newPin, pin) { adminOk(pin); if (!/^\d{4,6}$/.test(newPin)) throw new Error('A PIN is 4 to 6 digits.'); return { ok: true } },
    async renamePlayer(id, name, pin) { adminOk(pin); if (!name.trim()) throw new Error('Name must be 1 to 30 characters.'); state.players.find((p) => p.id === id).name = name.trim(); save(); return { ok: true } },
    async setClubs(entryId, clubs, pin) { adminOk(pin); state.players.find((p) => p.entryId === entryId).clubs = [...new Set(clubs.map((c) => c.trim()).filter(Boolean))]; save(); return { ok: true } },
    async setSlotStarted(_s, slot, started, pin) { adminOk(pin); state.slots.find((s) => s.slot === slot).startedAt = started ? new Date().toISOString() : null; save(); return { ok: true } },
  }
}

// The cups live in one config row as JSON. A broken value must never take the site down, so anything odd reads as no cups.
function parseCups(text) {
  try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}

// The years the admin has released for the yearly recap: a JSON array of whole years, anything odd reads as none.
function parseYears(text) {
  try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v.filter((y) => Number.isInteger(y)).sort((a, b) => b - a) : [] } catch { return [] }
}

const CONFIG_KEYS = { autoApprove: 'auto_approve', predictOwnMatch: 'predict_own_match' }

export const store = isDemo ? makeDemoStore() : makeSupabaseStore()
