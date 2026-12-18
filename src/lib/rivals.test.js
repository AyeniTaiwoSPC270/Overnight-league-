import { describe, expect, it } from 'vitest'
import { computeRivalries, heat, topRival, verdict } from './rivals.js'

const g = (home, away, hg, ag, extra = {}) => ({ home, away, hg, ag, ...extra })
// A and B: 4 games, 2 wins each (hot). A and C: 3 games, A wins all (one-sided). A and D: 2 games (too few).
const games = [
  g('a', 'b', 2, 1), g('b', 'a', 3, 0), g('a', 'b', 1, 1), g('b', 'a', 0, 4), g('a', 'b', 0, 2),
  g('a', 'c', 2, 0), g('c', 'a', 0, 1), g('a', 'c', 3, 0), g('a', 'd', 1, 0), g('d', 'a', 0, 0),
]

describe('rivalries', () => {
  const r = computeRivalries(games)
  it('keeps pairs with 3+ games and ranks level, busy pairs first', () => {
    expect(r.map((p) => `${p.a}${p.b}`)).toEqual(['ab', 'ac'])
    expect(heat(r[0])).toBe(5) // 5 games, wins 2-2: no gap
    expect(heat(r[1])).toBe(0) // 3 games, 3 wins to nil
  })
  it('counts wins, draws and goals from a fixed side regardless of who was at home', () => {
    expect(r[0]).toMatchObject({ games: 5, winsA: 2, winsB: 2, draws: 1, goalsA: 7, goalsB: 7, goals: 14, biggest: 4 })
    expect(r[1]).toMatchObject({ games: 3, winsA: 3, winsB: 0, goalsA: 6, goalsB: 0 })
  })
  it('ignores forfeits and unplayed games', () => {
    expect(computeRivalries([...games, g('a', 'c', 0, 3, { forfeit: 'home' }), g('a', 'd', null, null)]).find((p) => p.b === 'c').games).toBe(3)
  })
  it('gives each player their hottest rival from their own side', () => {
    expect(topRival(r, 'a').opp).toBe('b')
    expect(topRival(r, 'b')).toMatchObject({ opp: 'a', w: 2, l: 2, d: 1, gf: 7, ga: 7 })
    expect(topRival(r, 'c')).toMatchObject({ opp: 'a', w: 0, l: 3 })
    expect(topRival(r, 'zz')).toBe(null)
  })
  it('words the verdict', () => {
    const nameOf = (id) => id.toUpperCase()
    expect(verdict(r[0], nameOf)).toBe('Dead level after 5 games')
    expect(verdict(r[1], nameOf)).toBe('A leads 3-0')
    expect(verdict({ a: 'a', b: 'b', games: 4, winsA: 1, winsB: 2, draws: 1 }, nameOf)).toBe('B leads 2-1 with 1 draw')
  })
})
