import { describe, expect, it } from 'vitest'
import { computeFacts } from './facts.js'

const P = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id }))
const m = (no, home, away, hg, ag) => ({ id: `m${no}`, no, home, away, hg, ag, status: 'final' })
const season = (id, status, matches) => ({ season: { id, name: `Season ${id}`, status }, players: P, matches })
const hist = [
  season('1', 'finished', [m(1, 'A', 'B', 3, 1), m(2, 'B', 'A', 0, 2), m(3, 'A', 'B', 4, 0), m(4, 'B', 'A', 1, 5), m(5, 'C', 'D', 2, 2), m(6, 'A', 'C', 9, 0)]),
  season('2', 'finished', [m(1, 'C', 'A', 1, 1), m(2, 'D', 'C', 6, 6), m(3, 'B', 'D', 2, 7)]),
]
const names = (id) => id
const facts = computeFacts(hist, names)
const get = (id) => facts.find((f) => f.id === id)

describe('facts', () => {
  it('returns nothing for an empty history', () => { expect(computeFacts([], names)).toEqual([]); expect(computeFacts([season('1', 'live', [])], names)).toEqual([]) })
  it('finds the wildest game and the biggest win from the real scores', () => {
    expect(get('rec-wildest').big).toBe('12')
    expect(get('rec-wildest').text).toContain('D 6–6 C')
    expect(get('rec-biggest-win').big).toBe('9–0')
    expect(get('rec-biggest-win').text).toContain('A beat C 9–0')
  })
  it('counts goals and draws', () => {
    expect(get('rec-goals').big).toBe('52')
    expect(get('rec-draws').big).toBe('33%')
  })
  it('spots a pair who never drew and one player who never beat the other', () => {
    expect(get('h2h-never-beaten').text).toContain('B has never taken a point off A')
    expect(get('h2h-never-beaten').big).toBe('4–0')
  })
  it('compares seasons only when there are two', () => {
    expect(get('ss-goals')).toBeTruthy()
    expect(computeFacts([hist[0]], names).find((f) => f.id === 'ss-goals')).toBeUndefined()
  })
  it('finds the win streak across seasons and the heaviest defeat from the loser', () => {
    expect(get('rec-win-streak').big).toBe('5')
    expect(get('ban-worst').text).toContain('C took the biggest beating')
    expect(get('ban-worst').big).toBe('0–9')
  })
  it('every fact has all its parts and a unique id', () => {
    for (const f of facts) for (const k of ['id', 'kind', 'big', 'label', 'text']) expect(f[k], `${f.id}.${k}`).toBeTruthy()
    expect(new Set(facts.map((f) => f.id)).size).toBe(facts.length)
  })
})

describe('more facts', () => {
  // One player with plenty of games so the per-player themes switch on.
  const many = [season('1', 'finished', Array.from({ length: 12 }, (_, i) => (i % 2 ? m(i + 1, 'B', 'A', 1, 3) : m(i + 1, 'A', 'B', 5, 2))))]
  const f = computeFacts(many, names)
  const g = (id) => f.find((x) => x.id === id)
  it('writes a per-player set and tags it with the name', () => {
    expect(g('p-gpg-A').tag).toBe('A')
    expect(g('p-gpg-A').big).toBe('4.0')
    expect(g('p-winrate-A').big).toBe('100%')
    expect(g('p-best-A').big).toBe('5–2')
    expect(g('p-worst-B').big).toBe('2–5')
  })
  it('gives every player their longest win streak and unbeaten run', () => {
    expect(g('p-winstreak-A').big).toBe('12')
    expect(g('p-unbeaten-A').big).toBe('12')
    expect(g('p-winstreak-B')).toBeUndefined()
  })
  it('notices a player who never lost at home', () => {
    expect(g('p-home-A').text).toContain('never lost at home')
  })
  it('skips per-player facts when there are too few games', () => {
    expect(f.filter((x) => x.id.startsWith('p-') && x.id.endsWith('-C'))).toEqual([])
    expect(computeFacts([season('1', 'finished', [m(1, 'A', 'B', 2, 1)])], names).some((x) => x.kind === 'player')).toBe(false)
  })
  it('counts scorelines and awards from the results', () => {
    expect(g('sc-common').big).toBe('5–2')
    expect(g('sc-one-goal').big).toBe('0')
    expect(f.some((x) => x.kind === 'awards')).toBe(true)
  })
  it('keeps every id unique and every part filled', () => {
    expect(new Set(f.map((x) => x.id)).size).toBe(f.length)
    for (const x of f) for (const k of ['id', 'kind', 'big', 'label', 'text']) expect(x[k], `${x.id}.${k}`).toBeTruthy()
  })
})

describe('defence facts', () => {
  // A keeps clean sheets in games 1-3, then leaks. B always concedes plenty.
  const rows = [m(1, 'A', 'B', 4, 0), m(2, 'B', 'A', 0, 3), m(3, 'A', 'B', 2, 0), m(4, 'B', 'A', 5, 1), m(5, 'A', 'B', 1, 3), m(6, 'B', 'A', 2, 2), m(7, 'A', 'B', 6, 4)]
  const f = computeFacts([season('1', 'finished', rows)], names)
  const g = (id) => f.find((x) => x.id === id)
  it('works out goals conceded a game and ranks the defences', () => {
    expect(g('def-gapg-A').big).toBe('2.0')
    expect(g('def-gapg-A').text).toContain('the tightest defence')
    expect(g('def-gapg-B').text).toContain('number 2 of 2')
  })
  it('counts clean sheets and the run of them', () => {
    expect(g('def-cs-A').big).toBe('3')
    expect(g('def-cs-B')).toBeUndefined()
    expect(g('def-cs-run').big).toBe('3')
    expect(g('def-cs-run').tag).toBe('A')
  })
  it('finds the stingiest 5-game stretch', () => {
    expect(g('def-stretch').big).toBe('8')
  })
  it('only names a weak spot when there are two different opponents to compare', () => {
    expect(g('def-stingy-A')).toBeUndefined() // A has only ever played B
    const three = computeFacts([season('1', 'finished', [m(1, 'A', 'B', 1, 0), m(2, 'B', 'A', 0, 1), m(3, 'A', 'C', 1, 6), m(4, 'C', 'A', 7, 0), m(5, 'A', 'D', 0, 0), m(6, 'D', 'A', 1, 1)])], names)
    expect(three.find((x) => x.id === 'def-stingy-A').text).toContain('B has scored only 0.0')
    expect(three.find((x) => x.id === 'def-leaky-A').text).toContain('weak spot is C')
  })
  it('keeps ids unique and parts filled', () => {
    expect(new Set(f.map((x) => x.id)).size).toBe(f.length)
    for (const x of f.filter((y) => y.kind === 'defence')) for (const k of ['id', 'big', 'label', 'text']) expect(x[k], `${x.id}.${k}`).toBeTruthy()
  })
})
