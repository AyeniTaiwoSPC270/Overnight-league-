import { describe, expect, it } from 'vitest'
import { allRows } from './paging.js'

// Answers like Supabase: never more than `cap` rows, plus the true total.
const server = (total, cap = 1000) => {
  const all = Array.from({ length: total }, (_, i) => i)
  const calls = []
  return { calls, query: () => ({ range: async (a, b) => { calls.push([a, b]); return { data: all.slice(a, Math.min(b + 1, a + cap)), count: total, error: null } } }) }
}

describe('allRows', () => {
  it('reads past the 1000 row limit', async () => {
    const s = server(2345)
    expect(await allRows(s.query)).toEqual(Array.from({ length: 2345 }, (_, i) => i))
    expect(s.calls.length).toBe(3)
  })
  it('asks only once when everything fits', async () => {
    for (const n of [0, 1, 1000]) { const s = server(n); expect((await allRows(s.query)).length).toBe(n); expect(s.calls.length).toBe(1) }
  })
  it('still gets every row when the project limit is lower than a page', async () => {
    expect((await allRows(server(950, 200).query)).length).toBe(950)
  })
  it('passes an error on', async () => {
    await expect(allRows(() => ({ range: async () => ({ data: null, count: null, error: { message: 'nope' } }) }))).rejects.toThrow('nope')
  })
})
