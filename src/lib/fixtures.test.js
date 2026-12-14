import { describe, it, expect } from 'vitest'
import { season2Fixtures, generateFixtures, circleRounds } from './fixtures.js'

// Section 9 of the handoff, typed out as written.
const EXPECTED = `
S1: 1v2, 4v3, 5v6, 8v7
S2: 4v1, 6v2, 3v8, 7v5
S3: 1v6, 8v4, 2v7, 5v3
S4: 8v1, 7v6, 4v5, 3v2
S5: 1v7, 5v8, 6v3, 2v4
S6: 5v1, 3v7, 8v2, 4v6
S7: 1v3, 2v5, 7v4, 6v8
S8: 2v1, 3v4, 6v5, 7v8
S9: 1v4, 2v6, 8v3, 5v7
S10: 6v1, 4v8, 7v2, 3v5
S11: 1v8, 6v7, 5v4, 2v3
S12: 7v1, 8v5, 3v6, 4v2
S13: 1v5, 7v3, 2v8, 6v4
S14: 3v1, 5v2, 4v7, 8v6`.trim().split('\n')

describe('Season 2 fixtures', () => {
  const fx = season2Fixtures()
  it('has 56 matches numbered 1..56 in 14 slots of 4', () => {
    expect(fx).toHaveLength(56)
    expect(fx.map((m) => m.matchNo)).toEqual(Array.from({ length: 56 }, (_, i) => i + 1))
    for (let s = 1; s <= 14; s++) expect(fx.filter((m) => m.slot === s)).toHaveLength(4)
  })
  it('matches the handoff list exactly', () => {
    EXPECTED.forEach((line, i) => {
      const got = fx.filter((m) => m.slot === i + 1).map((m) => `${m.home}v${m.away}`).join(', ')
      expect(`S${i + 1}: ${got}`).toBe(line)
    })
  })
  it('every ordered pair appears once; nobody plays twice in a slot', () => {
    expect(new Set(fx.map((m) => `${m.home}-${m.away}`)).size).toBe(56)
    for (let s = 1; s <= 14; s++) {
      const players = fx.filter((m) => m.slot === s).flatMap((m) => [m.home, m.away])
      expect(new Set(players).size).toBe(8)
    }
  })
})

describe('generic generator', () => {
  it('produces a valid double round robin for 6 and 10 players', () => {
    for (const n of [6, 10]) {
      const fx = generateFixtures(n)
      expect(fx).toHaveLength(n * (n - 1))
      expect(new Set(fx.map((m) => `${m.home}-${m.away}`)).size).toBe(n * (n - 1))
      for (const r of circleRounds(n)) expect(new Set(r.flat()).size).toBe(n)
    }
  })
})
