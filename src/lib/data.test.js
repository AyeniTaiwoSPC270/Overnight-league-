import { beforeEach, describe, expect, it } from 'vitest'
import { makeSupabaseStore } from './data.js'

// A stand-in for the Supabase client: tables are arrays, every read is logged, and answers stop at 1000 rows like the real one.
function fakeClient(db) {
  const reads = [], waits = {}
  const from = (table) => {
    let rows = null, range = [0, 999], one = null
    const q = {
      select() { return q }, order() { return q },
      eq(col, v) { if (col === 'season_id' || col === 'status' || col === 'match.season_id') one = [...(one || []), [col.replace('match.', ''), v]]; return q },
      limit(n) { range = [0, n - 1]; return q },
      range(a, b) { range = [a, Math.min(b, a + 999)]; return q },
      then(ok, bad) {
        reads.push(table)
        rows = structuredClone((db[table] || []).filter((r) => (one || []).every(([c, v]) => !(c in r) || r[c] === v)))
        const answer = { data: rows.slice(range[0], range[1] + 1), count: rows.length, error: null }
        return Promise.resolve(waits[table]?.shift()).then(() => answer).then(ok, bad)
      },
    }
    return q
  }
  return { from, reads, waits }
}

const pl = (id, name) => ({ id, name })
const season = (id, status) => ({ id, name: `Season ${id}`, status, created_at: id })
const makeDb = () => ({
  seasons: [season('2', 'live'), season('1', 'finished')],
  players: [pl('a', 'Ada'), pl('b', 'Bola')],
  entries: ['1', '2'].flatMap((s) => [{ id: `a${s}`, season_id: s, clubs: [], player: pl('a', 'Ada') }, { id: `b${s}`, season_id: s, clubs: [], player: pl('b', 'Bola') }]),
  matches: ['1', '2'].map((s) => ({ id: `m${s}`, season_id: s, match_no: 1, slot: 1, round: 1, cycle: 1, home_entry_id: `a${s}`, away_entry_id: `b${s}`, home_goals: 2, away_goals: 1, status: s === '1' ? 'final' : 'scheduled' })),
  slots: [{ season_id: '2', slot_no: 1 }], app_config: [], match_comments: [],
  predictions: [], submissions: [],
})

describe('Supabase store', () => {
  let db, sb, store
  beforeEach(() => { db = makeDb(); sb = fakeClient(db); store = makeSupabaseStore(sb) })

  it('loads the live season, then only what a change touched', async () => {
    const first = await store.load()
    expect(first.season.id).toBe('2'); expect(first.matches.map((m) => m.id)).toEqual(['m2'])
    expect(sb.reads.length).toBe(14)
    sb.reads.length = 0
    db.match_comments.push({ id: 'c1', match_id: 'm2', player_id: 'a', body: 'Easy', created_at: '1' })
    const next = await store.load(['match_comments'])
    expect(next.comments.map((c) => c.body)).toEqual(['Easy'])
    expect(next.matches).toEqual(first.matches) // the rest is kept
    expect(sb.reads.sort()).toEqual(['app_config', 'match_comments', 'seasons'])
  })
  it('reloads everything when the live season is a new one', async () => {
    await store.load()
    db.seasons = [season('3', 'live'), season('2', 'finished')]; db.matches.push({ ...db.matches[1], id: 'm3', season_id: '3' })
    const next = await store.load(['match_comments'])
    expect(next.season.id).toBe('3'); expect(next.matches.map((m) => m.id)).toEqual(['m3'])
  })
  it('a slow old answer never replaces a newer one', async () => {
    await store.load()
    let release; sb.waits.match_comments = [new Promise((r) => { release = r })]
    const slow = store.load(['match_comments']) // read before the comment existed, answered late
    await new Promise((r) => setTimeout(r, 0))
    db.match_comments.push({ id: 'c1', match_id: 'm2', player_id: 'a', body: 'New', created_at: '1' })
    expect((await store.load(['match_comments'])).comments.length).toBe(1)
    release()
    expect((await slow).comments.length).toBe(1)
  })
  it('the all-seasons history has every prediction, past 1000 rows', async () => {
    db.predictions = Array.from({ length: 1500 }, (_, i) => ({ id: i, player_id: 'a', match_id: 'm1', home_goals: 1, away_goals: 0, points: 1, match: { season_id: '1' } }))
    const history = await store.loadHistory()
    expect(history.find((h) => h.season.id === '1').predictions.length).toBe(1500)
  })
})
