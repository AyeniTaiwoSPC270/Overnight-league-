// Pretend odds for every game. Pure maths, no I/O, so the page, the admin "Publish odds" button and the tests agree.
//
// How it works (simple on purpose):
//  1. Each player has an attack and a defence number worked out from finished games, this season's and
//     earlier seasons' (see pastMatches). Last season counts half as much as this one, the season before that a quarter.
//     1.00 is the league average. Attack above 1 scores more; defence above 1 concedes more.
//  2. A few "average" games are mixed in (SHRINK) so one wild result cannot swing a player to extremes.
//  3. Expected goals for each side = league average x own attack x opponent defence.
//  4. Poisson maths turns expected goals into win / draw / loss chances and an over/under chance.
//  5. Odds = 1 / chance, with a small bookmaker margin so nothing is a fair bet.

export const MARGIN = 1.06        // 6% bookmaker margin
export const MIN_ODDS = 1.01      // a near-certain result still pays a little
export const MAX_ODDS = 99
const SHRINK = 3                  // pretend this many average games for every player
const PRIOR_GOALS = 5             // goals per side per game when nothing has been played yet
const MAX_GOALS = 40              // Poisson tail cut-off; the rest is far below 1e-9

const poisson = (lambda) => {
  const out = [Math.exp(-lambda)]
  for (let k = 1; k <= MAX_GOALS; k++) out.push((out[k - 1] * lambda) / k)
  return out
}

/** Decimal odds from a chance, kept to 2 decimals. */
export const toOdds = (p) => {
  if (!(p > 0)) return MAX_ODDS
  return Math.round(Math.min(MAX_ODDS, Math.max(MIN_ODDS, 1 / (p * MARGIN))) * 100) / 100
}

/** Attack/defence per player from a list of finished matches. */
function strengths(players, finals) {
  const s = new Map(players.map((p) => [p.id, { gf: 0, ga: 0, mp: 0 }]))
  let goals = 0, weight = 0
  for (const m of finals) {
    const h = s.get(m.home), a = s.get(m.away)
    if (!h || !a) continue
    const w = m.w ?? 1 // an older season's game carries a weight below 1
    h.gf += m.hg * w; h.ga += m.ag * w; h.mp += w
    a.gf += m.ag * w; a.ga += m.hg * w; a.mp += w
    goals += (m.hg + m.ag) * w; weight += w
  }
  const avg = weight ? goals / (2 * weight) : PRIOR_GOALS
  const out = new Map()
  for (const [id, v] of s) {
    out.set(id, { attack: (v.gf + SHRINK * avg) / (v.mp + SHRINK) / avg, defence: (v.ga + SHRINK * avg) / (v.mp + SHRINK) / avg })
  }
  return { avg, out }
}

/**
 * Finished games from earlier seasons, each tagged with a weight. `history` is every season (oldest first,
 * as store.loadHistory returns it). The season being priced is left out, and so is anything later than it.
 * Player ids are global, so a player's earlier games count for them without any matching by name.
 */
export const SEASON_DECAY = 0.5
export function pastMatches(history, seasonId) {
  const at = (history || []).findIndex((h) => h.season.id === seasonId)
  const before = at < 0 ? (history || []) : history.slice(0, at)
  return before.flatMap((h, i) => {
    const w = SEASON_DECAY ** (before.length - i) // the season just before this one is 0.5, the one before that 0.25
    return h.matches.map((m) => ({ ...m, w }))
  })
}

/** The odds for one fixture given the games finished before it (`past` = pastMatches(), optional). */
export function oddsFromResults(players, finals, home, away, past = []) {
  const { avg, out } = strengths(players, past.length ? [...past, ...finals] : finals)
  const h = out.get(home), a = out.get(away)
  if (!h || !a) return null
  const lh = avg * h.attack * a.defence, la = avg * a.attack * h.defence
  const ph = poisson(lh), pa = poisson(la)
  let win = 0, draw = 0, lose = 0
  for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) {
    const p = ph[i] * pa[j]
    if (i > j) win += p; else if (i === j) draw += p; else lose += p
  }
  const sum = win + draw + lose
  win /= sum; draw /= sum; lose /= sum
  // Total goals of two independent Poisson counts is one Poisson count. The line sits on the .5 nearest the average.
  const expected = lh + la
  const line = Math.round(expected - 0.5) + 0.5
  const total = poisson(expected)
  let under = 0
  for (let k = 0; k < line; k++) under += total[k]
  return {
    home: toOdds(win), draw: toOdds(draw), away: toOdds(lose),
    line, over: toOdds(1 - under), under: toOdds(under),
  }
}

/**
 * Odds for every match, keyed by match id. A played match gets the odds it would have had on the morning
 * of that game (only earlier match numbers count), so a past game shows what the price was, not hindsight.
 * An unplayed match uses everything finished so far.
 */
export function computeOdds(players, matches, past = []) {
  const finals = matches.filter((m) => m.status === 'final').sort((a, b) => a.no - b.no)
  const out = new Map()
  for (const m of matches) {
    const before = m.status === 'final' ? finals.filter((f) => f.no < m.no) : finals
    const o = oddsFromResults(players, before, m.home, m.away, past)
    if (o) out.set(m.id, o)
  }
  return out
}

/** Which outcome won a finished match: result pick (H/D/A) and total pick (O/U) for a line. */
export function winningPicks(m, line) {
  if (m.status !== 'final') return null
  return { result: m.hg > m.ag ? 'H' : m.hg === m.ag ? 'D' : 'A', total: m.hg + m.ag > line ? 'O' : 'U' }
}
