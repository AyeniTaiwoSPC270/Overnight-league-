import { describe, expect, it } from 'vitest'
import { computeOdds, oddsFromResults, toOdds, winningPicks } from './odds.js'
import { betBoard, checkSlip, combinedOdds, legResult, payout, slipState, wallet } from './bets.js'

const players = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id }))
const fin = (no, home, away, hg, ag) => ({ id: `m${no}`, no, home, away, hg, ag, status: 'final' })
const sched = (no, home, away) => ({ id: `m${no}`, no, home, away, hg: null, ag: null, status: 'scheduled' })

describe('odds', () => {
  it('shortens the stronger side and lengthens the weaker one', () => {
    const finals = [fin(1, 'A', 'B', 6, 1), fin(2, 'C', 'D', 3, 3), fin(3, 'A', 'D', 5, 2), fin(4, 'B', 'C', 2, 4)]
    const o = oddsFromResults(players, finals, 'A', 'B')
    expect(o.home).toBeLessThan(o.away)
  })
  it('with no games played yet a mirror fixture is level', () => {
    const o = oddsFromResults(players, [], 'A', 'B')
    expect(o.home).toBe(o.away)
  })
  it('never pays under the floor or over the cap', () => {
    expect(toOdds(0.9999)).toBe(1.01)
    expect(toOdds(0)).toBe(99)
  })
  it('the margin makes the three results cost more than a fair book', () => {
    const o = oddsFromResults(players, [fin(1, 'A', 'B', 3, 2)], 'C', 'D')
    expect(1 / o.home + 1 / o.draw + 1 / o.away).toBeGreaterThan(1)
  })
  it('over and under straddle the line', () => {
    const o = oddsFromResults(players, [fin(1, 'A', 'B', 3, 2)], 'C', 'D')
    expect(o.line % 1).toBe(0.5)
    expect(1 / o.over + 1 / o.under).toBeGreaterThan(1)
  })
  it('a played game is priced only from games before it', () => {
    const ms = [fin(1, 'A', 'B', 1, 0), fin(2, 'A', 'B', 9, 0), sched(3, 'A', 'B')]
    const odds = computeOdds(players, ms)
    const noHindsight = oddsFromResults(players, [ms[0]], 'A', 'B')
    expect(odds.get('m2')).toEqual(noHindsight)
    expect(odds.get('m3')).not.toEqual(odds.get('m2'))
  })
  it('reports which picks won', () => {
    expect(winningPicks(fin(1, 'A', 'B', 4, 4), 7.5)).toEqual({ result: 'D', total: 'O' })
    expect(winningPicks(sched(2, 'A', 'B'), 7.5)).toBeNull()
  })
})

describe('bets', () => {
  const ms = new Map([fin(1, 'A', 'B', 3, 1), fin(2, 'C', 'D', 0, 0), sched(3, 'A', 'C')].map((m) => [m.id, m]))
  const leg = (matchId, market, pick, odds, line = null) => ({ matchId, market, pick, odds, line })
  it('settles result and total legs', () => {
    expect(legResult(leg('m1', 'result', 'H', 2), ms.get('m1'))).toBe('won')
    expect(legResult(leg('m1', 'total', 'O', 2, 3.5), ms.get('m1'))).toBe('won')
    expect(legResult(leg('m2', 'total', 'O', 2, 0.5), ms.get('m2'))).toBe('lost')
    expect(legResult(leg('m3', 'result', 'H', 2), ms.get('m3'))).toBe('pending')
  })
  it('a multi is lost as soon as one leg loses and won only when all win', () => {
    const base = { stake: 100, totalOdds: 6 }
    expect(slipState({ ...base, legs: [leg('m1', 'result', 'H', 2), leg('m2', 'result', 'H', 3)] }, ms)).toBe('lost')
    expect(slipState({ ...base, legs: [leg('m2', 'result', 'A', 3), leg('m3', 'result', 'H', 2)] }, ms)).toBe('lost')
    expect(slipState({ ...base, legs: [leg('m1', 'result', 'H', 2), leg('m3', 'result', 'H', 3)] }, ms)).toBe('pending')
    expect(slipState({ ...base, legs: [leg('m1', 'result', 'H', 2), leg('m2', 'result', 'D', 3)] }, ms)).toBe('won')
  })
  it('multiplies odds and pays whole coins', () => {
    expect(combinedOdds([{ odds: 2.1 }, { odds: 3.3 }])).toBe(6.93)
    expect(payout(10, 6.93)).toBe(69)
  })
  it('wallet counts wins, losses and open stakes', () => {
    const slips = [
      { playerId: 'A', stake: 100, totalOdds: 2, legs: [leg('m1', 'result', 'H', 2)] },        // won: +100
      { playerId: 'A', stake: 50, totalOdds: 3, legs: [leg('m2', 'result', 'H', 3)] },         // lost: -50
      { playerId: 'A', stake: 30, totalOdds: 2, legs: [leg('m3', 'result', 'H', 2)] },         // open
      { playerId: 'B', stake: 999, totalOdds: 2, legs: [leg('m1', 'result', 'A', 2)] },        // someone else
    ]
    expect(wallet(slips, 'A', ms)).toEqual({ coins: 1050, open: 30, free: 1020 })
  })
  it('ranks the board richest first with shared places for ties', () => {
    const slips = [{ playerId: 'A', stake: 100, totalOdds: 2, legs: [leg('m1', 'result', 'H', 2)] }]
    const board = betBoard(players, slips, ms)
    expect(board[0]).toMatchObject({ id: 'A', coins: 1100, profit: 100, won: 1, bestWin: 100, pos: 1 })
    expect(board.slice(1).every((r) => r.pos === 2)).toBe(true)
  })
  it('rejects bad slips the same way the server does', () => {
    const l = leg('m3', 'result', 'H', 2)
    expect(checkSlip({ legs: [], stake: 50, free: 1000 })).toMatch(/at least one/)
    expect(checkSlip({ legs: [l, l], stake: 50, free: 1000 })).toMatch(/one pick per game/)
    expect(checkSlip({ legs: [l], stake: 5, free: 1000 })).toMatch(/smallest stake/)
    expect(checkSlip({ legs: [l], stake: 2000, free: 1000 })).toMatch(/free coins/)
    expect(checkSlip({ legs: [l], stake: 50, free: 1000 })).toBeNull()
  })
})
