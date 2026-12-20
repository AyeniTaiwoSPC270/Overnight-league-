import { describe, expect, it } from 'vitest'
import { collectGames, gamesInYear, logOf, playerYearSlides, yearLeagueSlides, yearRecapSlides, yearsWithGames } from './yearRecap.js'

const P = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cy' }]
const nameOf = (id) => P.find((p) => p.id === id)?.name ?? '?'
const m = (no, home, away, hg, ag, playedAt, extra = {}) => ({ id: `m${no}`, no, slot: no, home, away, hg, ag, playedAt, ...extra })
const history = [
  { season: { id: 's1', name: 'Season 1', status: 'finished', created_at: '2025-03-01T00:00:00Z' }, players: P, matches: [m(1, 'a', 'b', 5, 0, '2025-03-02T10:00:00Z'), m(2, 'b', 'c', 1, 1, '2025-03-03T10:00:00Z'), m(3, 'c', 'a', 0, 2, '2025-03-04T10:00:00Z')] },
  { season: { id: 's2', name: 'Season 2', status: 'finished', created_at: '2026-01-10T00:00:00Z' }, players: P, matches: [
    m(1, 'a', 'b', 3, 1, '2026-01-11T10:00:00Z'), m(2, 'b', 'c', 2, 2, '2026-01-12T10:00:00Z'), m(3, 'c', 'a', 1, 4, '2026-01-13T10:00:00Z'),
    m(4, 'a', 'c', 6, 0, '2026-02-01T10:00:00Z'), m(5, 'b', 'a', 0, 2, '2026-02-02T10:00:00Z'), m(6, 'c', 'b', 3, 1, '2026-02-03T10:00:00Z'),
    m(7, 'a', 'b', 9, 9, '2026-02-04T10:00:00Z', { forfeit: 'away' }),
  ] },
]
const friendlies = [
  { id: 'f1', home: 'b', away: 'c', hg: 7, ag: 2, status: 'confirmed', createdAt: '2026-02-10T10:00:00Z' },
  { id: 'f2', home: 'a', away: 'b', hg: 1, ag: 0, status: 'pending', createdAt: '2026-02-11T10:00:00Z' },
  { id: 'f3', home: 'a', away: 'c', hg: 2, ag: 2, status: 'confirmed', createdAt: '2025-12-20T10:00:00Z' },
]

describe('collecting games', () => {
  const all = collectGames(history, friendlies)
  it('puts league games and confirmed friendlies in time order, without forfeits or pending friendlies', () => {
    expect(all).toHaveLength(3 + 6 + 2)
    expect(all.map((g) => g.at)).toEqual([...all.map((g) => g.at)].sort())
    expect(all.some((g) => g.hg === 9)).toBe(false); expect(all.some((g) => g.kind === 'friendly' && g.hg === 1)).toBe(false)
  })
  it('knows which years have games, and splits them', () => {
    expect(yearsWithGames(all)).toEqual([2026, 2025])
    expect(gamesInYear(all, 2026)).toHaveLength(7); expect(gamesInYear(all, 2025)).toHaveLength(4)
  })
  it('falls back to the season start for an undated game', () => {
    const undated = collectGames([{ season: history[1].season, matches: [m(1, 'a', 'b', 1, 0, null)] }])
    expect(undated[0].at).toBe('2026-01-10T00:00:00Z')
  })
  it('turns a game round to one player\'s side', () => {
    const l = logOf(gamesInYear(all, 2026), 'b')
    expect(l).toHaveLength(5)
    expect(l.find((g) => g.kind === 'friendly')).toMatchObject({ gf: 7, ga: 2, res: 'W', opp: 'c' })
  })
})

describe('the league year', () => {
  const yg = gamesInYear(collectGames(history, friendlies), 2026)
  const s = yearLeagueSlides(yg, 2026, nameOf, history)
  const by = Object.fromEntries(s.map((x) => [x.key, x]))
  it('counts games and goals across league and friendlies', () => {
    expect(by.volume.big).toBe('7 games'); expect(by.volume.sub).toMatch(/34 goals/); expect(by.volume.sub).toMatch(/6 league, 1 friendly/)
  })
  it('names the champion of a season that finished in the year, but not one that finished before', () => {
    expect(by.champions.big).toBe('Ann'); expect(by.champions.sub).toMatch(/Season 2/); expect(by.champions.sub).not.toMatch(/Season 1/)
  })
  it('finds the top scorer, the biggest win and the wildest game', () => {
    expect(by.scorer.big).toBe('Ann'); expect(by.biggest.big).toBe('6–0'); expect(by.wildest.big).toBe('9 goals')
  })
  it('is empty for a year with no games', () => { expect(yearLeagueSlides([], 2030, nameOf, history)).toEqual([]) })
})

describe('a player\'s year', () => {
  const yg = gamesInYear(collectGames(history, friendlies), 2026)
  const s = playerYearSlides(yg, 2026, 'a', nameOf)
  const by = Object.fromEntries(s.map((x) => [x.key, x]))
  it('tells their own record and goals only', () => {
    expect(by.record.big).toBe('4-0-0'); expect(by.goals.big).toBe('15 for, 2 against'); expect(by.best.big).toBe('6–0')
  })
  it('skips what does not apply', () => {
    const keys = playerYearSlides(yg, 2026, 'c', nameOf).map((x) => x.key)
    expect(keys).toContain('worst'); expect(playerYearSlides(yg, 2026, 'c', nameOf).find((x) => x.key === 'best').big).toBe('3–1')
  })
  it('is empty for someone with no games that year', () => { expect(playerYearSlides(yg, 2026, 'nobody', nameOf)).toEqual([]) })
})

describe('the whole recap', () => {
  const games = collectGames(history, friendlies)
  const s = yearRecapSlides(games, 2026, nameOf, history)
  it('runs league slides, then each player, then an ending', () => {
    expect(s[0].key).toBe('intro'); expect(s.at(-1).key).toBe('end'); expect(s.some((x) => x.key === 'players')).toBe(true)
    expect(s.filter((x) => x.key.endsWith('-intro'))).toHaveLength(3)
  })
  it('has unique keys', () => { expect(new Set(s.map((x) => x.key)).size).toBe(s.length) })
  it('is empty when the year has no games', () => { expect(yearRecapSlides(games, 2030, nameOf, history)).toEqual([]) })
})
