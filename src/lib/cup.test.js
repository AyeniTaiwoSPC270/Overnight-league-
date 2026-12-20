import { describe, expect, it } from 'vitest'
import { clearTie, cupChampion, cupTies, groupTable, newCup, reseedCup, scoreTie } from './cup.js'

const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
const tie = (cup, id) => cupTies(cup).find((t) => t.id === id)

describe('knockout cup', () => {
  const cup = newCup('knockout', ' ', ids)
  it('seeds 1v8, 4v5, 2v7, 3v6 and leaves later rounds open', () => {
    expect(cupTies(cup).map((t) => [t.id, t.a, t.b])).toEqual([
      ['q1', 'p1', 'p8'], ['q2', 'p4', 'p5'], ['q3', 'p2', 'p7'], ['q4', 'p3', 'p6'], ['s1', null, null], ['s2', null, null], ['f', null, null],
    ])
    expect(cup.name).toBe('Overnight Cup')
  })
  it('advances winners and crowns a champion', () => {
    let c = cup
    for (const [id, a, b] of [['q1', 2, 0], ['q2', 0, 1], ['q3', 3, 1], ['q4', 0, 4]]) c = scoreTie(c, id, a, b)
    expect([tie(c, 's1').a, tie(c, 's1').b, tie(c, 's2').a, tie(c, 's2').b]).toEqual(['p1', 'p5', 'p2', 'p6'])
    c = scoreTie(c, 's1', 1, 0); c = scoreTie(c, 's2', 1, 1, 'b')
    expect(tie(c, 'f').a).toBe('p1'); expect(tie(c, 'f').b).toBe('p6')
    expect(cupChampion(c)).toBe(null)
    c = scoreTie(c, 'f', 2, 2, 'a')
    expect(cupChampion(c)).toBe('p1')
  })
  it('needs penalties for a level knockout game and refuses games that are not set', () => {
    expect(() => scoreTie(cup, 'q1', 1, 1)).toThrow(/penalties/)
    expect(() => scoreTie(cup, 's1', 1, 0)).toThrow(/not set/)
    expect(() => scoreTie(cup, 'q1', -1, 0)).toThrow(/whole numbers/)
  })
  it('drops later scores when an earlier result changes who plays', () => {
    let c = cup
    for (const [id, a, b] of [['q1', 2, 0], ['q2', 0, 1]]) c = scoreTie(c, id, a, b)
    c = scoreTie(c, 's1', 1, 0)
    expect(c.results.s1).toBeTruthy()
    c = scoreTie(c, 'q1', 0, 5) // p8 now goes through, so the old semi-final is void
    expect(c.results.s1).toBeUndefined()
    expect(clearTie(c, 'q2').results.q2).toBeUndefined()
  })
})

describe('groups then knockout', () => {
  const cup = newCup('groups', 'Cup', ids)
  it('splits seeds into balanced groups of four, six games each', () => {
    const ties = cupTies(cup)
    expect(ties.filter((t) => t.group === 'A')).toHaveLength(6)
    const a = new Set(ties.filter((t) => t.group === 'A').flatMap((t) => [t.a, t.b]))
    expect([...a].sort()).toEqual(['p1', 'p4', 'p5', 'p8'])
  })
  it('opens the semi-finals only when both groups are finished', () => {
    let c = cup
    for (const t of cupTies(c).filter((x) => x.group === 'A')) c = scoreTie(c, t.id, 2, 0) // first-named side wins every game
    expect(tie(c, 's1').b).toBe(null)
    for (const t of cupTies(c).filter((x) => x.group === 'B')) c = scoreTie(c, t.id, 2, 0)
    const gA = groupTable(c, 'A'), gB = groupTable(c, 'B')
    expect(gA[0].pts).toBeGreaterThan(gA[3].pts)
    expect(tie(c, 's1').a).toBe(gA[0].id); expect(tie(c, 's1').b).toBe(gB[1].id)
    expect(tie(c, 's2').a).toBe(gB[0].id); expect(tie(c, 's2').b).toBe(gA[1].id)
  })
  it('allows group draws and ranks by points, then goal difference', () => {
    let c = cup
    c = scoreTie(c, 'gA1', 1, 1)
    expect(groupTable(c, 'A').filter((r) => r.pts === 1)).toHaveLength(2)
    c = scoreTie(c, 'gA2', 5, 0)
    expect(groupTable(c, 'A')[0].gd).toBe(5)
  })
})

describe('changing a running cup', () => {
  const start = () => scoreTie(scoreTie(newCup('knockout', 'Cup', ids), 'q1', 2, 0), 'q2', 1, 3)
  it('keeps scores whose line-up is unchanged and drops the ones that are not', () => {
    const swapped = reseedCup(start(), ['p1', 'p8', 'p3', 'p4', 'p5', 'p6', 'p7', 'p2'], 'Cup') // p2 and p8 swap: q1 (p1 v p8) becomes p1 v p2... and q3 changes
    expect(swapped.results.q1).toBeUndefined()
    expect(swapped.results.q2.ga).toBe(1) // p4 v p5 untouched
  })
  it('swapping in a player for a new one keeps unrelated scores', () => {
    const next = reseedCup(start(), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p9'])
    expect(next.results.q1).toBeUndefined(); expect(next.results.q2).toBeDefined()
  })
  it('renames, and refuses duplicates or a short list', () => {
    expect(reseedCup(start(), ids, '  New name ').name).toBe('New name')
    expect(reseedCup(start(), ids, '   ').name).toBe('Cup')
    expect(() => reseedCup(start(), ['p1', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'])).toThrow(/8 different/)
    expect(() => reseedCup(start(), ids.slice(0, 7))).toThrow(/8 different/)
  })
})
