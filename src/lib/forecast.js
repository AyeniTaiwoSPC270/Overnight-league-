// Forecasts from the power-ranking (Elo) ratings: who is favoured in a game, and how likely each player is to win
// the title. These are estimates, not promises. Nothing here is stored.
import { ELO_START, expected } from './elo.js'
import { allGames } from './matchStats.js'

export const DEFAULT_DRAW_RATE = 0.1

/** Share of finished league games that were draws (forfeits are not real games). */
export function drawRateOf(games) {
  const real = games.filter((m) => m.hg != null && m.ag != null && !m.forfeit)
  return real.length ? real.filter((m) => m.hg === m.ag).length / real.length : DEFAULT_DRAW_RATE
}

/** Chances of a win for A, a draw, or a win for B. They always add up to 1. */
export function winProbs(eloA = ELO_START, eloB = ELO_START, drawRate = DEFAULT_DRAW_RATE) {
  const e = expected(eloA, eloB) // A's expected score (a win counts 1, a draw a half)
  const a = Math.max(0, e - drawRate / 2), b = Math.max(0, 1 - e - drawRate / 2)
  const draw = Math.max(0, 1 - a - b)
  return { a, draw, b }
}

// How many goals of winning margin one full "unit" of win-chance gap is worth (win chance for A minus win chance for B).
// Fitted on this league's own games: the harder a favourite is favoured, the bigger the usual margin.
export const GOALS_PER_EDGE = 3.4

/**
 * Likely score. How many goals there will be comes from the two players' own games (this league is high scoring,
 * about 9 a game); who is ahead, and by how much, comes from the win chances, so the score always agrees with them.
 * ta, tb: goalTrends() of the two players; probs: winProbs(). `ga`/`gb` keep the decimals.
 */
export function likelyScore(ta, tb, probs) {
  if (!ta?.mp || !tb?.mp || !probs) return null
  const total = (ta.avgTotal + tb.avgTotal) / 2
  const margin = GOALS_PER_EDGE * (probs.a - probs.b)
  const ga = Math.max(0, (total + margin) / 2), gb = Math.max(0, (total - margin) / 2)
  let a = Math.round(ga), b = Math.round(gb)
  // Rounding must not turn a clear favourite into a draw.
  if (a === b && Math.abs(margin) >= 0.75) { if (margin > 0) a++; else b++ }
  return { ga, gb, a, b }
}

// A small seedable random generator so a simulation can be repeated exactly in a test.
export function rng(seed = 1) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/** Every pairing home and away, for a fresh season. */
export const freshFixtures = (ids) => ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => ({ home: a, away: b })))

/**
 * Plays the rest of a season many times over. players: [{ id, elo, pts }], fixtures: [{ home, away }] still to play.
 * Returns [{ id, title (0-1), top2 (0-1), avgPts }] best first. Ties on points go to a coin toss, which is
 * close enough (the real tiebreak is goal difference).
 */
export function simulateTitle(players, fixtures, { runs = 10000, drawRate = DEFAULT_DRAW_RATE, seed = 7 } = {}) {
  const rand = rng(seed), idx = new Map(players.map((p, i) => [p.id, i]))
  const fx = fixtures.filter((f) => idx.has(f.home) && idx.has(f.away)).map((f) => ({ h: idx.get(f.home), a: idx.get(f.away), p: winProbs(players[idx.get(f.home)].elo, players[idx.get(f.away)].elo, drawRate) }))
  const title = players.map(() => 0), top2 = players.map(() => 0), sum = players.map(() => 0)
  for (let r = 0; r < runs; r++) {
    const pts = players.map((p) => p.pts || 0)
    for (const f of fx) {
      const u = rand()
      if (u < f.p.a) pts[f.h] += 3
      else if (u < f.p.a + f.p.draw) { pts[f.h]++; pts[f.a]++ } else pts[f.a] += 3
    }
    // random tiebreak: add a tiny noise term
    const order = pts.map((p, i) => [p + rand() * 0.001, i]).sort((x, y) => y[0] - x[0])
    title[order[0][1]]++; top2[order[0][1]]++; top2[order[1]?.[1] ?? order[0][1]] += order[1] ? 1 : 0
    pts.forEach((p, i) => { sum[i] += p })
  }
  return players.map((p, i) => ({ id: p.id, title: title[i] / runs, top2: top2[i] / runs, avgPts: sum[i] / runs })).sort((x, y) => y.title - x.title)
}

/**
 * The title odds for the page and the share card. In a season in progress it plays out the games left from the
 * points players have now; once the season is finished it plays a whole new one. Returns null if there is
 * nothing to play. matches: this season's matches ({home, away, status}); table: [{id, pts}].
 */
export function buildTitleOdds({ players, matches, table, eloRows, history, finished, runs = 10000 }) {
  const elo = new Map(eloRows.map((r) => [r.id, r.elo])), pts = new Map(table.map((r) => [r.id, r.pts]))
  const ps = players.map((p) => ({ id: p.id, name: p.name, elo: elo.get(p.id) ?? ELO_START, pts: finished ? 0 : pts.get(p.id) || 0 }))
  const fixtures = finished ? freshFixtures(ps.map((p) => p.id)) : matches.filter((m) => m.status !== 'final').map((m) => ({ home: m.home, away: m.away }))
  if (!fixtures.length) return null
  const byId = new Map(ps.map((p) => [p.id, p]))
  return simulateTitle(ps, fixtures, { runs, drawRate: drawRateOf(allGames(history)) }).map((r) => ({ ...r, name: byId.get(r.id).name, elo: byId.get(r.id).elo }))
}
