import { describe, expect, it } from 'vitest'
import { ELO_START, computeElo, expected, gamesOf, playerCards } from './elo.js'

const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
const s1 = { season: { id: 's1' }, players: P, matches: [
  { no: 1, slot: 1, home: 'a', away: 'b', hg: 3, ag: 0 },
  { no: 2, slot: 2, home: 'b', away: 'c', hg: 1, ag: 1 },
] }
const s2 = { season: { id: 's2' }, players: P.slice(0, 2), matches: [{ no: 1, slot: 1, home: 'b', away: 'a', hg: 1, ag: 0 }] }

describe('elo', () => {
  it('expected score is even for equal ratings', () => expect(expected(1500, 1500)).toBe(0.5))
  it('a win moves points from loser to winner, more for a bigger margin', () => {
    const rows = computeElo([s1])
    const a = rows.find((x) => x.id === 'a'), b = rows.find((x) => x.id === 'b')
    expect(a.elo - ELO_START).toBe(Math.round(32 * ((11 + 3) / 8) * 0.5))
    expect(rows[0].id).toBe('a')
    expect(a.elo + b.elo + rows.find((x) => x.id === 'c').elo).toBe(3 * ELO_START)
  })
  it('carries across seasons and reports the last slot change and peak', () => {
    const rows = computeElo([s1, s2])
    const a = rows.find((x) => x.id === 'a')
    expect(a.change).toBeLessThan(0)
    expect(a.peak).toBeGreaterThan(a.elo)
    expect(rows.find((x) => x.id === 'c').change).toBe(0)
    expect(a.games).toBe(2)
  })
})

describe('player cards', () => {
  const hist = [s1, s2]
  const rows = computeElo(hist)
  const cards = playerCards(rows, new Map(rows.map((r) => [r.id, gamesOf(hist, r.id)])))
  it('turns games into ratings out of 99, compared with the league', () => {
    expect(gamesOf(hist, 'a')).toEqual([{ gf: 3, ga: 0 }, { gf: 0, ga: 1 }])
    const a = cards.get('a')
    expect(a.attrs.map((x) => x.key)).toEqual(['ATT', 'DEF', 'WIN', 'FRM', 'CS', 'EXP'])
    for (const x of a.attrs) { expect(x.value).toBeGreaterThanOrEqual(30); expect(x.value).toBeLessThanOrEqual(99) }
    // A scored 3 in 2 games, more than anyone: above the league average of 72.
    expect(a.attrs[0].value).toBeGreaterThan(72)
    expect(['gold', 'silver', 'bronze']).toContain(a.tier)
  })
  it('has no overall before a first game', () => {
    const c = playerCards([{ id: 'z', elo: 1500 }], new Map())
    expect(c.get('z')).toMatchObject({ ovr: null, tier: 'none', attrs: [] })
  })
})

describe('rating series', () => {
  it('records the rating after each slot a player played, across seasons, ending on their current rating', () => {
    const season = (id, name, matches) => ({ season: { id, name }, players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], matches })
    const rows = computeElo([
      season('s1', 'Season 1', [{ no: 1, slot: 1, home: 'a', away: 'b', hg: 2, ag: 0 }, { no: 2, slot: 2, home: 'b', away: 'a', hg: 1, ag: 1 }]),
      season('s2', 'Season 2', [{ no: 1, slot: 1, home: 'a', away: 'b', hg: 0, ag: 1 }]),
    ])
    const a = rows.find((r) => r.id === 'a')
    expect(a.series.map((x) => [x.season, x.slot])).toEqual([['Season 1', 1], ['Season 1', 2], ['Season 2', 1]])
    expect(a.series.at(-1).elo).toBe(a.elo)
    expect(a.series[0].elo).toBeGreaterThan(1500)
  })
})
