import { describe, it, expect } from 'vitest'
import { computeTable, computeRatings, computeH2H, computeAwards, halves, buildLogs, predictionPoints } from './stats.js'

const P = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }))
let n = 0
// m(home, away, hg, ag, slot, cycle)
const m = (home, away, hg, ag, slot = 1, cycle = 1) => ({ id: `m${++n}`, no: n, slot, cycle, home, away, hg, ag })
const row = (t, id) => t.find((r) => r.id === id)

describe('league table', () => {
  const ms = [m('a', 'b', 3, 1), m('c', 'd', 0, 0), m('b', 'c', 2, 0), m('a', 'd', 1, 1)]
  const t = computeTable(P, ms)
  it('counts P W D L GF GA GD PTS', () => {
    expect(row(t, 'a')).toMatchObject({ mp: 2, w: 1, d: 1, l: 0, gf: 4, ga: 2, gd: 2, pts: 4 })
    expect(row(t, 'b')).toMatchObject({ mp: 2, w: 1, l: 1, gf: 3, ga: 3, gd: 0, pts: 3 })
    expect(row(t, 'c')).toMatchObject({ mp: 2, d: 1, l: 1, pts: 1, gd: -2 })
  })
  it('PPG, win % and composite', () => {
    const a = row(t, 'a')
    expect(a.ppg).toBe(2)
    expect(a.winPct).toBe(0.5)
    expect(a.composite).toBeCloseTo(2 + 0.3 * (2 / 2))
  })
  it('orders by points and numbers positions', () => {
    expect(t.map((r) => r.id)).toEqual(['a', 'b', 'd', 'c'])
    expect(t.map((r) => r.pos)).toEqual([1, 2, 3, 4])
  })
})

describe('tiebreaks', () => {
  it('GD beats GF; GF beats listing order', () => {
    const t = computeTable(P, [m('a', 'b', 1, 0), m('c', 'd', 3, 1)])
    // a: 3pts gd+1; c: 3pts gd+2 -> c first
    expect(t[0].id).toBe('c')
    const t2 = computeTable(P, [m('a', 'b', 2, 1), m('c', 'd', 1, 0)])
    // equal pts and gd; a has more goals
    expect(t2[0].id).toBe('a')
  })
  it('head-to-head is the last tiebreak (points among tied players)', () => {
    // a and b both 6 pts, +0 GD... build: a beats b 1-0 and a 0-1 loses to c; b beats c.
    // Level on pts/gd/gf for a and b, a won the direct game.
    const ms = [m('a', 'b', 1, 0), m('b', 'c', 2, 1), m('c', 'a', 2, 1), m('d', 'a', 0, 0), m('d', 'b', 0, 0)]
    const t = computeTable(P, ms)
    const a = row(t, 'a'), b = row(t, 'b')
    expect([a.pts, a.gd, a.gf]).toEqual([b.pts, b.gd, b.gf])
    expect(a.pos).toBeLessThan(b.pos)
  })
})

describe('form and streaks', () => {
  const ms = [m('a', 'b', 1, 0), m('a', 'c', 2, 0), m('d', 'a', 1, 1), m('a', 'b', 0, 3), m('a', 'c', 1, 0), m('a', 'd', 4, 0), m('b', 'a', 0, 1)]
  const a = row(computeTable(P, ms), 'a')
  it('last five and current streak', () => {
    expect(a.form).toEqual(['D', 'L', 'W', 'W', 'W'])
    expect(a.streak).toEqual({ type: 'W', count: 3 })
  })
  it('best win streak, unbeaten run, losing run', () => {
    expect(a.bestWinStreak).toBe(3)
    expect(a.bestUnbeaten).toBe(3)
    expect(a.longestLosing).toBe(1)
  })
  it('clean sheets', () => {
    expect(a.cleanSheets).toBe(5)
  })
})

describe('home/away verdict', () => {
  it('flags home-strong when home PPG exceeds away PPG by more than 0.3', () => {
    const ms = [m('a', 'b', 2, 0), m('b', 'a', 2, 0)]
    expect(row(computeTable(P, ms), 'a').homeAway).toBe('Home-strong')
    const ms2 = [m('a', 'b', 1, 0), m('b', 'a', 0, 1)]
    expect(row(computeTable(P, ms2), 'a').homeAway).toBe('Balanced')
  })
})

describe('form trend (halves)', () => {
  const g = (pts, gd) => ({ pts, gf: Math.max(gd, 0), ga: Math.max(-gd, 0) })
  it('first half is floor(n/2) games', () => {
    const h = halves([g(0, -1), g(0, -1), g(3, 1), g(3, 1), g(3, 1)])
    expect(h.first.n).toBe(2)
    expect(h.second.n).toBe(3)
    expect(h.ppgChange).toBe(3)
    expect(h.trend).toBe('Up')
  })
  it('Down and Flat', () => {
    expect(halves([g(3, 2), g(3, 2), g(0, -2), g(0, -2)]).trend).toBe('Down')
    expect(halves([g(3, 1), g(3, 1)]).trend).toBe('Flat')
    expect(halves([g(3, 1)]).trend).toBe('Flat')
  })
})

describe('ratings', () => {
  it('base rating for a 3-1 win: 6+2+0.9-0.2 = 8.7', () => {
    const ms = [m('a', 'b', 3, 1)]
    const r = computeRatings(P, ms)
    expect(r.get('a')[0].base).toBeCloseTo(8.7)
    // 1-0 clean sheet win: 6+2+0.3-0+0.5 = 8.8
    expect(computeRatings(P, [m('a', 'b', 1, 0)]).get('a')[0].base).toBeCloseTo(8.8)
  })
  it('base rating is clamped to 1..10', () => {
    expect(computeRatings(P, [m('a', 'b', 9, 0)]).get('a')[0].base).toBe(10)
    expect(computeRatings(P, [m('a', 'b', 0, 30)]).get('a')[0].base).toBe(1)
  })
  it('beating a stronger opponent rates higher than beating a weaker one', () => {
    // b is strong (beats c and d), c is weak. a beats each 1-0 later.
    const ms = [m('b', 'c', 3, 0), m('b', 'd', 3, 0), m('a', 'b', 1, 0), m('a', 'c', 1, 0)]
    const r = computeRatings(P, ms).get('a')
    const vsB = r.find((g) => g.opp === 'b'), vsC = r.find((g) => g.opp === 'c')
    expect(vsB.base).toBeCloseTo(vsC.base)
    expect(vsB.adj).toBeGreaterThan(vsC.adj)
  })
  it('multiplier is capped at 1.3 / 0.7', () => {
    const ms = [m('a', 'b', 1, 0)]
    const r = computeRatings(P, ms).get('a')[0]
    expect(r.adj / r.base).toBeLessThanOrEqual(1.3 + 1e-9)
    expect(r.adj / r.base).toBeGreaterThanOrEqual(0.7 - 1e-9)
  })
})

describe('head-to-head', () => {
  it('aggregates both fixtures from each side', () => {
    const g = computeH2H(P, [m('a', 'b', 3, 0), m('b', 'a', 1, 1)])
    expect(g.a.b).toMatchObject({ mp: 2, w: 1, d: 1, l: 0, gf: 4, ga: 1, gd: 3 })
    expect(g.b.a).toMatchObject({ w: 0, d: 1, l: 1, gd: -3 })
  })
})

describe('awards', () => {
  // Five games for a so Golden Glove qualifies.
  const ms = [
    m('a', 'b', 4, 0, 1, 1), m('c', 'a', 0, 2, 2, 1), m('a', 'd', 1, 0, 3, 1), m('b', 'a', 0, 3, 4, 1), m('a', 'c', 2, 0, 5, 2),
    m('b', 'c', 1, 1, 5, 2), m('d', 'b', 0, 2, 6, 2),
  ]
  const aw = computeAwards(P, ms)
  it('Golden Boot, Clean Sheet King, Wooden Spoon', () => {
    expect(aw.goldenBoot).toMatchObject({ id: 'a', value: 12 })
    expect(aw.cleanSheetKing).toMatchObject({ id: 'a', value: 5 })
    expect(aw.woodenSpoon.id).toBe('d')
  })
  it('Golden Glove needs 5 matches', () => {
    expect(aw.goldenGlove).toMatchObject({ id: 'a', value: 0 })
    expect(computeAwards(P, ms.slice(0, 4)).goldenGlove).toBeNull()
  })
  it('Biggest Blowout is the largest margin, first match wins ties', () => {
    expect(aw.biggestBlowout).toMatchObject({ id: 'a', margin: 4, matchNo: ms[0].no })
  })
  it('Biggest Bully is the ordered pair with the largest aggregate GD', () => {
    expect(aw.biggestBully).toMatchObject({ id: 'a', victim: 'B', gd: 7 })
  })
  it('Player of the Round has one entry per slot played', () => {
    expect(aw.playerOfRound.map((r) => r.slot)).toEqual([1, 2, 3, 4, 5, 6])
    expect(aw.playerOfRound[0].id).toBe('a')
  })
  it('Player of the Cycle uses only that cycle', () => {
    expect(aw.playerOfCycle.map((c) => c.cycle)).toEqual([1, 2])
    expect(aw.playerOfCycle[1].id).toBe('a')
  })
  it('Giant Killer counts wins against the current top 4', () => {
    // With four players everyone is in the top 4, so wins against anyone count.
    expect(aw.giantKiller).toMatchObject({ id: 'a' })
  })
  it('Most Improved / Bottle Job only when the change is real', () => {
    const rise = [m('a', 'b', 0, 1), m('a', 'c', 0, 1), m('a', 'b', 2, 0), m('a', 'c', 2, 0)]
    expect(computeAwards(P, rise).mostImproved).toMatchObject({ id: 'a', value: 3 })
    // b and c both fell by 3 PPG; B is listed first
    expect(computeAwards(P, rise).bottleJob).toMatchObject({ id: 'b', value: 3 })
  })
  it('returns nulls before any match is played', () => {
    const e = computeAwards(P, [])
    expect(e.goldenBoot).toBeNull()
    expect(e.woodenSpoon).toBeNull()
    expect(e.biggestBully).toBeNull()
  })
})

describe('misc', () => {
  it('buildLogs orders by match number', () => {
    const logs = buildLogs(P, [m('b', 'a', 1, 0), m('a', 'b', 2, 0)])
    expect(logs.get('a').map((g) => g.no)).toEqual([n - 1, n])
  })
  it('prediction points', () => {
    expect(predictionPoints({ hg: 2, ag: 1 }, { hg: 2, ag: 1 })).toBe(3)
    expect(predictionPoints({ hg: 3, ag: 0 }, { hg: 2, ag: 1 })).toBe(1)
    expect(predictionPoints({ hg: 1, ag: 1 }, { hg: 0, ag: 0 })).toBe(1)
    expect(predictionPoints({ hg: 0, ag: 1 }, { hg: 2, ag: 1 })).toBe(0)
  })
})
