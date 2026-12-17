import { describe, expect, it } from 'vitest'
import { friendlyGames, friendlyPlayers, pendingFor } from './friendlies.js'
import { computeTable } from './stats.js'

const F = [
  { id: 'a', home: 'p1', away: 'p2', hg: 2, ag: 1, status: 'confirmed', createdAt: '2026-12-02T10:00:00Z' },
  { id: 'b', home: 'p2', away: 'p3', hg: 0, ag: 0, status: 'pending', createdAt: '2026-12-03T10:00:00Z' },
  { id: 'c', home: 'p2', away: 'p1', hg: 3, ag: 3, status: 'confirmed', createdAt: '2026-12-01T10:00:00Z' },
]
describe('friendlies', () => {
  it('counts only confirmed games, oldest first', () => {
    expect(friendlyGames(F).map((g) => g.id)).toEqual(['c', 'a'])
  })
  it('feeds the league table maths without a league match', () => {
    const players = [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }]
    const rows = computeTable(players, friendlyGames(F))
    expect(rows[0].name).toBe('A')
    expect(rows[0].pts).toBe(4)
  })
  it('lists only players with a confirmed game', () => {
    const all = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]
    expect(friendlyPlayers(friendlyGames(F), all).map((p) => p.id)).toEqual(['p1', 'p2'])
  })
  it('only the opponent is asked to confirm', () => {
    expect(pendingFor(F, 'p3').toConfirm.map((f) => f.id)).toEqual(['b'])
    expect(pendingFor(F, 'p2').sent.map((f) => f.id)).toEqual(['b'])
    expect(pendingFor(F, 'p2').toConfirm).toEqual([])
  })
})
