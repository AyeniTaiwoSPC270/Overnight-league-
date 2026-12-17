import { describe, expect, it } from 'vitest'
import { allGames, careerOf, formOf, goalTrends, headToHead, playerGames, recordVsAll } from './matchStats.js'
import { computeOdds, oddsFromResults, pastMatches } from './odds.js'

const P = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id }))
const m = (no, home, away, hg, ag) => ({ id: `m${no}`, no, home, away, hg, ag, status: 'final' })
const season = (id, status, matches) => ({ season: { id, name: `Season ${id}`, status }, players: P, matches })
const hist = [
  season('s1', 'finished', [m(1, 'A', 'B', 3, 1), m(2, 'B', 'A', 2, 2), m(3, 'C', 'D', 0, 0)]),
  season('s2', 'finished', [m(1, 'B', 'A', 0, 4), m(2, 'A', 'C', 5, 0)]),
]
const games = allGames(hist)

describe('head to head across seasons', () => {
  it('counts meetings from both seasons, from the first player\'s side, newest first', () => {
    const h = headToHead(games, 'A', 'B')
    expect([h.mp, h.w, h.d, h.l, h.gf, h.ga]).toEqual([3, 2, 1, 0, 9, 3])
    expect(h.meetings[0]).toMatchObject({ seasonId: 's2', gf: 4, ga: 0 })
    expect(h.biggestWin).toMatchObject({ gf: 4, ga: 0 })
    expect(h.biggestLoss).toBeNull()
  })
  it('flips with the point of view', () => {
    const h = headToHead(games, 'B', 'A')
    expect([h.w, h.d, h.l]).toEqual([0, 1, 2])
  })
  it('keeps only five in last5', () => {
    const many = allGames([season('s', 'finished', Array.from({ length: 7 }, (_, i) => m(i + 1, 'A', 'B', 1, 0)))])
    expect(headToHead(many, 'A', 'B').last5).toHaveLength(5)
  })
  it('no meetings gives zeros, not a crash', () => {
    expect(headToHead(games, 'A', 'D')).toMatchObject({ mp: 0, avgTotal: 0 })
  })
})

describe('form and trends', () => {
  it('form crosses the season boundary, oldest first', () => {
    expect(formOf(games, 'A', 5).map((g) => g.res)).toEqual(['W', 'D', 'W', 'W'])
    expect(formOf(games, 'A', 2).map((g) => g.seasonId)).toEqual(['s2', 's2'])
  })
  it('works out goals and clean sheets', () => {
    const t = goalTrends(playerGames(games, 'A'))
    expect(t.mp).toBe(4)
    expect(t.avgFor).toBe((3 + 2 + 4 + 5) / 4)
    expect(t.cleanSheetPct).toBe(0.5)
    expect(t.home.mp).toBe(2)
    expect(t.biggestWin).toMatchObject({ gf: 5, ga: 0 })
  })
  it('handles a player with no games', () => {
    expect(goalTrends([])).toMatchObject({ mp: 0, avgFor: 0, biggestWin: null })
  })
})

describe('career', () => {
  it('sums seasons and counts a title only for a finished season', () => {
    const c = careerOf(hist, 'A')
    expect(c.seasons).toHaveLength(2)
    expect(c.titles).toBe(2)
    expect(c.mp).toBe(4)
    expect(careerOf([season('s1', 'live', hist[0].matches)], 'A').titles).toBe(0)
  })
  it('records vs every opponent', () => {
    expect(recordVsAll(games, 'A')[0]).toMatchObject({ opp: 'B', mp: 3 })
  })
})

describe('odds use earlier seasons', () => {
  it('pastMatches weights the last season 0.5 and the one before 0.25, and skips the season itself', () => {
    const three = [season('s1', 'finished', [m(1, 'A', 'B', 1, 0)]), season('s2', 'finished', [m(1, 'A', 'B', 1, 0)]), season('s3', 'live', [m(1, 'A', 'B', 9, 9)])]
    expect(pastMatches(three, 's3').map((x) => x.w)).toEqual([0.25, 0.5])
    expect(pastMatches(three, 's1')).toEqual([])
  })
  it('a new season no longer starts level: a past thrashing shortens the stronger side', () => {
    const past = pastMatches([...hist, season('s3', 'live', [])], 's3')
    const fresh = oddsFromResults(P, [], 'A', 'B')
    const informed = oddsFromResults(P, [], 'A', 'B', past)
    expect(fresh.home).toBe(fresh.away)
    expect(informed.home).toBeLessThan(informed.away)
  })
  it('with no past it is exactly the old answer', () => {
    const finals = [m(1, 'A', 'B', 6, 1)]
    expect(oddsFromResults(P, finals, 'C', 'D', [])).toEqual(oddsFromResults(P, finals, 'C', 'D'))
    expect(computeOdds(P, [m(1, 'A', 'B', 2, 1)], []).get('m1')).toEqual(computeOdds(P, [m(1, 'A', 'B', 2, 1)]).get('m1'))
  })
  it('older games count for less than newer ones', () => {
    const old = [{ ...m(1, 'A', 'B', 8, 0), w: 0.25 }], recent = [{ ...m(1, 'A', 'B', 8, 0), w: 0.5 }]
    expect(oddsFromResults(P, [], 'A', 'B', recent).home).toBeLessThan(oddsFromResults(P, [], 'A', 'B', old).home)
  })
})
