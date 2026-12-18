import { describe, expect, it } from 'vitest'
import { canAct, sides, sortChallenges } from './challenges.js'

const now = Date.parse('2026-12-20T12:00:00Z')
const day = 86400000
const c = (id, o) => ({ id, from: 'a', to: null, status: 'open', acceptedBy: null, createdAt: new Date(now - day).toISOString(), ...o })

describe('sorting', () => {
  const list = [
    c('board', {}), c('mine', { to: 'me' }), c('other', { to: 'x' }), c('old', { createdAt: new Date(now - 9 * day).toISOString() }),
    c('acc', { status: 'accepted', acceptedBy: 'b' }), c('done', { status: 'played', acceptedBy: 'b' }), c('no', { status: 'declined', to: 'me' }), c('gone', { status: 'cancelled' }),
  ]
  const s = sortChallenges(list, 'me', now)
  it('files each challenge under the right heading', () => {
    expect(s.board.map((x) => x.id)).toEqual(['board']); expect(s.forMe.map((x) => x.id)).toEqual(['mine'])
    expect(s.waiting.map((x) => x.id)).toEqual(['other']); expect(s.accepted.map((x) => x.id)).toEqual(['acc']); expect(s.played.map((x) => x.id)).toEqual(['done'])
  })
  it('drops week-old open challenges, declined and cancelled ones', () => {
    const ids = Object.values(s).flat().map((x) => x.id)
    for (const gone of ['old', 'no', 'gone']) expect(ids).not.toContain(gone)
  })
  it('shows nothing as "for me" when nobody is chosen, and keeps only the latest 8 played', () => {
    expect(sortChallenges(list, '', now).forMe).toEqual([])
    expect(sortChallenges(Array.from({ length: 12 }, (_, i) => c(`p${i}`, { status: 'played' })), 'me', now).played).toHaveLength(8)
  })
})

describe('who can do what', () => {
  it('lets anyone but the sender take an open challenge, and only its target answer a direct one', () => {
    expect(canAct(c('1', {}), 'z').take).toBe(true); expect(canAct(c('1', {}), 'a').take).toBe(false)
    expect(canAct(c('2', { to: 'z' }), 'z').answer).toBe(true); expect(canAct(c('2', { to: 'z' }), 'y').answer).toBe(false)
    expect(canAct(c('2', { to: 'z' }), 'z').take).toBe(false)
  })
  it('lets the sender cancel and both players log an accepted one', () => {
    const acc = c('3', { status: 'accepted', acceptedBy: 'b' })
    expect(canAct(acc, 'a')).toMatchObject({ cancel: true, log: true }); expect(canAct(acc, 'b')).toMatchObject({ cancel: false, log: true }); expect(canAct(acc, 'q').log).toBe(false)
    expect(canAct(acc, '')).toEqual({ take: false, answer: false, cancel: false, log: false }); expect(sides(acc)).toEqual(['a', 'b']); expect(sides(c('4', {}))).toBe(null)
  })
})
