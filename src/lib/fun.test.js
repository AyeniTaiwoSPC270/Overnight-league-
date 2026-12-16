import { describe, expect, it } from 'vitest'
import { computeRecap, computeRivalry, computeBadges, trashTalk, leagueSlides } from './fun.js'
import { buildLogs, computeTable } from './stats.js'

const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
const M = [
  { id: '1', no: 1, slot: 1, cycle: 1, home: 'a', away: 'b', hg: 5, ag: 0 },
  { id: '2', no: 2, slot: 1, cycle: 1, home: 'b', away: 'a', hg: 1, ag: 1 },
  { id: '3', no: 3, slot: 2, cycle: 1, home: 'c', away: 'a', hg: 2, ag: 3 },
]

describe('rivalry', () => {
  it('records both meetings and the last one', () => {
    const r = computeRivalry(P, M, 'a', 'b')
    expect(r.mp).toBe(2); expect(r.w).toBe(1); expect(r.d).toBe(1); expect(r.gd).toBe(5)
    expect(r.last.no).toBe(2); expect(r.biggest.no).toBe(1)
  })
  it('returns null when they have not met', () => expect(computeRivalry(P, M, 'b', 'c')).toBeNull())
})

describe('badges and lines', () => {
  const table = computeTable(P, M)
  const row = table.find((r) => r.id === 'a')
  it('awards first win, hat-trick and thrashing', () => {
    const keys = computeBadges(row, buildLogs(P, M).get('a')).map((b) => b.key)
    expect(keys).toEqual(expect.arrayContaining(['first-win', 'hat-trick', 'thrashing', 'clean-sheet']))
  })
  it('has a line for the leader and for a player with no games', () => {
    expect(trashTalk(row, 3)).toMatch(/Top of the table/)
    expect(trashTalk({ mp: 0 }, 3)).toMatch(/Yet to play/)
  })
})

describe('recap', () => {
  const recap = computeRecap(P, M, [{ playerId: 'a', matchId: '1', hg: 5, ag: 0, points: 3 }])
  const a = recap.find((r) => r.id === 'a')
  it('finds best win, nemesis and predictions', () => {
    expect(a.champion).toBe(true)
    expect(a.bestWin).toMatchObject({ opp: 'B', gf: 5, ga: 0 })
    expect(a.worstLoss).toBeNull()
    expect(a.predictions).toMatchObject({ played: 1, points: 3, exact: 1 })
  })
  it('gives the loser a nemesis', () => {
    const b = recap.find((r) => r.id === 'b')
    expect(b.nemesis).toMatchObject({ name: 'A' })
  })
})

describe('league recap slides', () => {
  const slides = leagueSlides(P, M, 'Season X')
  it('opens with the league and closes with a wrap', () => {
    expect(slides[0].key).toBe('intro'); expect(slides[slides.length - 1].key).toBe('outro')
  })
  it('counts goals, finds the craziest match and crowns the champion', () => {
    expect(slides.find((s) => s.key === 'goals').big).toBe('12') // 5+0 + 1+1 + 2+3
    expect(slides.find((s) => s.key === 'crazy').big).toBe('5–0')
    expect(slides.find((s) => s.key === 'champion').big).toBe('A')
  })
  it('gives the table slide a real card for sharing and every slide a unique key', () => {
    const t = slides.find((s) => s.key === 'table')
    expect(t.card.kind).toBe('table'); expect(t.extra.rows).toHaveLength(3)
    expect(new Set(slides.map((s) => s.key)).size).toBe(slides.length)
  })
})
