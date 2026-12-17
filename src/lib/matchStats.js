// Football-app style numbers across every season: head-to-head, form, goal trends and a career record.
// Pure functions over the history that store.loadHistory() returns (oldest season first, global player ids).
import { computeTable } from './stats.js'

const resultOf = (gf, ga) => (gf > ga ? 'W' : gf < ga ? 'L' : 'D')

/** One flat, oldest-first list of every finished game, each tagged with the season it was played in. */
export function allGames(history) {
  return (history || []).flatMap((h, si) => [...h.matches]
    .sort((a, b) => a.no - b.no)
    .map((m) => ({ ...m, seasonId: h.season.id, seasonName: h.season.name, seasonIdx: si })))
}

/** A player's games from their own side: goals for/against, home or away, result, opponent. Oldest first. */
export function playerGames(games, id) {
  return games.filter((m) => m.home === id || m.away === id).map((m) => {
    const home = m.home === id
    const gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg
    return { ...m, venue: home ? 'H' : 'A', opp: home ? m.away : m.home, gf, ga, res: resultOf(gf, ga) }
  })
}

/** The last `n` results, oldest first, so the newest sits on the right like every football app. */
export const formOf = (games, id, n = 5) => playerGames(games, id).slice(-n)

/**
 * Everything between two players. `a` is the first player's point of view.
 * `meetings` is newest first, with the score turned round so it always reads a-then-b.
 */
export function headToHead(games, a, b) {
  const meetings = playerGames(games, a).filter((g) => g.opp === b).reverse()
  const t = { mp: meetings.length, w: 0, d: 0, l: 0, gf: 0, ga: 0, meetings, last5: meetings.slice(0, 5), biggestWin: null, biggestLoss: null }
  for (const g of meetings) {
    t[g.res.toLowerCase()]++
    t.gf += g.gf; t.ga += g.ga
    if (g.gf > g.ga && (!t.biggestWin || g.gf - g.ga > t.biggestWin.gf - t.biggestWin.ga)) t.biggestWin = g
    if (g.gf < g.ga && (!t.biggestLoss || g.ga - g.gf > t.biggestLoss.ga - t.biggestLoss.gf)) t.biggestLoss = g
  }
  t.avgTotal = t.mp ? (t.gf + t.ga) / t.mp : 0
  return t
}

/** Scoring habits over a list of one player's games (already from their own side). */
export function goalTrends(log) {
  const mp = log.length
  const n = (f) => log.filter(f).length
  const per = (x) => (mp ? x / mp : 0)
  const sideAvg = (v) => { const g = log.filter((x) => x.venue === v); return { mp: g.length, gf: g.length ? g.reduce((t, x) => t + x.gf, 0) / g.length : 0, ga: g.length ? g.reduce((t, x) => t + x.ga, 0) / g.length : 0 } }
  const best = log.reduce((m, g) => (g.gf - g.ga > (m ? m.gf - m.ga : -Infinity) ? g : m), null)
  const worst = log.reduce((m, g) => (g.gf - g.ga < (m ? m.gf - m.ga : Infinity) ? g : m), null)
  return {
    mp,
    avgFor: per(log.reduce((t, g) => t + g.gf, 0)), avgAgainst: per(log.reduce((t, g) => t + g.ga, 0)),
    avgTotal: per(log.reduce((t, g) => t + g.gf + g.ga, 0)),
    winPct: per(n((g) => g.res === 'W')), cleanSheetPct: per(n((g) => g.ga === 0)), failedToScorePct: per(n((g) => g.gf === 0)),
    bttsPct: per(n((g) => g.gf > 0 && g.ga > 0)),
    home: sideAvg('H'), away: sideAvg('A'),
    biggestWin: best && best.gf > best.ga ? best : null, biggestLoss: worst && worst.gf < worst.ga ? worst : null,
  }
}

/** Season-by-season record for one player: finish, points, W-D-L, goals. Seasons they did not play are left out. */
export function careerOf(history, id) {
  const seasons = []
  for (const h of history || []) {
    const row = computeTable(h.players, h.matches).find((r) => r.id === id)
    if (!row || !row.mp) continue
    seasons.push({ seasonId: h.season.id, seasonName: h.season.name, finished: h.season.status === 'finished', pos: row.pos, of: h.players.length, pts: row.pts, mp: row.mp, w: row.w, d: row.d, l: row.l, gf: row.gf, ga: row.ga })
  }
  const sum = (k) => seasons.reduce((t, s) => t + s[k], 0)
  const mp = sum('mp')
  return {
    seasons, mp, w: sum('w'), d: sum('d'), l: sum('l'), gf: sum('gf'), ga: sum('ga'), pts: sum('pts'),
    titles: seasons.filter((s) => s.finished && s.pos === 1).length,
    winPct: mp ? sum('w') / mp : 0,
  }
}

/** One player's all-time record against every other player they have met, most-played first. */
export function recordVsAll(games, id) {
  const by = new Map()
  for (const g of playerGames(games, id)) {
    const t = by.get(g.opp) || { opp: g.opp, mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }
    t.mp++; t[g.res.toLowerCase()]++; t.gf += g.gf; t.ga += g.ga
    by.set(g.opp, t)
  }
  return [...by.values()].sort((x, y) => y.mp - x.mp || y.w - x.w)
}
