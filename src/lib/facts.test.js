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
