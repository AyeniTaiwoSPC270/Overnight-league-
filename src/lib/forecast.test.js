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
  it('blends scoring with what the other side concedes', () => {
    const s = likelyScore({ mp: 10, avgFor: 6, avgAgainst: 4 }, { mp: 10, avgFor: 4, avgAgainst: 6 })
    expect(s.ga).toBe(6); expect(s.gb).toBe(4); expect([s.a, s.b]).toEqual([6, 4])
  })
  it('says nothing without games', () => { expect(likelyScore({ mp: 0 }, { mp: 3 })).toBeNull() })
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
