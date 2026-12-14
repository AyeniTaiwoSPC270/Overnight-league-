// Fixture generator (circle method) for any even number of players.
// For n = 8 it returns the exact Season 2 schedule (see fixtures.test.js).
//
// Returns [{ matchNo, slot, round, cycle, home, away }] where home/away are player numbers 1..n.
// n/2 matches per slot. Cycle 2 repeats cycle 1 with home and away swapped.

// The exact Season 2 order. The home/away split and the order inside a slot were hand-picked,
// so we keep them verbatim rather than regenerating them.
export const SEASON_2_CYCLE_1 = [
  [[1, 2], [4, 3], [5, 6], [8, 7]],
  [[4, 1], [6, 2], [3, 8], [7, 5]],
  [[1, 6], [8, 4], [2, 7], [5, 3]],
  [[8, 1], [7, 6], [4, 5], [3, 2]],
  [[1, 7], [5, 8], [6, 3], [2, 4]],
  [[5, 1], [3, 7], [8, 2], [4, 6]],
  [[1, 3], [2, 5], [7, 4], [6, 8]],
]

// Generic circle method for a new season (any even n). Player 1 is fixed, the others rotate.
// Home/away alternates by round and board so nobody gets a long run of home games.
export function circleRounds(n) {
  if (n < 2 || n % 2) throw new Error('Need an even number of players')
  const rot = Array.from({ length: n - 1 }, (_, i) => i + 2)
  const rounds = []
  for (let r = 0; r < n - 1; r++) {
    const order = [1, ...rot]
    const round = []
    for (let i = 0; i < n / 2; i++) {
      const a = order[i]
      const b = order[n - 1 - i]
      round.push((r + i) % 2 === 0 ? [a, b] : [b, a])
    }
    rounds.push(round)
    rot.unshift(rot.pop())
  }
  return rounds
}

function withCycles(cycle1Rounds) {
  const perCycle = cycle1Rounds.length
  const out = []
  let matchNo = 1
  for (const cycle of [1, 2]) {
    cycle1Rounds.forEach((round, ri) => {
      for (const [h, a] of round) {
        const [home, away] = cycle === 1 ? [h, a] : [a, h]
        out.push({ matchNo: matchNo++, slot: (cycle - 1) * perCycle + ri + 1, round: ri + 1, cycle, home, away })
      }
    })
  }
  return out
}

/** The fixed Season 2 schedule (8 players, 56 matches, 14 slots). */
export function season2Fixtures() {
  return withCycles(SEASON_2_CYCLE_1)
}

/** Schedule for any season. n = number of players (even). */
export function generateFixtures(n = 8) {
  return n === 8 ? season2Fixtures() : withCycles(circleRounds(n))
}
