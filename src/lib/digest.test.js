import { describe, expect, it } from 'vitest'
import { buildDigest, digestText } from './digest.js'

const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }))
const m = (no, slot, home, away, hg, ag, status = 'final') => ({ no, slot, home, away, hg, ag, status, id: `m${no}` })
const matches = [m(1, 1, 'a', 'b', 2, 0), m(2, 1, 'c', 'd', 1, 1), m(3, 2, 'a', 'c', 0, 3), m(4, 2, 'b', 'd', 2, 1), m(5, 3, 'a', 'd', null, null, 'scheduled'), m(6, 3, 'b', 'c', null, null, 'scheduled')]
const slots = [{ slot: 3, deadline: '2026-12-20T17:00:00Z' }]

describe('slot digest', () => {
  it('is null for a slot that is unfinished or empty', () => {
    expect(buildDigest({ players, matches, slot: 3 })).toBe(null)
    expect(buildDigest({ players, matches, slot: 9 })).toBe(null)
  })
  it('reports results, table movement and what is next', () => {
    const d = buildDigest({ players, matches, slots, slot: 2, seasonName: 'Season 3' })
    expect(d.results).toEqual([{ no: 3, home: 'A', away: 'C', hg: 0, ag: 3, forfeit: false }, { no: 4, home: 'B', away: 'D', hg: 2, ag: 1, forfeit: false }])
    expect(d.table[0]).toMatchObject({ name: 'C', pts: 4 })
    expect(d.table.find((r) => r.name === 'C').move).toBe(1) // C went from 2nd to 1st
    expect(d.next.slot).toBe(3); expect(d.next.games).toEqual([{ home: 'A', away: 'D' }, { home: 'B', away: 'C' }]); expect(d.next.deadline).toBe(slots[0].deadline)
  })
  it('has no movement after the very first slot, and no next slot at season end', () => {
    expect(buildDigest({ players, matches, slot: 1 }).table.every((r) => r.move === 0)).toBe(true)
    const done = matches.map((x) => (x.slot === 3 ? { ...x, status: 'final', hg: 1, ag: 0 } : x))
    expect(buildDigest({ players, matches: done, slot: 3 }).next).toBe(null)
  })
  it('writes the WhatsApp text', () => {
    const t = digestText(buildDigest({ players, matches, slots, slot: 2 }), 'https://x.test')
    expect(t).toContain('*Overnight League · Slot 2 digest*')
    expect(t).toContain('A 0-3 C')
    expect(t).toMatch(/1\. C · 4 pts \(\+3\) ▲1/)
    expect(t).toContain('4. D · 1 pt (-1) ▼1')
    expect(t).toContain('*Next: Slot 3*'); expect(t).toContain('Deadline:'); expect(t.endsWith('https://x.test')).toBe(true)
  })
})
