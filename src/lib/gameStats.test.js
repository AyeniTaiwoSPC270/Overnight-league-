import { describe, expect, it } from 'vitest'
import { mergeReadings, readingToStats, readingWeight } from './highlights.js'
import { quickestGoals, statAwards, storyBoard, withStats } from './gameStats.js'

const reading = (l, r, scorers, stats) => ({ left: { goals: l }, right: { goals: r }, scorers, stats, confidence: 'high' })
const g = (home, away, hg, ag, goals, extra = {}) => ({ home, away, hg, ag, stats: { goals, home: extra.home || {}, away: extra.away || {} } })

describe('readingToStats', () => {
  it('maps left/right to home/away and keeps a timeline that adds up', () => {
    const r = readingToStats(reading(2, 1, [{ side: 'left', minute: 10 }, { side: 'right', minute: 40 }, { side: 'left', minute: 70 }]))
    expect(r.hg).toBe(2); expect(r.stats.goals.map((x) => x.side)).toEqual(['home', 'away', 'home']); expect(r.warnings).toEqual([])
  })
  it('swaps sides when the left team is the away player', () => {
    const r = readingToStats(reading(3, 0, [{ side: 'left', minute: 5 }]), { swap: true })
    expect(r.hg).toBe(0); expect(r.ag).toBe(3)
  })
  it('drops a timeline that does not match the score, with a warning', () => {
    const r = readingToStats(reading(2, 0, [{ side: 'left', minute: 10 }]))
    expect(r.stats).toBeNull(); expect(r.warnings.length).toBe(1)
  })
  it('rejects junk numbers rather than storing them', () => {
    const r = readingToStats(reading(1, 0, [{ side: 'left', minute: 20 }], { left: { shots: -4, tackles: 'x', possession: 55 }, right: { possession: 45 } }))
    expect(r.stats.home).toEqual({ possession: 55 })
  })
})

describe('stat awards', () => {
  const games = [
    g('a', 'b', 1, 2, [{ side: 'home', minute: 3 }, { side: 'away', minute: 50 }, { side: 'away', minute: 88 }]), // a bottled, b came back
    g('b', 'c', 1, 0, [{ side: 'home', minute: 40 }]),
    g('a', 'c', 1, 1, [{ side: 'away', minute: 10 }, { side: 'home', minute: 60 }]),
  ]
  it('finds bottles, comebacks and the quickest goal', () => {
    const s = Object.fromEntries(storyBoard(games).map((r) => [r.id, r]))
    expect(s.a.bottled).toBe(1); expect(s.b.wonFromBehind).toBe(1); expect(s.b.lateFor).toBe(1)
    expect(quickestGoals(games, 1)[0]).toMatchObject({ minute: 3, scorer: 'a' })
    const awards = Object.fromEntries(statAwards(games).map((x) => [x.title, x.id]))
    expect(awards['Quickest goal']).toBe('a'); expect(awards.Bottler).toBe('a'); expect(awards['Comeback king']).toBe('b')
  })
  it('skips games whose stats contradict the score', () => {
    expect(withStats([g('a', 'b', 0, 0, [{ side: 'home', minute: 3 }])])).toEqual([])
  })
})

describe('mergeReadings', () => {
  const score = { left: { goals: 2 }, right: { goals: 1 }, scorers: [], stats: { left: {}, right: {} }, confidence: 'high' }
  const stats = { left: { goals: null }, right: { goals: null }, scorers: [{ side: 'left', minute: 9 }, { side: 'right', minute: 30 }, { side: 'left', minute: 80 }], stats: { left: { shots: 12, tackles: null }, right: { shots: 7 } }, confidence: 'medium' }
  const more = { left: { goals: 2 }, right: { goals: 1 }, scorers: [{ side: 'left', minute: 9 }], stats: { left: { shots: 99, tackles: 5 }, right: {} }, confidence: 'high' }
  it('takes the score from one picture and the goals and stats from the others', () => {
    const m = mergeReadings([score, stats, more])
    expect(m.left.goals).toBe(2); expect(m.scorers.length).toBe(3)
    expect(m.stats.left).toEqual({ shots: 12, tackles: 5 }) // first picture that shows a stat wins
    expect(m.confidence).toBe('medium')
    expect(readingToStats(m).warnings).toEqual([])
  })
  it('ignores a picture that could not be read', () => {
    expect(mergeReadings([{ error: 'x' }, score]).right.goals).toBe(1)
    expect(readingWeight(stats)).toBeGreaterThan(readingWeight(score))
  })
})
