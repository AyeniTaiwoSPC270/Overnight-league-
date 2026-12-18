// Friendlies are casual games (counted as soon as one player logs them) kept apart from the league. This module turns the confirmed ones into the same
// shape the league maths already understands, so the table and head-to-head code are reused, never copied.
// Nothing here feeds odds, awards, recaps or facts: those only ever read league matches.

/** Confirmed friendlies as match-shaped games (oldest first), tagged so a card or list can say "Friendly". */
export function friendlyGames(friendlies) {
  return (friendlies || [])
    .filter((f) => f.status === 'confirmed')
    .slice()
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .map((f, i) => ({ id: f.id, no: i + 1, slot: 1, cycle: 1, home: f.home, away: f.away, hg: f.hg, ag: f.ag, stats: f.stats, imagePath: f.imagePath, seasonId: 'friendly', seasonName: 'Friendly', seasonIdx: 0 }))
}

/** Only the players who have played a confirmed friendly appear in the friendly table. */
export function friendlyPlayers(games, allPlayers) {
  const ids = new Set(games.flatMap((g) => [g.home, g.away]))
  return (allPlayers || []).filter((p) => ids.has(p.id))
}
