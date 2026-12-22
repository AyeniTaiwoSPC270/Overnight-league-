import { describe, expect, it } from 'vitest'
import { gamesToSubmit, nextToSubmit } from './submitGames.js'

const m = (no, slot, home, away, status = 'scheduled') => ({ id: `m${no}`, no, slot, home, away, status })
const all = [m(9, 3, 'a', 'b'), m(1, 1, 'a', 'b', 'final'), m(4, 2, 'c', 'a'), m(5, 2, 'b', 'c')]

describe('games to submit', () => {
  it('lists only the player\'s own unplayed games, soonest first', () => {
    expect(gamesToSubmit(all, 'a').map((x) => x.id)).toEqual(['m4', 'm9'])
    expect(gamesToSubmit(all, 'nobody')).toEqual([])
  })
  it('picks the next game that has no score waiting', () => {
    const games = gamesToSubmit(all, 'a')
    expect(nextToSubmit(games, new Map()).id).toBe('m4')
    expect(nextToSubmit(games, new Map([['m4', {}]])).id).toBe('m9')
    expect(nextToSubmit(games, new Map([['m4', {}], ['m9', {}]])).id).toBe('m4') // all sent: correcting the first is allowed
    expect(nextToSubmit([], new Map())).toBe(null)
  })
})
