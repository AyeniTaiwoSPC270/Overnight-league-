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
    // b is strong (beats c and d in earlier slots), c is weak. a beats each 1-0 later.
    const ms = [m('b', 'c', 3, 0, 1), m('b', 'd', 3, 0, 2), m('a', 'b', 1, 0, 3), m('a', 'c', 1, 0, 3)]
    const r = computeRatings(P, ms).get('a')
    const vsB = r.find((g) => g.opp === 'b'), vsC = r.find((g) => g.opp === 'c')
    expect(vsB.base).toBeCloseTo(vsC.base)
    expect(vsB.adj).toBeGreaterThan(vsC.adj)
  })
  it('judges the opponent by the table going into the slot, so a rating never changes later', () => {
    const early = [m('a', 'b', 2, 1, 1), m('c', 'd', 0, 0, 1)]
    const later = [...early, m('b', 'c', 5, 0, 2), m('b', 'd', 5, 0, 3)]
    const r1 = computeRatings(P, early).get('a')[0], r2 = computeRatings(P, later).get('a')[0]
    expect(r2.adj).toBeCloseTo(r1.adj)
    // Nobody has played before slot 1, so nothing is adjusted there.
    expect(r1.adj).toBeCloseTo(r1.base)
  })
  it('a loss can never beat a win to Player of the Round in slot 1', () => {
    const aw = computeAwards(P, [m('a', 'b', 9, 7, 1), m('c', 'd', 3, 2, 1)])
    expect(['a', 'c']).toContain(aw.playerOfRound[0].id)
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

import { computeTitleRace, predictionLeaderboard, computeAllTime, computeHallOfFame, seasonChampion } from './stats.js'

describe('title race', () => {
  const fin = (home, away, hg, ag) => ({ ...m(home, away, hg, ag), status: 'final' })
  const todo = (home, away) => ({ id: `t${++n}`, home, away, status: 'scheduled' })
  it('maxPts adds 3 per remaining match; a player who cannot reach the leader is out', () => {
    // a has 6 pts; d has 0 pts and only one match left (max 3 < 6) -> out. b has 3 pts + 2 left (max 9) -> in.
    const ms = [fin('a', 'd', 3, 0), fin('a', 'c', 1, 0), fin('b', 'd', 1, 0), todo('b', 'c'), todo('b', 'a'), todo('d', 'c')]
    const t = computeTable(P, ms.filter((x) => x.status === 'final'))
    const race = computeTitleRace(t, ms)
    const r = (id) => race.find((x) => x.id === id)
    expect(r('a')).toMatchObject({ pts: 6, remaining: 1, maxPts: 9 })
    expect(r('d')).toMatchObject({ remaining: 1, maxPts: 3, status: 'Out', canWin: false })
    expect(r('b').status).toBe('In the race')
    expect(r('a').pointsToClinch).toBe(r('b').maxPts + 1 - 6)
  })
  it('level on points with the leader is still alive (tiebreaks decide)', () => {
    const ms = [fin('a', 'b', 1, 0), todo('c', 'd'), todo('b', 'a')]
    const race = computeTitleRace(computeTable(P, ms.filter((x) => x.status === 'final')), ms)
    expect(race.find((x) => x.id === 'c').maxPts).toBe(3) // 0 + 3, leader has 3
    expect(race.find((x) => x.id === 'c').canWin).toBe(true)
  })
  it('clinched: leader has more than anyone can reach; season over: champion and out', () => {
    const ms = [fin('a', 'b', 5, 0), fin('a', 'c', 5, 0), fin('a', 'd', 5, 0), todo('b', 'c')]
    const race = computeTitleRace(computeTable(P, ms.filter((x) => x.status === 'final')), ms)
    expect(race[0].status).toBe('Champion (clinched)')
    const all = ms.map((x) => ({ ...x, status: 'final' }))
    const end = computeTitleRace(computeTable(P, all.map((x) => ({ ...x, hg: x.hg ?? 0, ag: x.ag ?? 0 }))), all)
    expect(end[0].status).toBe('Champion')
    expect(end[1].status).toBe('Out')
  })
})

describe('prediction leaderboard', () => {
  it('sums points, counts exact and correct, ignores unscored picks', () => {
    const preds = [
      { playerId: 'a', points: 3 }, { playerId: 'a', points: 1 }, { playerId: 'a', points: null },
      { playerId: 'b', points: 1 }, { playerId: 'b', points: 1 }, { playerId: 'b', points: 1 },
    ]
    const lb = predictionLeaderboard(P, preds)
    expect(lb[0]).toMatchObject({ id: 'a', points: 4, exact: 1, correct: 1, played: 2, pos: 1 }) // the null pick is ignored
    expect(lb[1]).toMatchObject({ id: 'b', points: 3, exact: 0, correct: 3, played: 3 })
    // level on points: more exact scores wins, then listing order
    const tie = predictionLeaderboard(P, [{ playerId: 'a', points: 1 }, { playerId: 'a', points: 1 }, { playerId: 'a', points: 1 }, { playerId: 'b', points: 3 }])
    expect(tie[0].id).toBe('b')
  })
})

describe('all-time and hall of fame', () => {
  const s1 = { season: { id: 's1', name: 'S1', status: 'finished' }, players: P, matches: [m('a', 'b', 3, 0), m('c', 'd', 1, 1)] }
  const s2 = { season: { id: 's2', name: 'S2', status: 'finished' }, players: P, matches: [m('b', 'a', 2, 0), m('d', 'c', 1, 0)] }
  const s3 = { season: { id: 's3', name: 'S3', status: 'live' }, players: P, matches: [m('a', 'c', 1, 0)] }
  it('counts titles for finished seasons only and sums the numbers', () => {
    const at = computeAllTime([s1, s2, s3])
    const a = at.rows.find((r) => r.id === 'a'), b = at.rows.find((r) => r.id === 'b')
    expect(a).toMatchObject({ titles: 1, seasons: 3, mp: 3, pts: 6, gf: 4, ga: 2 })
    expect(b).toMatchObject({ titles: 1 })
    expect(at.rows.find((r) => r.id === 'c').titles).toBe(0) // S3 is live: no title yet
    expect(at.h2h.a.b).toMatchObject({ mp: 2, w: 1, l: 1, gd: 1 })
  })
  it('hall of fame lists the champion of every season', () => {
    const hof = computeHallOfFame([s1, s2])
    expect(hof[0].champion.id).toBe('a')
    expect(hof[1].champion.id).toBe('b')
    expect(seasonChampion(P, [])).toBeNull()
  })
})

import { awardChoices } from './awardList.js'
import { rowHeight } from './cards.js'

describe('share card helpers', () => {
  it('awardChoices lists only awards that have a winner, plus slot and cycle winners newest first', () => {
    const ms = [m('a', 'b', 4, 0, 1, 1), m('c', 'a', 0, 2, 2, 1), m('a', 'd', 1, 0, 3, 1), m('b', 'a', 0, 3, 4, 1), m('a', 'c', 2, 0, 5, 2)]
    const list = awardChoices(computeAwards(P, ms))
    expect(list.find((x) => x.title === 'Golden Boot')).toMatchObject({ name: 'A', detail: '12 goals' })
    expect(list.some((x) => x.title === 'Bottle Job')).toBe(false) // nobody dropped: not awarded
    const rounds = list.filter((x) => x.title === 'Player of the Round').map((x) => x.kicker)
    expect(rounds).toEqual(['SLOT 5', 'SLOT 4', 'SLOT 3', 'SLOT 2', 'SLOT 1'])
    expect(awardChoices(computeAwards(P, []))).toEqual([])
  })
  it('rowHeight fills the space but is capped', () => {
    expect(rowHeight(800, 8, 96)).toBe(96)
    expect(rowHeight(400, 8, 96)).toBe(50)
    expect(rowHeight(100, 0, 96)).toBe(96)
  })
})
