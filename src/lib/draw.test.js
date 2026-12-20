import { describe, expect, it } from 'vitest'
import { cupDrawSteps, cycleRevealSteps, parseLiveDraw, publicDraw, seasonDrawSteps, shuffle } from './draw.js'

const nameOf = (id) => id.toUpperCase()
const rand = (seq) => { let i = 0; return () => seq[i++ % seq.length] }

describe('shuffle', () => {
  it('keeps every item exactly once and does not touch the input', () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8]
    const out = shuffle(src)
    expect([...out].sort()).toEqual(src); expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })
  it('is repeatable with the same random numbers', () => {
    expect(shuffle(['a', 'b', 'c', 'd'], rand([0.1, 0.9, 0.5]))).toEqual(shuffle(['a', 'b', 'c', 'd'], rand([0.1, 0.9, 0.5])))
  })
  it('reaches every arrangement (no fixed position)', () => {
    const seen = new Set()
    for (let i = 0; i < 400; i++) seen.add(shuffle([1, 2, 3])[0])
    expect(seen.size).toBe(3)
  })
})

describe('draw steps', () => {
  it('numbers the season players in the drawn order', () => {
    const s = seasonDrawSteps(['x', 'y'], nameOf)
    expect(s.map((t) => [t.title, t.big])).toEqual([['Player 1', 'X'], ['Player 2', 'Y']])
  })
  it('tells a cup seed where it lands', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const k = cupDrawSteps(ids, 'knockout', nameOf)
    expect(k[0].sub).toBe('Quarter-final 1, against seed 8'); expect(k[3].sub).toBe('Quarter-final 2, against seed 5')
    const g = cupDrawSteps(ids, 'groups', nameOf)
    expect(g.map((t) => t.sub.slice(-1))).toEqual(['A', 'B', 'B', 'A', 'A', 'B', 'B', 'A'])
  })
  it('lists a cycle slot by slot', () => {
    const ms = [{ no: 3, slot: 2, cycle: 1, home: 'c', away: 'd' }, { no: 1, slot: 1, cycle: 1, home: 'a', away: 'b' }, { no: 9, slot: 8, cycle: 2, home: 'b', away: 'a' }]
    expect(cycleRevealSteps(ms, 1, nameOf).map((t) => `${t.title} ${t.big}`)).toEqual(['Slot 1 A v B', 'Slot 2 C v D'])
  })
})

describe('the shared row', () => {
  const draw = { id: 'd1', title: 'Season 3 draw', style: 'cards', steps: seasonDrawSteps(['a', 'b', 'c'], nameOf) }
  it('only ever holds what has been revealed', () => {
    const p = publicDraw(draw, 1)
    expect(p.shown).toHaveLength(1); expect(p.total).toBe(3)
    expect(JSON.stringify(p)).not.toMatch(/"B"|"C"/)
  })
  it('reads back what was written, and survives damage', () => {
    expect(parseLiveDraw(JSON.stringify(publicDraw(draw, 2)))).toMatchObject({ id: 'd1', style: 'cards', total: 3 })
    expect(parseLiveDraw('{nope')).toBeNull(); expect(parseLiveDraw('')).toBeNull(); expect(parseLiveDraw('{"id":"x"}')).toBeNull()
  })
})
