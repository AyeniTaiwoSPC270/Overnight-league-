import { describe, expect, it } from 'vitest'
import { computeRecords, longestRun } from './records.js'

const P = [{ id: 'A', name: 'Ann' }, { id: 'B', name: 'Bob' }, { id: 'C', name: 'Cy' }]
const m = (no, home, away, hg, ag, extra = {}) => ({ id: `m${no}`, no, slot: no, home, away, hg, ag, ...extra })
const season = (id, matches) => ({ season: { id, name: `Season ${id}`, status: 'finished' }, players: P, matches })
const nameOf = (id) => P.find((p) => p.id === id).name
const rec = (rs, key) => rs.find((r) => r.key === key)

describe('longestRun', () => {
  it('finds the longest unbroken stretch and where it ended', () => {
    const log = [1, 1, 0, 1, 1, 1, 0].map((x, i) => ({ i, x }))
    const r = longestRun(log, (g) => g.x === 1)
    expect(r.length).toBe(3); expect(r.from.i).toBe(3); expect(r.to.i).toBe(5)
  })
  it('is null when nothing qualifies', () => { expect(longestRun([{ x: 0 }], (g) => g.x === 1)).toBeNull() })
})

describe('computeRecords', () => {
  const h = [
    season('1', [m(1, 'A', 'B', 3, 0), m(2, 'B', 'C', 1, 1), m(3, 'C', 'A', 0, 5), m(4, 'A', 'B', 2, 1)]),
    season('2', [m(1, 'B', 'A', 0, 1), m(2, 'A', 'C', 4, 4), m(3, 'C', 'B', 2, 0)]),
  ]
  const rs = computeRecords(h, nameOf)
  it('finds the longest winning run across a season boundary', () => {
    const r = rec(rs, 'winStreak')
    expect(r.value).toBe('4 wins'); expect(r.holders[0].name).toBe('Ann'); expect(r.holders[0].detail).toBe('Season 1 to Season 2')
  })
  it('finds the biggest win and the busiest game', () => {
    expect(rec(rs, 'biggestWin').value).toBe('5 goals'); expect(rec(rs, 'biggestWin').holders[0].name).toBe('Ann')
    expect(rec(rs, 'mostGoals').value).toBe('8 goals')
    expect(rec(rs, 'mostByOne').value).toBe('5 goals')
  })
  it('finds the highest-scoring draw', () => { expect(rec(rs, 'drawGoals').value).toBe('4–4') })
  it('ignores forfeits completely', () => {
    const f = [season('1', [m(1, 'A', 'B', 3, 0, { forfeit: 'away' }), m(2, 'A', 'B', 1, 0)])]
    expect(rec(computeRecords(f, nameOf), 'biggestWin').value).toBe('1 goal')
  })
  it('lists everyone who shares a record', () => {
    const t = [season('1', [m(1, 'A', 'B', 2, 0), m(2, 'C', 'B', 2, 0)])]
    expect(rec(computeRecords(t, nameOf), 'biggestWin').holders).toHaveLength(2)
  })
  it('has no records before a game is played', () => { expect(computeRecords([season('1', [])], nameOf)).toEqual([]) })
})
