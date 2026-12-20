// All-time records and streaks, across every season. League games only; forfeits (a 3-0 awarded for a no-show)
// are not real games, so they are left out of every record and never break or extend a streak.
import { allGames, playerGames } from './matchStats.js'

/** Longest run of consecutive games where `ok(game)` is true, from one player's games (oldest first). */
export function longestRun(log, ok) {
  let best = null, cur = null
  for (const g of log) {
    if (ok(g)) { cur = cur ? { ...cur, length: cur.length + 1, to: g } : { length: 1, from: g, to: g }; if (!best || cur.length > best.length) best = cur } else cur = null
  }
  return best
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const label = (g) => g.seasonName
const span = (run) => (run.from.seasonId === run.to.seasonId ? label(run.from) : `${label(run.from)} to ${label(run.to)}`)

/**
 * Returns [{ key, title, value, holders: [{ name, detail }] }], only for records that exist.
 * history: loadHistory() output; nameOf: id -> name.
 */
export function computeRecords(history, nameOf) {
  const games = allGames(history).filter((m) => m.hg != null && m.ag != null && !m.forfeit)
  if (!games.length) return []
  const ids = [...new Set(games.flatMap((m) => [m.home, m.away]))]
  const logs = new Map(ids.map((id) => [id, playerGames(games, id)]))
  const out = []
  const add = (key, title, value, holders) => { if (holders.length) out.push({ key, title, value, holders }) }
  // The best value, with everyone who shares it.
  const best = (items, score) => {
    const top = Math.max(...items.map(score)); return top > 0 ? { top, hit: items.filter((x) => score(x) === top) } : null
  }

  // Streaks: one entry per player (their longest), then the best of those.
  const streak = (key, title, ok, one, many) => {
    const runs = ids.map((id) => ({ id, run: longestRun(logs.get(id), ok) })).filter((x) => x.run)
    const b = best(runs, (x) => x.run.length)
    if (b) add(key, title, plural(b.top, one, many), b.hit.map((x) => ({ name: nameOf(x.id), detail: span(x.run) })))
  }
  streak('winStreak', 'Longest winning run', (g) => g.res === 'W', 'win', 'wins')
  streak('unbeaten', 'Longest unbeaten run', (g) => g.res !== 'L', 'game', 'games')
  streak('lossStreak', 'Longest losing run', (g) => g.res === 'L', 'defeat', 'defeats')

  // Single games.
  const all = ids.flatMap((id) => logs.get(id).filter((g) => g.venue === 'H'))
  const gameDetail = (g) => `${nameOf(g.home)} ${g.hg}–${g.ag} ${nameOf(g.away)}, ${label(g)}`
  let b = best(all, (g) => Math.abs(g.hg - g.ag))
  if (b) add('biggestWin', 'Biggest win', plural(b.top, 'goal', 'goals'), b.hit.map((g) => ({ name: nameOf(g.hg > g.ag ? g.home : g.away), detail: gameDetail(g) })))
  b = best(all, (g) => g.hg + g.ag)
  if (b) add('mostGoals', 'Most goals in a game', plural(b.top, 'goal', 'goals'), b.hit.map((g) => ({ name: `${nameOf(g.home)} v ${nameOf(g.away)}`, detail: `${g.hg}–${g.ag}, ${label(g)}` })))
  const sides = ids.flatMap((id) => logs.get(id).map((g) => ({ id, g })))
  b = best(sides, (x) => x.g.gf)
  if (b) add('mostByOne', 'Most goals by one player in a game', plural(b.top, 'goal', 'goals'), b.hit.map((x) => ({ name: nameOf(x.id), detail: `${x.g.gf}–${x.g.ga} v ${nameOf(x.g.opp)}, ${label(x.g)}` })))
  // Biggest win that was also the closest to a clean sheet is overkill; a high-scoring draw is a nicer curiosity.
  const draws = all.filter((g) => g.hg === g.ag)
  b = best(draws, (g) => g.hg + g.ag)
  if (b) add('drawGoals', 'Highest-scoring draw', `${b.hit[0].hg}–${b.hit[0].ag}`, b.hit.map((g) => ({ name: `${nameOf(g.home)} v ${nameOf(g.away)}`, detail: label(g) })))

  // A whole season for one player.
  const seasons = ids.flatMap((id) => {
    const by = new Map()
    for (const g of logs.get(id)) { const s = by.get(g.seasonId) || { id, seasonName: g.seasonName, pts: 0, gf: 0, ga: 0, mp: 0 }; s.pts += g.res === 'W' ? 3 : g.res === 'D' ? 1 : 0; s.gf += g.gf; s.ga += g.ga; s.mp++; by.set(g.seasonId, s) }
    return [...by.values()]
  })
  // Seasons of different lengths: compare points per game, but only for players who played at least 7 games.
  const full = seasons.filter((s) => s.mp >= 7)
  b = best(full, (s) => Math.round((s.pts / s.mp) * 1000))
  if (b) add('seasonPpg', 'Best points per game in a season', (b.top / 1000).toFixed(2), b.hit.map((s) => ({ name: nameOf(s.id), detail: `${s.pts} pts from ${s.mp}, ${s.seasonName}` })))
  b = best(seasons, (s) => s.gf)
  if (b) add('seasonGoals', 'Most goals in a season', `${b.top}`, b.hit.map((s) => ({ name: nameOf(s.id), detail: `${s.mp} games, ${s.seasonName}` })))
  const tight = full.filter((s) => s.mp >= 7)
  if (tight.length) {
    const lo = Math.min(...tight.map((s) => s.ga / s.mp)), hit = tight.filter((s) => s.ga / s.mp === lo)
    add('seasonDef', 'Fewest goals conceded per game in a season', lo.toFixed(2), hit.map((s) => ({ name: nameOf(s.id), detail: `${s.ga} in ${s.mp}, ${s.seasonName}` })))
  }
  return out
}
