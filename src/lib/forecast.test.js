import { describe, expect, it } from 'vitest'
import { drawRateOf, freshFixtures, likelyScore, rng, simulateTitle, winProbs } from './forecast.js'

describe('winProbs', () => {
  it('adds up to 1 and favours the higher rating', () => {
    const p = winProbs(1700, 1500, 0.1)
    expect(p.a + p.draw + p.b).toBeCloseTo(1, 10)
    expect(p.a).toBeGreaterThan(p.b)
    expect(p.draw).toBeCloseTo(0.1, 10)
  })
  it('is even between equal players', () => {
    const p = winProbs(1500, 1500, 0.1)
    expect(p.a).toBeCloseTo(p.b, 10)
  })
  it('never goes negative for a huge gap', () => {
    const p = winProbs(2200, 1000, 0.1)
    expect(p.b).toBeGreaterThanOrEqual(0); expect(p.a + p.draw + p.b).toBeCloseTo(1, 10)
  })
})

describe('drawRateOf', () => {
  it('counts only real games, not forfeits', () => {
    const g = [{ hg: 1, ag: 1 }, { hg: 2, ag: 0 }, { hg: 3, ag: 0, forfeit: 'home' }, { hg: null, ag: null }]
    expect(drawRateOf(g)).toBe(0.5)
  })
  it('falls back when nothing has been played', () => { expect(drawRateOf([])).toBe(0.1) })
})

describe('likelyScore', () => {
  const t = (avgTotal) => ({ mp: 10, avgTotal })
  it('takes the number of goals from their games and the margin from the win chances', () => {
    const s = likelyScore(t(9), t(9), { a: 0.7, draw: 0.1, b: 0.2 }) // edge 0.5 -> margin 1.7
    expect(s.ga + s.gb).toBeCloseTo(9, 10); expect(s.ga - s.gb).toBeCloseTo(1.7, 10); expect([s.a, s.b]).toEqual([5, 4])
  })
  it('always agrees with the favourite', () => {
    for (const edge of [0.3, 0.5, 0.7, 0.9]) {
      const s = likelyScore(t(9), t(9), { a: (1 + edge) / 2 - 0.05, draw: 0.1, b: (1 - edge) / 2 - 0.05 })
      expect(s.a).toBeGreaterThan(s.b)
    }
    const s = likelyScore(t(9), t(9), { a: 0.2, draw: 0.1, b: 0.7 }); expect(s.b).toBeGreaterThan(s.a)
  })
  it('allows a level score only for an even game', () => {
    const s = likelyScore(t(8), t(8), { a: 0.45, draw: 0.1, b: 0.45 }); expect(s.a).toBe(s.b)
  })
  it('never goes below zero goals', () => {
    const s = likelyScore(t(2), t(2), { a: 0.95, draw: 0.05, b: 0 }); expect(s.gb).toBe(0); expect(s.a).toBeGreaterThan(s.b)
  })
  it('says nothing without games', () => { expect(likelyScore({ mp: 0 }, t(3), { a: 0.5, draw: 0, b: 0.5 })).toBeNull() })
})

describe('simulateTitle', () => {
  const ps = [{ id: 'a', elo: 1700, pts: 0 }, { id: 'b', elo: 1500, pts: 0 }, { id: 'c', elo: 1300, pts: 0 }, { id: 'd', elo: 1500, pts: 0 }]
  const fx = freshFixtures(ps.map((p) => p.id))
  it('gives every title chance a total of 1 and the strongest the most', () => {
    const r = simulateTitle(ps, fx, { runs: 4000, seed: 3 })
    expect(r.reduce((t, x) => t + x.title, 0)).toBeCloseTo(1, 6)
    expect(r[0].id).toBe('a'); expect(r.at(-1).id).toBe('c')
  })
  it('is repeatable with the same seed', () => {
    expect(simulateTitle(ps, fx, { runs: 500, seed: 9 })).toEqual(simulateTitle(ps, fx, { runs: 500, seed: 9 }))
  })
  it('keeps a big lead when little is left to play', () => {
    const lead = [{ id: 'a', elo: 1400, pts: 30 }, { id: 'b', elo: 1700, pts: 12 }]
    const r = simulateTitle(lead, [{ home: 'a', away: 'b' }, { home: 'b', away: 'a' }], { runs: 2000 })
    expect(r[0].id).toBe('a'); expect(r[0].title).toBe(1)
  })
  it('creates home and away pairings', () => { expect(freshFixtures(['a', 'b', 'c'])).toHaveLength(6) })
})

describe('rng', () => {
  it('stays between 0 and 1', () => { const r = rng(5); for (let i = 0; i < 100; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1) } })
})
