/** A player's unplayed games, soonest first: what the Submit page offers them. */
export const gamesToSubmit = (matches, playerId) =>
  matches.filter((m) => m.status !== 'final' && (m.home === playerId || m.away === playerId)).sort((a, b) => a.slot - b.slot || a.no - b.no)

/** The one to pick for them: their next game with no score sent yet, else the next one waiting for approval. */
export const nextToSubmit = (games, pendingByMatch) => games.find((m) => !pendingByMatch.has(m.id)) ?? games[0] ?? null
