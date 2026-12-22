import { describe, expect, it } from 'vitest'
import { historyKey, partsFor, tableOf } from './refresh.js'

describe('what to reload', () => {
  it('a comment reloads comments only, a result also brings predictions', () => {
    expect(partsFor(['match_comments'])).toEqual(['comments'])
    expect(partsFor(['matches', 'submissions']).sort()).toEqual(['matches', 'predictions', 'submissions'])
    expect(partsFor(['slots'])).toContain('predictions') // they become readable when a slot starts
  })
  it('everything when nothing is named or a table is unknown', () => {
    expect(partsFor(undefined)).toBe(null)
    expect(partsFor(['matches', 'something_new'])).toBe(null)
  })
  it('a new or deleted match or slot means a season changed', () => {
    expect(tableOf({ table: 'matches', eventType: 'INSERT' })).toBe(null)
    expect(tableOf({ table: 'slots', eventType: 'DELETE' })).toBe(null)
    expect(tableOf({ table: 'matches', eventType: 'UPDATE' })).toBe('matches')
    expect(tableOf({ table: 'bet_slips', eventType: 'INSERT' })).toBe('bet_slips')
  })
})

describe('historyKey', () => {
  const data = {
    season: { id: 's2' }, seasons: [{ id: 's2', name: 'Season 2', status: 'live' }], allPlayers: [{ id: 'a', name: 'Ada' }],
    matches: [{ id: 'm1', status: 'final', hg: 2, ag: 1, forfeit: null, approvedAt: 'x', imagePath: null }, { id: 'm2', status: 'scheduled', hg: null, ag: null }],
    comments: [], slips: [],
  }
  it('ignores bets, comments and pending games', () => {
    expect(historyKey({ ...data, comments: [{ id: 'c' }], slips: [{ id: 'b' }] })).toBe(historyKey(data))
  })
  it('changes with a result, a season or a name', () => {
    const k = historyKey(data)
    expect(historyKey({ ...data, matches: [{ ...data.matches[0], hg: 3 }, data.matches[1]] })).not.toBe(k)
    expect(historyKey({ ...data, matches: [{ ...data.matches[0], status: 'scheduled' }, data.matches[1]] })).not.toBe(k)
    expect(historyKey({ ...data, seasons: [{ ...data.seasons[0], status: 'finished' }] })).not.toBe(k)
    expect(historyKey({ ...data, allPlayers: [{ id: 'a', name: 'Bola' }] })).not.toBe(k)
  })
})
