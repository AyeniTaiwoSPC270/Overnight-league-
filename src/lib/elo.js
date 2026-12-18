// All-time power ranking (Elo) and the FIFA-style player card ratings.
// Elo: everyone starts at 1500. After each league game the winner takes points from the loser; beating
// someone rated above you is worth more, and a bigger winning margin counts for more (World Football Elo
// style). Games are replayed in order: season by season, then by match number.
export const ELO_START = 1500
export const ELO_K = 32
// Player cards. Shown on the "How player cards work" share card (rules.js), so change them here only.
export const CARD_AVG = 72 // a league-average rating
export const CARD_SPREAD = 12 // rating points per standard deviation from the average
export const CARD_MIN = 30, CARD_MAX = 99
export const ELO_PER_OVR = 10 // every 10 Elo above or below 1500 is one point of OVR
export const EXP_BASE = 40, EXP_PER_GAME = 1.5
export const FORM_GAMES = 5
export const TIERS = { gold: 80, silver: 70 } // OVR needed for each colour

export const marginFactor = (gd) => (gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8)
export const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400))

/**
 * history: [{ season, players: [{id,name}], matches: [{no, slot, home, away, hg, ag}] }], oldest season first.
 * Returns rows sorted best first: { id, name, elo, peak, games, change } where `change` is what the
 * most recent slot did to the rating (0 if they didn't play in it).
 */
export function computeElo(history) {
  const r = new Map(), peak = new Map(), games = new Map(), name = new Map(), log = new Map()
  let lastKey = null
  for (const { season, players, matches } of history) {
    for (const p of players) {
      name.set(p.id, p.name)
      if (!r.has(p.id)) { r.set(p.id, ELO_START); peak.set(p.id, ELO_START); games.set(p.id, 0); log.set(p.id, []) }
    }
    for (const m of [...matches].filter((x) => x.hg != null && x.ag != null).sort((a, b) => a.no - b.no)) {
      const a = r.get(m.home), b = r.get(m.away)
      if (a == null || b == null) continue
      const score = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0
      const delta = ELO_K * marginFactor(Math.abs(m.hg - m.ag)) * (score - expected(a, b))
      const key = `${season.id}:${m.slot}`
      for (const [id, d] of [[m.home, delta], [m.away, -delta]]) {
        r.set(id, r.get(id) + d); peak.set(id, Math.max(peak.get(id), r.get(id))); games.set(id, games.get(id) + 1)
        log.get(id).push({ key, d, season: season.name, slot: m.slot })
      }
      lastKey = key
    }
  }
  // Rating after each slot a player played, across seasons, for the progress chart.
  const seriesOf = (id) => {
    const out = []; let elo = ELO_START
    for (const x of log.get(id)) {
      elo += x.d
      if (out.length && out[out.length - 1].key === x.key) out[out.length - 1].elo = Math.round(elo)
      else out.push({ key: x.key, season: x.season, slot: x.slot, elo: Math.round(elo) })
    }
    return out
  }
  return [...r.keys()].map((id) => ({
    id, name: name.get(id), series: seriesOf(id), elo: Math.round(r.get(id)), peak: Math.round(peak.get(id)), games: games.get(id),
    change: Math.round(log.get(id).filter((x) => x.key === lastKey).reduce((t, x) => t + x.d, 0)) || 0,
  })).sort((x, y) => y.elo - x.elo || x.name.localeCompare(y.name)).map((row, i) => ({ ...row, rank: i + 1 }))
}

const clamp = (v) => Math.max(CARD_MIN, Math.min(CARD_MAX, Math.round(v)))
const ppgOf = (gs) => (gs.length ? gs.reduce((t, g) => t + (g.gf > g.ga ? 3 : g.gf === g.ga ? 1 : 0), 0) / gs.length : 0)
const avg = (gs, f) => (gs.length ? gs.reduce((t, g) => t + f(g), 0) / gs.length : 0)

// The raw numbers behind each rating; DEF is negative goals conceded so that higher is better everywhere.
const METRICS = [
  { key: 'ATT', label: 'Attack', raw: (g) => avg(g, (x) => x.gf) },
  { key: 'DEF', label: 'Defence', raw: (g) => -avg(g, (x) => x.ga) },
  { key: 'WIN', label: 'Win rate', raw: (g) => avg(g, (x) => (x.gf > x.ga ? 1 : 0)) },
  { key: 'FRM', label: 'Form', raw: (g) => ppgOf(g.slice(-FORM_GAMES)) },
  { key: 'CS', label: 'Clean sheets', raw: (g) => avg(g, (x) => (x.ga === 0 ? 1 : 0)) },
]

/**
 * FIFA-style cards for everyone: an overall from Elo, plus six ratings out of 99. Each rating compares the
 * player with the rest of the league (72 = league average), so a high-scoring league doesn't max everyone out.
 * Experience is absolute: 40 plus 1.5 per game.
 * eloRows from computeElo; gamesBy: Map(playerId -> [{ gf, ga }] oldest first). Returns Map(playerId -> card).
 */
export function playerCards(eloRows, gamesBy) {
  const played = eloRows.filter((r) => gamesBy.get(r.id)?.length)
  const stats = METRICS.map((m) => {
    const xs = played.map((r) => m.raw(gamesBy.get(r.id)))
    const mean = avg(xs.map((x) => ({ x })), (o) => o.x)
    const sd = Math.sqrt(avg(xs.map((x) => ({ x })), (o) => (o.x - mean) ** 2)) || 1
    return { mean, sd }
  })
  return new Map(eloRows.map((r) => {
    const g = gamesBy.get(r.id) || []
    if (!g.length) return [r.id, { ovr: null, tier: 'none', attrs: [] }]
    const attrs = METRICS.map((m, i) => ({ key: m.key, label: m.label, value: clamp(CARD_AVG + CARD_SPREAD * ((m.raw(g) - stats[i].mean) / stats[i].sd)) }))
    attrs.push({ key: 'EXP', label: 'Experience', value: clamp(EXP_BASE + g.length * EXP_PER_GAME) })
    const ovr = clamp(CARD_AVG + (r.elo - ELO_START) / ELO_PER_OVR)
    return [r.id, { ovr, tier: ovr >= TIERS.gold ? 'gold' : ovr >= TIERS.silver ? 'silver' : 'bronze', attrs }]
  }))
}

/** Every game of one player across seasons, oldest first, from their point of view. */
export function gamesOf(history, playerId) {
  return history.flatMap(({ matches }) => [...matches].filter((m) => m.hg != null).sort((a, b) => a.no - b.no)
    .filter((m) => m.home === playerId || m.away === playerId)
    .map((m) => (m.home === playerId ? { gf: m.hg, ga: m.ag } : { gf: m.ag, ga: m.hg })))
}
