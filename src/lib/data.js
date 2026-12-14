// Data layer. Two interchangeable backends with the same shape:
//   - supabaseStore: the real thing (reads tables, writes through RPC functions that check PINs)
//   - demoStore:     fake data in the browser so the site runs before Supabase is set up
//
// Snapshot shape used by every page:
//   { season: {id,name}, players: [{id,name,entryId,clubs:[c1,c2]}],
//     matches: [{id,no,slot,round,cycle,home,away,homeEntry,awayEntry,hg,ag,homeClub,awayClub,status,approvedAt}],
//     submissions: [{id,matchId,hg,ag,homeClub,awayClub,by,createdAt}]   (pending only)
//     slots: [{slot,startedAt}] }
// home/away are PLAYER ids. Every action throws Error(message) on failure.

import { createClient } from '@supabase/supabase-js'
import { season2Fixtures } from './fixtures.js'

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isDemo = !URL || !KEY

// ---------------------------------------------------------------- Supabase
function makeSupabaseStore() {
  const sb = createClient(URL, KEY)

  // Every RPC returns { ok, error }. We turn a failure into a thrown Error.
  const rpc = async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args)
    if (error) throw new Error(error.message)
    if (!data?.ok) throw new Error(data?.error || 'Something went wrong')
    return data
  }
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }

  return {
    async load() {
      const [season] = must(await sb.from('seasons').select('id,name').eq('status', 'live').order('created_at', { ascending: false }).limit(1))
      if (!season) throw new Error('No live season found. Did you run seed.sql?')
      const [entries, matches, subs, slots] = await Promise.all([
        sb.from('entries').select('id,club_1,club_2,player:players(id,name)').eq('season_id', season.id).then(must),
        sb.from('matches').select('*').eq('season_id', season.id).order('match_no').then(must),
        sb.from('submissions').select('*, match:matches!inner(season_id)').eq('match.season_id', season.id).eq('status', 'pending').then(must),
        sb.from('slots').select('slot_no,started_at').eq('season_id', season.id).order('slot_no').then(must),
      ])
      const byEntry = new Map(entries.map((e) => [e.id, e.player.id]))
      return {
        season,
        players: entries.map((e) => ({ id: e.player.id, name: e.player.name, entryId: e.id, clubs: [e.club_1, e.club_2].filter(Boolean) }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
        matches: matches.map((m) => ({
          id: m.id, no: m.match_no, slot: m.slot, round: m.round, cycle: m.cycle,
          home: byEntry.get(m.home_entry_id), away: byEntry.get(m.away_entry_id),
          homeEntry: m.home_entry_id, awayEntry: m.away_entry_id,
          hg: m.home_goals, ag: m.away_goals, homeClub: m.home_club, awayClub: m.away_club,
          status: m.status, approvedAt: m.approved_at,
        })),
        submissions: subs.map((s) => ({ id: s.id, matchId: s.match_id, hg: s.home_goals, ag: s.away_goals, homeClub: s.home_club, awayClub: s.away_club, by: s.submitted_by, createdAt: s.created_at })),
        slots: slots.map((s) => ({ slot: s.slot_no, startedAt: s.started_at })),
      }
    },
    // Live updates: any change to results, submissions or slots triggers a reload.
    subscribe(onChange) {
      const ch = sb.channel('league')
      for (const table of ['matches', 'submissions', 'slots']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, onChange)
      ch.subscribe()
      return () => sb.removeChannel(ch)
    },
    verifyAdmin: (pin) => rpc('verify_admin', { p_pin: pin }),
    submitScore: (a) => rpc('submit_score', { p_match: a.matchId, p_player: a.playerId, p_pin: a.pin, p_hg: a.hg, p_ag: a.ag, p_home_club: a.homeClub || null, p_away_club: a.awayClub || null }),
    approve: (id, pin) => rpc('approve_submission', { p_sub: id, p_admin_pin: pin }),
    editApprove: (id, pin, r) => rpc('edit_and_approve', { p_sub: id, p_admin_pin: pin, p_hg: r.hg, p_ag: r.ag, p_home_club: r.homeClub || null, p_away_club: r.awayClub || null }),
    reject: (id, pin) => rpc('reject_submission', { p_sub: id, p_admin_pin: pin }),
    setResult: (matchId, pin, r) => rpc('admin_set_result', { p_match: matchId, p_admin_pin: pin, p_hg: r.hg, p_ag: r.ag, p_home_club: r.homeClub || null, p_away_club: r.awayClub || null }),
    clearResult: (matchId, pin) => rpc('clear_result', { p_match: matchId, p_admin_pin: pin }),
    resetPin: (playerId, newPin, pin) => rpc('reset_pin', { p_player: playerId, p_new_pin: newPin, p_admin_pin: pin }),
    renamePlayer: (playerId, name, pin) => rpc('rename_player', { p_player: playerId, p_name: name, p_admin_pin: pin }),
    setClubs: (entryId, c1, c2, pin) => rpc('set_clubs', { p_entry: entryId, p_club_1: c1, p_club_2: c2, p_admin_pin: pin }),
    setSlotStarted: (seasonId, slot, started, pin) => rpc('set_slot_started', { p_season: seasonId, p_slot: slot, p_started: started, p_admin_pin: pin }),
  }
}

// ---------------------------------------------------------------- Demo
// Admin PIN 1234, every player PIN 1111. Plain strings are fine here: it is fake data in your own browser.
function makeDemoStore() {
  const listeners = new Set()
  const KEY_LS = 'overnight-league-demo-v1'
  const ADMIN_PIN = '1234', PLAYER_PIN = '1111'

  const seed = () => {
    const players = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i + 1}`, name: `Player ${i + 1}`, entryId: `e${i + 1}`,
      clubs: [`Club ${i + 1}A`, `Club ${i + 1}B`],
    }))
    let seedN = 7
    const rnd = () => { seedN = (seedN * 48271) % 2147483647; return seedN / 2147483647 }
    const goals = () => { const r = rnd(); return r < 0.25 ? 0 : r < 0.55 ? 1 : r < 0.8 ? 2 : r < 0.93 ? 3 : 4 }
    const matches = season2Fixtures().map((f) => {
      const played = f.slot <= 6
      return {
        id: `m${f.matchNo}`, no: f.matchNo, slot: f.slot, round: f.round, cycle: f.cycle,
        home: `p${f.home}`, away: `p${f.away}`, homeEntry: `e${f.home}`, awayEntry: `e${f.away}`,
        hg: played ? goals() : null, ag: played ? goals() : null,
        homeClub: played ? `Club ${f.home}A` : null, awayClub: played ? `Club ${f.away}B` : null,
        status: played ? 'final' : 'scheduled', approvedAt: played ? new Date(2026, 11, f.slot).toISOString() : null,
      }
    })
    return {
      season: { id: 'demo', name: 'Season 2' }, players, matches,
      submissions: [{ id: 's1', matchId: 'm25', hg: 2, ag: 1, homeClub: 'Club 1A', awayClub: 'Club 5B', by: 'p1', createdAt: new Date().toISOString() }],
      slots: Array.from({ length: 14 }, (_, i) => ({ slot: i + 1, startedAt: i < 6 ? new Date(2026, 11, i + 1).toISOString() : null })),
    }
  }
  let state
  try { state = JSON.parse(localStorage.getItem(KEY_LS)) } catch { /* fall through */ }
  state = state || seed()
  const save = () => { try { localStorage.setItem(KEY_LS, JSON.stringify(state)) } catch { /* private mode */ } listeners.forEach((f) => f()) }
  const adminOk = (pin) => { if (pin !== ADMIN_PIN) throw new Error('Wrong PIN') }
  const match = (id) => state.matches.find((m) => m.id === id)
  const finalize = (id, r) => Object.assign(match(id), { hg: r.hg, ag: r.ag, homeClub: r.homeClub || null, awayClub: r.awayClub || null, status: 'final', approvedAt: new Date().toISOString() })
  const dropPending = (matchId) => { state.submissions = state.submissions.filter((s) => s.matchId !== matchId) }

  return {
    async load() { return structuredClone(state) },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    async verifyAdmin(pin) { adminOk(pin); return { ok: true } },
    async submitScore(a) {
      if (a.pin !== PLAYER_PIN) throw new Error('Wrong PIN')
      const m = match(a.matchId)
      if (!m) throw new Error('Match not found')
      if (m.status === 'final') throw new Error('This match already has an approved result. Ask the admin to correct it.')
      if (![m.home, m.away].includes(a.playerId)) throw new Error('You can only submit a score for a match you play in.')
      dropPending(m.id)
      state.submissions.push({ id: `s${Date.now()}`, matchId: m.id, hg: a.hg, ag: a.ag, homeClub: a.homeClub || null, awayClub: a.awayClub || null, by: a.playerId, createdAt: new Date().toISOString() })
      save(); return { ok: true }
    },
    async approve(id, pin) { adminOk(pin); const s = state.submissions.find((x) => x.id === id); if (!s) throw new Error('No longer pending'); finalize(s.matchId, s); dropPending(s.matchId); save(); return { ok: true } },
    async editApprove(id, pin, r) { adminOk(pin); const s = state.submissions.find((x) => x.id === id); if (!s) throw new Error('No longer pending'); finalize(s.matchId, r); dropPending(s.matchId); save(); return { ok: true } },
    async reject(id, pin) { adminOk(pin); state.submissions = state.submissions.filter((x) => x.id !== id); save(); return { ok: true } },
    async setResult(matchId, pin, r) { adminOk(pin); finalize(matchId, r); dropPending(matchId); save(); return { ok: true } },
    async clearResult(matchId, pin) { adminOk(pin); Object.assign(match(matchId), { hg: null, ag: null, homeClub: null, awayClub: null, status: 'scheduled', approvedAt: null }); save(); return { ok: true } },
    async resetPin(_p, newPin, pin) { adminOk(pin); if (!/^\d{4,6}$/.test(newPin)) throw new Error('A PIN is 4 to 6 digits.'); return { ok: true } },
    async renamePlayer(id, name, pin) { adminOk(pin); if (!name.trim()) throw new Error('Name must be 1 to 30 characters.'); state.players.find((p) => p.id === id).name = name.trim(); save(); return { ok: true } },
    async setClubs(entryId, c1, c2, pin) { adminOk(pin); state.players.find((p) => p.entryId === entryId).clubs = [c1, c2].map((c) => c?.trim()).filter(Boolean); save(); return { ok: true } },
    async setSlotStarted(_s, slot, started, pin) { adminOk(pin); state.slots.find((s) => s.slot === slot).startedAt = started ? new Date().toISOString() : null; save(); return { ok: true } },
  }
}

export const store = isDemo ? makeDemoStore() : makeSupabaseStore()
