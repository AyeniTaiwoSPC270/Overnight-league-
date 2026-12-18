import { describe, expect, it } from 'vitest'
import { currentSlot, reminderMessages, waLink } from './reminders.js'

const nameOf = (id) => id.toUpperCase()
const m = (no, slot, home, away, hg = null, ag = null) => ({ id: `m${no}`, no, slot, home, away, hg, ag, status: hg == null ? 'scheduled' : 'final' })
const data = {
  players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() })),
  matches: [m(1, 1, 'a', 'b', 2, 0), m(2, 1, 'c', 'd', 1, 1), m(3, 2, 'a', 'c'), m(4, 2, 'b', 'd')],
  slots: [{ slot: 1, startedAt: 'x' }, { slot: 2, startedAt: null, deadline: '2026-12-20T20:00:00Z' }],
  submissions: [{ matchId: 'm4' }],
}
const table = [{ name: 'A', pts: 3, gd: 2 }, { name: 'C', pts: 1, gd: 0 }, { name: 'D', pts: 1, gd: 0 }]

describe('reminders', () => {
  it('finds the slot in play', () => expect(currentSlot(data.matches)).toBe(2))
  it('builds slot, owed and results messages', () => {
    const r = reminderMessages({ data, table, nameOf, url: 'https://x.app', now: Date.parse('2026-12-19T00:00:00Z') })
    expect(r.map((x) => x.id)).toEqual(['slot', 'owed', 'results'])
    expect(r[0].text).toContain('#3 A v C')
    expect(r[0].text).toContain('predictions')
    // m4 has a pending score, so only m3 is owed.
    expect(r[1].text).toContain('A v C')
    expect(r[1].text).not.toContain('B v D')
    expect(r[2].text).toContain('A 2-0 B')
    expect(r[2].text).toContain('1. A · 3 pts (+2)')
    expect(r[2].title).toBe('Slot 1 digest'); expect(r[2].card).toBe('/share?card=digest&slot=1')
  })
  it('warns about forfeits after the deadline', () => {
    const r = reminderMessages({ data, table, nameOf, url: 'u', now: Date.parse('2026-12-21T00:00:00Z') })
    expect(r.find((x) => x.id === 'owed').text).toContain('3-0 forfeit')
  })
  it('encodes the WhatsApp link', () => expect(waLink('a b&c')).toBe('https://wa.me/?text=a%20b%26c'))
})
