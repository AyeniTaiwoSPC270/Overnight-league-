import { describe, expect, it } from 'vitest'
import { computeRecap, computeRivalry, computeBadges, trashTalk, leagueSlides, recapSlides, leagueWrapped, playerWrapped, computeProgress, ceremonySlides, playerStorySlides, slotSlides, completeSlots } from './fun.js'
import { buildLogs, computeTable } from './stats.js'

const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
const M = [
  { id: '1', no: 1, slot: 1, cycle: 1, home: 'a', away: 'b', hg: 5, ag: 0 },
  { id: '2', no: 2, slot: 1, cycle: 1, home: 'b', away: 'a', hg: 1, ag: 1 },
  { id: '3', no: 3, slot: 2, cycle: 1, home: 'c', away: 'a', hg: 2, ag: 3 },
]

describe('rivalry', () => {
  it('records both meetings and the last one', () => {
    const r = computeRivalry(P, M, 'a', 'b')
    expect(r.mp).toBe(2); expect(r.w).toBe(1); expect(r.d).toBe(1); expect(r.gd).toBe(5)
    expect(r.last.no).toBe(2); expect(r.biggest.no).toBe(1)
  })
  it('returns null when they have not met', () => expect(computeRivalry(P, M, 'b', 'c')).toBeNull())
})

describe('badges and lines', () => {
  const table = computeTable(P, M)
  const row = table.find((r) => r.id === 'a')
  it('awards first win, hat-trick and thrashing', () => {
    const keys = computeBadges(row, buildLogs(P, M).get('a')).map((b) => b.key)
    expect(keys).toEqual(expect.arrayContaining(['first-win', 'hat-trick', 'thrashing', 'clean-sheet']))
  })
  it('has a line for the leader and for a player with no games', () => {
    expect(trashTalk(row, 3)).toMatch(/Top of the table/)
    expect(trashTalk({ mp: 0 }, 3)).toMatch(/Yet to play/)
  })
})

describe('recap', () => {
  const recap = computeRecap(P, M, [{ playerId: 'a', matchId: '1', hg: 5, ag: 0, points: 3 }])
  const a = recap.find((r) => r.id === 'a')
  it('finds best win, nemesis and predictions', () => {
    expect(a.champion).toBe(true)
    expect(a.bestWin).toMatchObject({ opp: 'B', gf: 5, ga: 0 })
    expect(a.worstLoss).toBeNull()
    expect(a.predictions).toMatchObject({ played: 1, points: 3, exact: 1 })
  })
  it('gives the loser a nemesis', () => {
    const b = recap.find((r) => r.id === 'b')
    expect(b.nemesis).toMatchObject({ name: 'A' })
  })
})

describe('league recap slides', () => {
  const slides = leagueSlides(P, M, 'Season X')
  it('opens with the league and closes with a wrap', () => {
    expect(slides[0].key).toBe('intro'); expect(slides[slides.length - 2].key).toBe('outro'); expect(slides[slides.length - 1].key).toBe('final')
  })
  it('counts goals, finds the craziest match and crowns the champion', () => {
    expect(slides.find((s) => s.key === 'goals').big).toBe('12') // 5+0 + 1+1 + 2+3
    expect(slides.find((s) => s.key === 'crazy').big).toBe('5–0')
    expect(slides.find((s) => s.key === 'champion').big).toBe('A')
  })
  it('gives the table slide a real card for sharing and every slide a unique key', () => {
    const t = slides.find((s) => s.key === 'table')
    expect(t.card.kind).toBe('table'); expect(t.extra.rows).toHaveLength(3)
    expect(new Set(slides.map((s) => s.key)).size).toBe(slides.length)
  })
})

describe('title race progress', () => {
  // Three players, A runs away with it: after the last slot B can reach at most 4 points to A's 6.
  const PL = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
  const MS = [
    { id: '1', no: 1, slot: 1, cycle: 1, home: 'b', away: 'c', hg: 2, ag: 0 },
    { id: '2', no: 2, slot: 2, cycle: 1, home: 'a', away: 'b', hg: 3, ag: 0 },
    { id: '3', no: 3, slot: 3, cycle: 1, home: 'a', away: 'c', hg: 3, ag: 0 },
    { id: '4', no: 4, slot: 4, cycle: 1, home: 'c', away: 'b', hg: 1, ag: 1 },
  ]
  const pr = computeProgress(PL, MS)
  it('has a frame per slot with positions and points', () => {
    expect(pr.frames).toHaveLength(4)
    expect(pr.frames[0].rows.find((r) => r.id === 'b')).toMatchObject({ pos: 1, pts: 3 })
    expect(pr.frames[3].rows.find((r) => r.id === 'a')).toMatchObject({ pos: 1, pts: 6 })
  })
  it('calls out a lead change when A overtakes B', () => {
    expect(pr.leadChanges).toBeGreaterThan(0)
    expect(pr.frames.flatMap((f) => f.events.map((e) => e.type))).toContain('lead')
  })
  it('records when the title is clinched, once', () => {
    expect(pr.clinchId).toBe('a')
    expect(pr.frames.flatMap((f) => f.events).filter((e) => e.type === 'clinch')).toHaveLength(1)
  })
  it('gives nothing to animate for a single slot', () => {
    expect(computeProgress(PL, MS.slice(0, 1)).frames).toEqual([])
  })
})

describe('voice-over lines and the combined card', () => {
  const rec = computeRecap(P, M, [])
  const slides = recapSlides(rec[0], 'Season 9', computeProgress(P, M))
  it('every slide that speaks has a short line, because each character is billed', () => {
    const spoken = [...slides, ...leagueSlides(P, M, 'Season 9', computeProgress(P, M))].filter((x) => x.say)
    expect(spoken.length).toBeGreaterThan(8)
    for (const x of spoken) expect(x.say.length).toBeLessThanOrEqual(70)
  })
  it('lines use the real names and numbers', () => {
    expect(slides.find((x) => x.key === 'intro').say).toContain(rec[0].name)
    expect(slides.find((x) => x.key === 'record').say).toMatch(/\d/)
  })
  it('ends with the combined card, for the league and for a player', () => {
    expect(slides.at(-1)).toMatchObject({ key: 'final', card: { kind: 'wrapped' } })
    const lg = leagueWrapped(P, M, 'Season 9', computeProgress(P, M))
    expect(lg).toMatchObject({ kind: 'league', champion: { name: 'A' } })
    expect(lg.rows).toHaveLength(3)
    const pl = playerWrapped(rec[0], 'Season 9', computeProgress(P, M))
    expect(pl).toMatchObject({ kind: 'player', name: 'A' }); expect(pl.path.length).toBe(2)
  })
})

describe('slot recap', () => {
  const preds = [{ matchId: '3', playerId: 'b', points: 3 }, { matchId: '1', playerId: 'c', points: 3 }]
  const s = slotSlides(P, M, 2, 'Season 9', preds)
  it('tells the slot story with short spoken lines', () => {
    expect(s[0]).toMatchObject({ key: 'intro', big: 'Slot 2' })
    expect(s.find((x) => x.key === 'results').extra.items).toEqual(['C 2–3 A'])
    expect(s.find((x) => x.key === 'por').big).toBe('A')
    expect(s.find((x) => x.key === 'table').say).toContain('still top')
    // Only slot 2's predictions count.
    expect(s.find((x) => x.key === 'seer').big).toBe('B')
    for (const x of [...s, ...slotSlides(P, M, 1, 'Season 9')]) if (x.say) expect(x.say.length).toBeLessThanOrEqual(70)
  })
  it('opens on the biggest win and skips forfeits', () => {
    expect(slotSlides(P, M, 1, 'S').find((x) => x.key === 'big')).toMatchObject({ big: '5–0' })
    const ff = M.map((m) => (m.id === '1' ? { ...m, forfeit: 'away' } : m))
    expect(slotSlides(P, ff, 1, 'S').find((x) => x.key === 'big')?.big).not.toBe('5–0')
  })
  it('lists complete slots only', () => {
    expect(completeSlots([{ slot: 1, status: 'final' }, { slot: 2, status: 'final' }, { slot: 2, status: 'scheduled' }])).toEqual([1])
  })
})

describe('awards night', () => {
  const s = ceremonySlides(P, M, 'Season 9')
  it('opens, then shows each award as an envelope followed by its reveal, and ends with the champion', () => {
    expect(s[0].key).toBe('intro')
    const envs = s.filter((x) => x.key.startsWith('env-') && x.key !== 'env-champ'), wins = s.filter((x) => x.key.startsWith('win-'))
    expect(envs.length).toBe(wins.length); expect(wins.length).toBeGreaterThan(3)
    expect(s.findIndex((x) => x.key === 'env-0')).toBe(s.findIndex((x) => x.key === 'win-0') - 1)
    const keys = s.map((x) => x.key)
    expect(keys.slice(-3)).toEqual(['env-champ', 'champion', 'outro'])
    expect(s.find((x) => x.key === 'champion').big).toBe('A')
  })
  it('only the reveal slides celebrate and carry a shareable card; every slide has a spoken line', () => {
    for (const x of s.filter((y) => y.key.startsWith('env-'))) expect(x.confetti).toBeFalsy()
    for (const x of s.filter((y) => y.key.startsWith('win-'))) { expect(x.confetti).toBe(true); expect(x.card.kind).toBe('award') }
    expect(s.every((x) => x.say)).toBe(true)
  })
  it('skips awards nobody won and the champion when nothing was played', () => {
    const empty = ceremonySlides(P, [], 'Season 9')
    expect(empty.map((x) => x.key)).toEqual(['intro', 'outro'])
  })
})

describe('player season story', () => {
  const FM = M.map((m) => ({ ...m, status: 'final' }))
  it('tells one player their own season, with nothing made up', () => {
    const s = playerStorySlides(P, FM, 'Season 9', 'a', { ovr: 81, tier: 'gold' })
    const by = Object.fromEntries(s.map((x) => [x.key, x]))
    expect(s[0].key).toBe('intro'); expect(s.at(-1).key).toBe('outro')
    expect(by.record.big).toBe('2-1-0'); expect(by.record.sub).toMatch(/7 points from 3 games · finished 1st/)
    expect(by.goals.big).toBe('9 for, 3 against')
    expect(by.best.big).toBe('5–0'); expect(by.best.sub).toMatch(/v B/)
    expect(by.card.big).toBe('81'); expect(by.card.sub).toMatch(/Gold/)
  })
  it('skips slides with nothing to say', () => {
    const keys = playerStorySlides(P, FM, 'Season 9', 'c').map((x) => x.key)
    expect(keys).not.toContain('best'); expect(keys).not.toContain('streak'); expect(keys).not.toContain('card'); expect(keys).toContain('worst')
  })
  it('is empty for a player with no games', () => {
    expect(playerStorySlides(P, FM.slice(0, 1), 'Season 9', 'c')).toEqual([])
    expect(playerStorySlides(P, FM, 'Season 9', 'nobody')).toEqual([])
  })
  it('says ordinals right', () => {
    const t = playerStorySlides(P, FM, 'S', 'b').find((x) => x.key === 'record')
    expect(t.sub).toMatch(/finished (2nd|3rd)/)
  })
})
