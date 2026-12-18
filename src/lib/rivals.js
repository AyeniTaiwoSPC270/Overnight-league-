// Rivalries: every pair of players, across every season, and how hot each one is.
// Pure functions over the history that Seasons and All-time already use.

export const MIN_GAMES = 3 // a pair needs this many real games to count as a rivalry

/**
 * heat = games played minus the gap in wins. Many games between evenly matched players is hot;
 * a one-sided pair, or two who barely meet, is cold. Ties go to the pair who score more goals.
 */
export const heat = (p) => p.games - Math.abs(p.winsA - p.winsB)

/** All pairs with at least MIN_GAMES real games (forfeits are not games). games: allGames(history). */
export function computeRivalries(games, minGames = MIN_GAMES) {
  const by = new Map()
  for (const m of games) {
    if (m.hg == null || m.ag == null || m.forfeit) continue
    const [a, b] = m.home < m.away ? [m.home, m.away] : [m.away, m.home]
    const key = `${a}|${b}`
    const p = by.get(key) || { a, b, games: 0, winsA: 0, winsB: 0, draws: 0, goalsA: 0, goalsB: 0, biggest: 0 }
    const ga = m.home === a ? m.hg : m.ag, gb = m.home === a ? m.ag : m.hg
    p.games++; p.goalsA += ga; p.goalsB += gb
    if (ga > gb) p.winsA++; else if (gb > ga) p.winsB++; else p.draws++
    p.biggest = Math.max(p.biggest, Math.abs(ga - gb))
    by.set(key, p)
  }
  return [...by.values()].filter((p) => p.games >= minGames)
    .map((p) => ({ ...p, heat: heat(p), goals: p.goalsA + p.goalsB }))
    .sort((x, y) => y.heat - x.heat || y.goals - x.goals || y.games - x.games)
}

/** The hottest rivalry for one player, shown from their side, or null. */
export function topRival(rivalries, id) {
  const p = rivalries.find((r) => r.a === id || r.b === id)
  if (!p) return null
  const me = p.a === id
  return { opp: me ? p.b : p.a, games: p.games, w: me ? p.winsA : p.winsB, l: me ? p.winsB : p.winsA, d: p.draws, gf: me ? p.goalsA : p.goalsB, ga: me ? p.goalsB : p.goalsA }
}

/** A short line about the pair: who leads, or that it is dead level. */
export function verdict(p, nameOf) {
  if (p.winsA === p.winsB) return `Dead level after ${p.games} games`
  const [lead, w, l] = p.winsA > p.winsB ? [p.a, p.winsA, p.winsB] : [p.b, p.winsB, p.winsA]
  return `${nameOf(lead)} leads ${w}-${l}${p.draws ? ` with ${p.draws} draw${p.draws === 1 ? '' : 's'}` : ''}`
}
