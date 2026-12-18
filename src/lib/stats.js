// Stats layer: every number on the site is derived here from APPROVED matches. Nothing is stored.
// Rules are ported from the spreadsheet (handoff sections 6 and 7).
//
// Inputs
//   players: [{ id, name }]            (order = "listed first" for tie-breaks)
//   matches: [{ id, no, slot, cycle, home, away, hg, ag }]   home/away are player ids; only final matches
//
// Keep this file free of React and Supabase so it stays easy to test.

export const WIN_PTS = 3
export const DRAW_PTS = 1
export const MIN_GAMES_GOLDEN_GLOVE = 5
export const COMPOSITE_GD_WEIGHT = 0.3

const clamp = (lo, hi, x) => Math.min(hi, Math.max(lo, x))
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const resultOf = (gf, ga) => (gf > ga ? 'W' : gf < ga ? 'L' : 'D')
const ptsOf = (r) => (r === 'W' ? WIN_PTS : r === 'D' ? DRAW_PTS : 0)

/** Per-player chronological log (by match number) of finished games. */
export function buildLogs(players, matches) {
  const logs = new Map(players.map((p) => [p.id, []]))
  const sorted = [...matches].sort((a, b) => a.no - b.no)
  for (const m of sorted) {
    const add = (pid, opp, gf, ga, venue) => {
      if (!logs.has(pid)) return
      const res = resultOf(gf, ga)
      logs.get(pid).push({ matchId: m.id, no: m.no, slot: m.slot, cycle: m.cycle, opp, gf, ga, venue, res, pts: ptsOf(res) })
    }
    add(m.home, m.away, m.hg, m.ag, 'H')
    add(m.away, m.home, m.ag, m.hg, 'A')
  }
  return logs
}

/** Longest run of consecutive log entries that satisfy `test`. */
function longestRun(log, test) {
  let best = 0, cur = 0
  for (const g of log) {
    cur = test(g) ? cur + 1 : 0
    best = Math.max(best, cur)
  }
  return best
}

/** Current streak at the end of the log: { type: 'W'|'D'|'L', count } or null. */
function currentStreak(log) {
  if (!log.length) return null
  const type = log[log.length - 1].res
  let count = 0
  for (let i = log.length - 1; i >= 0 && log[i].res === type; i--) count++
  return { type, count }
}

/** Split played games in two halves (first half = floor(n/2) games) and compare. */
export function halves(log) {
  const n = log.length
  const k = Math.floor(n / 2)
  const stat = (g) => g.length
    ? { n: g.length, ppg: sum(g.map((x) => x.pts)) / g.length, gdpg: sum(g.map((x) => x.gf - x.ga)) / g.length }
    : null
  const first = stat(log.slice(0, k))
  const second = stat(log.slice(k))
  const ppgChange = first && second ? second.ppg - first.ppg : null
  const gdChange = first && second ? second.gdpg - first.gdpg : null
  let trend = 'Flat'
  if (ppgChange !== null) {
    if ((ppgChange > 0 && gdChange >= 0) || (ppgChange >= 0 && gdChange > 0)) trend = 'Up'
    else if ((ppgChange < 0 && gdChange <= 0) || (ppgChange <= 0 && gdChange < 0)) trend = 'Down'
  }
  return { first, second, ppgChange, gdChange, trend }
}

function rowFromLog(player, log) {
  const mp = log.length
  const w = log.filter((g) => g.res === 'W').length
  const d = log.filter((g) => g.res === 'D').length
  const l = log.filter((g) => g.res === 'L').length
  const gf = sum(log.map((g) => g.gf))
  const ga = sum(log.map((g) => g.ga))
  const pts = w * WIN_PTS + d * DRAW_PTS
  const ppg = mp ? pts / mp : 0
  const gd = gf - ga
  const home = log.filter((g) => g.venue === 'H')
  const away = log.filter((g) => g.venue === 'A')
  const ppgOf = (g) => (g.length ? sum(g.map((x) => x.pts)) / g.length : 0)
  const diff = ppgOf(home) - ppgOf(away)
  return {
    id: player.id, name: player.name, mp, w, d, l, gf, ga, gd, pts, ppg,
    winPct: mp ? w / mp : 0,
    composite: mp ? ppg + COMPOSITE_GD_WEIGHT * (gd / mp) : 0,
    form: log.slice(-5).map((g) => g.res),
    streak: currentStreak(log),
    bestWinStreak: longestRun(log, (g) => g.res === 'W'),
    bestUnbeaten: longestRun(log, (g) => g.res !== 'L'),
    longestLosing: longestRun(log, (g) => g.res === 'L'),
    cleanSheets: log.filter((g) => g.ga === 0).length,
    homePpg: ppgOf(home), awayPpg: ppgOf(away),
    homeAway: !home.length || !away.length ? 'Balanced' : diff > 0.3 ? 'Home-strong' : diff < -0.3 ? 'Away-strong' : 'Balanced',
    halves: halves(log),
  }
}

// Mini-table points/GD among a tied group, for the head-to-head tiebreak.
function miniTable(ids, matches) {
  const t = new Map(ids.map((id) => [id, { pts: 0, gd: 0 }]))
  for (const m of matches) {
    if (!t.has(m.home) || !t.has(m.away)) continue
    const h = resultOf(m.hg, m.ag)
    t.get(m.home).pts += ptsOf(h)
    t.get(m.away).pts += ptsOf(h === 'W' ? 'L' : h === 'L' ? 'W' : 'D')
    t.get(m.home).gd += m.hg - m.ag
    t.get(m.away).gd += m.ag - m.hg
  }
  return t
}

/**
 * League table. Order: PTS, GD, GF, then head-to-head (points, then GD among the tied players),
 * then listing order.
 */
export function computeTable(players, matches) {
  const logs = buildLogs(players, matches)
  const rows = players.map((p, i) => ({ ...rowFromLog(p, logs.get(p.id)), _i: i }))
  rows.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a._i - b._i)

  // Re-order each run of rows that are still level after PTS/GD/GF using head-to-head.
  const out = []
  for (let i = 0; i < rows.length; ) {
    let j = i + 1
    while (j < rows.length && rows[j].pts === rows[i].pts && rows[j].gd === rows[i].gd && rows[j].gf === rows[i].gf) j++
    const group = rows.slice(i, j)
    if (group.length > 1) {
      const mt = miniTable(group.map((r) => r.id), matches)
      group.sort((a, b) => mt.get(b.id).pts - mt.get(a.id).pts || mt.get(b.id).gd - mt.get(a.id).gd || a._i - b._i)
    }
    out.push(...group)
    i = j
  }
  return out.map(({ _i, ...r }, idx) => ({ ...r, pos: idx + 1 }))
}

/** Strength is shrunk toward zero until a player has played a few games, so one early result can't make them look like the best (or worst) in the league. */
export const STRENGTH_SHRINK_GAMES = 3

/**
 * Match ratings (base and opponent-adjusted) for every finished game of every player.
 * The opponent's strength is judged from the table going INTO that slot (games from earlier slots only),
 * so a rating, and the Player of the Round it decides, never changes once the slot is played.
 */
export function computeRatings(players, matches) {
  const logs = buildLogs(players, matches)
  const strengthBefore = new Map() // slot -> Map(playerId -> strength)
  for (const slot of new Set(matches.map((m) => m.slot))) {
    const before = computeTable(players, matches.filter((m) => m.slot < slot))
    const str = new Map(before.map((r) => [r.id, r.mp ? (r.composite * r.mp) / (r.mp + STRENGTH_SHRINK_GAMES) : 0]))
    const avg = players.length ? sum(players.map((p) => str.get(p.id) ?? 0)) / players.length : 0
    strengthBefore.set(slot, { str, avg })
  }
  const out = new Map()
  for (const p of players) {
    const list = logs.get(p.id).map((g) => {
      const base = clamp(1, 10, 6 + (g.res === 'W' ? 2 : g.res === 'D' ? 0.5 : -1) + 0.3 * g.gf - 0.2 * g.ga + (g.ga === 0 ? 0.5 : 0))
      const { str, avg } = strengthBefore.get(g.slot)
      const mult = clamp(0.7, 1.3, 1 + 0.15 * ((str.get(g.opp) ?? 0) - avg))
      return { ...g, base, adj: clamp(1, 10, base * mult) }
    })
    out.set(p.id, list)
  }
  return out
}

/** Head-to-head from each row player's point of view, across both fixtures. */
export function computeH2H(players, matches) {
  const grid = {}
  for (const a of players) {
    grid[a.id] = {}
    for (const b of players) if (a.id !== b.id) grid[a.id][b.id] = { mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0 }
  }
  const add = (a, b, gf, ga) => {
    const c = grid[a]?.[b]
    if (!c) return
    c.mp++; c.gf += gf; c.ga += ga; c.gd += gf - ga
    const r = resultOf(gf, ga)
    if (r === 'W') c.w++; else if (r === 'D') c.d++; else c.l++
  }
  for (const m of matches) { add(m.home, m.away, m.hg, m.ag); add(m.away, m.home, m.ag, m.hg) }
  return grid
}

// Pick the leader by `value` (higher wins). Ties go to whoever is listed first. Returns null if no one qualifies.
function leader(items, value, qualifies = () => true) {
  let best = null
  for (const it of items) {
    if (!qualifies(it)) continue
    const v = value(it)
    if (best === null || v > best.value) best = { item: it, value: v }
  }
  return best
}

/** All awards (handoff section 7). Each is { player, value } or null / a list. */
export function computeAwards(players, matches) {
  const table = computeTable(players, matches)
  const ratings = computeRatings(players, matches)
  const name = new Map(players.map((p) => [p.id, p.name]))
  // Table rows in listing order so "ties go to whoever is listed first" holds.
  const listed = players.map((p) => table.find((r) => r.id === p.id))
  const played = listed.filter((r) => r.mp > 0)
  const pick = (best, fmt = (v) => v) => (best ? { id: best.item.id, name: best.item.name, value: fmt(best.value) } : null)

  const goldenBoot = pick(leader(played, (r) => r.gf, (r) => r.gf > 0))
  const goldenGlove = pick(leader(played, (r) => -(r.ga / r.mp), (r) => r.mp >= MIN_GAMES_GOLDEN_GLOVE), (v) => -v)
  const mostImproved = pick(leader(played, (r) => r.halves.ppgChange ?? -Infinity, (r) => (r.halves.ppgChange ?? 0) > 0), (v) => v)
  const bottleJob = pick(leader(played, (r) => -(r.halves.ppgChange ?? Infinity), (r) => (r.halves.ppgChange ?? 0) < 0))

  // Biggest blowout: largest winning margin in one match; first match number wins a tie.
  let blowout = null
  for (const m of [...matches].sort((a, b) => a.no - b.no)) {
    const margin = Math.abs(m.hg - m.ag)
    if (margin > 0 && (!blowout || margin > blowout.margin)) {
      blowout = { margin, matchNo: m.no, id: m.hg > m.ag ? m.home : m.away, hg: m.hg, ag: m.ag }
    }
  }
  if (blowout) blowout.name = name.get(blowout.id)

  // Player of the Round: best single-match adjusted rating per slot.
  const playerOfRound = []
  const slots = [...new Set(matches.map((m) => m.slot))].sort((a, b) => a - b)
  for (const slot of slots) {
    let best = null
    for (const p of players) {
      for (const g of ratings.get(p.id)) {
        if (g.slot === slot && (!best || g.adj > best.value)) best = { id: p.id, name: p.name, value: g.adj, matchNo: g.no }
      }
    }
    if (best) playerOfRound.push({ slot, ...best })
  }

  // Player of the Cycle: best composite using only that cycle's matches.
  const playerOfCycle = []
  for (const cycle of [...new Set(matches.map((m) => m.cycle))].sort()) {
    const rows = computeTable(players, matches.filter((m) => m.cycle === cycle))
    const listedRows = players.map((p) => rows.find((r) => r.id === p.id))
    const best = leader(listedRows.filter((r) => r.mp > 0), (r) => r.composite)
    if (best) playerOfCycle.push({ cycle, ...pick(best) })
  }

  const playerOfTournament = pick(leader(played, (r) => r.composite))
  const avgRating = (id) => { const l = ratings.get(id); return l.length ? sum(l.map((g) => g.adj)) / l.length : 0 }
  const bestAvgRating = pick(leader(played, (r) => avgRating(r.id)))

  const woodenSpoon = played.length ? { id: table[table.length - 1].id, name: table[table.length - 1].name, value: table[table.length - 1].pts } : null

  const top4 = new Set(table.slice(0, 4).map((r) => r.id))
  const winsVsTop4 = (r) => ratings.get(r.id).filter((g) => g.res === 'W' && top4.has(g.opp)).length
  const giantKiller = pick(leader(played, winsVsTop4, (r) => winsVsTop4(r) > 0))
  const cleanSheetKing = pick(leader(played, (r) => r.cleanSheets, (r) => r.cleanSheets > 0))

  // Biggest Bully: ordered pair with the largest aggregate goal difference.
  const h2h = computeH2H(players, matches)
  let bully = null
  for (const a of players) for (const b of players) {
    if (a.id === b.id) continue
    const gd = h2h[a.id][b.id].gd
    if (gd > 0 && (!bully || gd > bully.gd)) bully = { id: a.id, name: a.name, victimId: b.id, victim: b.name, gd }
  }

  return {
    goldenBoot, goldenGlove, mostImproved, biggestBlowout: blowout, playerOfRound, playerOfCycle,
    playerOfTournament, bestAvgRating, woodenSpoon, bottleJob, giantKiller, cleanSheetKing, biggestBully: bully,
  }
}

/** Points for a prediction (Phase 2): 3 exact score, 1 right result, else 0. */
export function predictionPoints(pred, actual) {
  if (pred.hg === actual.hg && pred.ag === actual.ag) return 3
  return Math.sign(pred.hg - pred.ag) === Math.sign(actual.hg - actual.ag) ? 1 : 0
}

// ------------------------------------------------------------------ Phase 2

/**
 * Title race. `allMatches` includes unplayed ones ({home, away, status}); `table` is computeTable's output.
 * maxPts = points now + 3 for every match still to play.
 * A player is OUT when even a perfect run cannot reach the leader's CURRENT points (the leader never loses points).
 * Level on points is still alive: the tiebreaks (GD, GF, head-to-head) decide.
 * The leader has CLINCHED when they already have more than anyone else can reach.
 */
export function computeTitleRace(table, allMatches) {
  const left = new Map(table.map((r) => [r.id, 0]))
  for (const m of allMatches) {
    if (m.status === 'final') continue
    if (left.has(m.home)) left.set(m.home, left.get(m.home) + 1)
    if (left.has(m.away)) left.set(m.away, left.get(m.away) + 1)
  }
  const leaderPts = table.length ? table[0].pts : 0
  const rows = table.map((r) => ({ id: r.id, name: r.name, pos: r.pos, pts: r.pts, mp: r.mp, remaining: left.get(r.id), maxPts: r.pts + WIN_PTS * left.get(r.id) }))
  const done = rows.length > 0 && rows.every((r) => r.remaining === 0)
  const out = rows.map((r, i) => {
    const bestOther = Math.max(-1, ...rows.filter((_, j) => j !== i).map((o) => o.maxPts))
    let status = 'In the race'
    if (done) status = i === 0 ? 'Champion' : 'Out'
    else if (i === 0 && r.mp > 0 && r.pts > bestOther) status = 'Champion (clinched)'
    else if (r.maxPts < leaderPts) status = 'Out'
    return { ...r, status, canWin: !status.startsWith('Out'), gapToLeader: leaderPts - r.pts, pointsToClinch: i === 0 ? Math.max(0, bestOther + 1 - r.pts) : null }
  })
  return out
}

/** Prediction leaderboard: 3 exact, 1 right result, from predictions that already have points. */
export function predictionLeaderboard(players, predictions) {
  const rows = players.map((p, i) => {
    const mine = predictions.filter((x) => x.playerId === p.id && x.points !== null && x.points !== undefined)
    return { id: p.id, name: p.name, points: sum(mine.map((x) => x.points)), exact: mine.filter((x) => x.points === 3).length, correct: mine.filter((x) => x.points === 1).length, played: mine.length, _i: i }
  })
  rows.sort((a, b) => b.points - a.points || b.exact - a.exact || a._i - b._i)
  return rows.map(({ _i, ...r }, idx) => ({ ...r, pos: idx + 1 }))
}

// ------------------------------------------------------------------ Phase 3
// seasonsData: [{ season: {id,name,status}, players: [{id,name}], matches: [final matches in the usual shape] }]
// Player ids are the global player ids, so the same person is the same row across seasons.

/** Champion of one season: the table leader (only if somebody has played). */
export function seasonChampion(players, matches) {
  const table = computeTable(players, matches)
  return table.length && table[0].mp > 0 ? table[0] : null
}

/** Hall of fame: for every season, its champion and its awards. Finished seasons carry a real title. */
export function computeHallOfFame(seasonsData) {
  return seasonsData.map(({ season, players, matches }) => ({
    season,
    champion: seasonChampion(players, matches),
    awards: computeAwards(players, matches),
    played: matches.length,
  }))
}

/** All-time stats: titles (finished seasons only), summed table numbers and combined head-to-head. */
export function computeAllTime(seasonsData) {
  const byId = new Map()
  const allMatches = []
  for (const { season, players, matches } of seasonsData) {
    const table = computeTable(players, matches)
    table.forEach((r) => {
      const t = byId.get(r.id) || { id: r.id, name: r.name, seasons: 0, titles: 0, mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, bestFinish: null }
      t.name = r.name
      if (r.mp > 0) {
        t.seasons++
        t.bestFinish = t.bestFinish === null ? r.pos : Math.min(t.bestFinish, r.pos)
        if (season.status === 'finished' && r.pos === 1) t.titles++
      }
      for (const k of ['mp', 'w', 'd', 'l', 'gf', 'ga', 'pts']) t[k] += r[k]
      byId.set(r.id, t)
    })
    allMatches.push(...matches)
  }
  const rows = [...byId.values()].map((t) => ({ ...t, gd: t.gf - t.ga, ppg: t.mp ? t.pts / t.mp : 0 }))
  rows.sort((a, b) => b.titles - a.titles || b.pts - a.pts || b.gd - a.gd || a.name.localeCompare(b.name))
  const players = rows.map((r) => ({ id: r.id, name: r.name }))
  return { rows: rows.map((r, i) => ({ ...r, pos: i + 1 })), players, h2h: computeH2H(players, allMatches), matches: allMatches, awards: computeAwards(players, allMatches) }
}
