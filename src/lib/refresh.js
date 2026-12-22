// What to fetch again after something changes, so one comment does not make every open phone reload the whole league.

// table that changed -> the parts of the season it can affect. Predictions become readable when a slot starts or a
// match is final, and get their points when it is, so those two bring the predictions along.
const PARTS = {
  matches: ['matches', 'submissions', 'predictions'],
  submissions: ['submissions'],
  slots: ['slots', 'predictions'],
  predictions: ['predictions'],
  title_picks: ['titlePicks'],
  match_odds: ['odds'],
  bet_slips: ['slips'],
  bet_legs: ['slips'],
  friendlies: ['friendlies'],
  match_comments: ['comments'],
  challenges: ['challenges'],
}

/** The parts to reload for these tables, or null for everything (no list given, or a table nobody planned for). */
export function partsFor(tables) {
  if (!tables) return null
  const out = new Set()
  for (const t of tables) { if (!PARTS[t]) return null; PARTS[t].forEach((p) => out.add(p)) }
  return [...out]
}

/** A live event -> the table to reload, or null for everything: matches and slots only come and go when a season does. */
export const tableOf = (e) => ((e.table === 'matches' || e.table === 'slots') && e.eventType !== 'UPDATE' ? null : e.table)

/**
 * Changes exactly when the finished games of any season could have: a result, a season or a player's name. The
 * all-seasons history is only fetched again when this does, not on every bet or comment.
 */
export function historyKey(data) {
  return JSON.stringify([
    data.seasons.map((s) => [s.id, s.name, s.status]),
    data.season.id,
    (data.allPlayers || data.players).map((p) => [p.id, p.name]),
    data.matches.filter((m) => m.status === 'final').map((m) => [m.id, m.hg, m.ag, m.forfeit, m.approvedAt, m.imagePath, Boolean(m.stats)]),
  ])
}
