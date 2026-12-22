// One place that loads the season, keeps it fresh and derives the numbers every page needs.
import { parseLiveDraw } from './draw.js'
import { collectGames } from './yearRecap.js'
import { allGames } from './matchStats.js'
import { computeRivalries } from './rivals.js'
import { computeElo, gamesOf, playerCards } from './elo.js'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { store, isDemo } from './data.js'
import { historyKey } from './refresh.js'
import { computeOdds, pastMatches } from './odds.js'
import { betBoard } from './bets.js'
import { computeTable, computeAwards, computeRatings, computeH2H, computeTitleRace, predictionLeaderboard } from './stats.js'

const Ctx = createContext(null)
export const useLeague = () => useContext(Ctx)

// Who is using this phone. One sign-in for every page that asks for a name and PIN. The name is remembered on the
// device; the PIN never is, it lives only in this tab's memory. Kept apart from the league context, so typing a PIN
// does not redraw the whole page.
const Me = createContext(null)
export const useMe = () => useContext(Me)
const WHO_KEY = 'overnight-who'
const WRONG_PIN = /^wrong pin/i
const FULL_RELOAD_AFTER = 2 * 60 * 1000

export function LeagueProvider({ children }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  // Every season's finished games: feeds the odds, head-to-head, form and career stats. Loaded once per change of the live season.
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState(null)
  // Admin PIN lives only in memory for this tab. It is never written to storage.
  const [adminPin, setAdminPin] = useState(null)
  const timer = useRef(null)
  // The draw being run right now, if any. Polled lightly (one small read) so players see it start without reloading.
  const [liveDraw, setLiveDrawState] = useState(null)

  // tables: reload only what a change to these can affect; nothing given reloads everything.
  const lastFull = useRef(0)
  const refresh = useCallback(async (tables) => {
    if (!tables) lastFull.current = Date.now()
    try { setData(await store.load(tables)); setError(null) } catch (e) { setError(e.message) }
  }, [])

  useEffect(() => {
    refresh()
    // Debounce bursts of realtime events into a single reload of the tables they touched.
    let changed = new Set()
    const off = store.subscribe((table) => {
      if (changed) { if (table) changed.add(table); else changed = null } // null: something needs a full reload
      clearTimeout(timer.current)
      timer.current = setTimeout(() => { const t = changed && [...changed]; changed = new Set(); refresh(t) }, 300)
    })
    // A phone that slept misses live events, and names or clubs never send any: catch up when it is picked up again.
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - lastFull.current > FULL_RELOAD_AFTER) refresh() }
    document.addEventListener('visibilitychange', back)
    return () => { clearTimeout(timer.current); document.removeEventListener('visibilitychange', back); off() }
  }, [refresh])

  useEffect(() => {
    let on = true
    const poll = () => { if (document.visibilityState === 'visible') store.loadLiveDraw().then((d) => { if (on) setLiveDrawState((cur) => (JSON.stringify(cur) === JSON.stringify(d) ? cur : d)) }).catch(() => {}) }
    poll(); const t = setInterval(poll, 4000)
    return () => { on = false; clearInterval(t) }
  }, [])

  // Past seasons only change when a result, a season or a name does. After a failure the next change tries again.
  const historyOf = useMemo(() => (data ? historyKey(data) : null), [data])
  const retry = historyError ? data : null
  useEffect(() => {
    if (!historyOf) return undefined
    let on = true
    store.loadHistory().then((h) => { if (on) { setHistory(h); setHistoryError(null) } }).catch((e) => { if (on) setHistoryError(e.message) })
    return () => { on = false }
  }, [historyOf, retry])

  const derived = useMemo(() => {
    if (!data) return null
    const finals = data.matches.filter((m) => m.status === 'final')
    const players = data.players
    const table = computeTable(players, finals)
    const pastForOdds = pastMatches(history, data.season.id)
    return {
      pastForOdds,
      finals, table,
      ratings: computeRatings(players, finals),
      awards: computeAwards(players, finals),
      h2h: computeH2H(players, finals),
      titleRace: computeTitleRace(table, data.matches),
      predictionBoard: predictionLeaderboard(players, data.predictions),
      // Odds for every game (played games show the price they had on the day) and the fake-coin leaderboard.
      oddsFor: (() => {
        const o = computeOdds(players, data.matches, pastForOdds)
        // An unplayed game shows the price the admin published, because that is the one a bet is placed at.
        for (const x of data.odds || []) if (data.matches.find((m) => m.id === x.matchId)?.status !== 'final') o.set(x.matchId, x)
        return o
      })(),
      matchById: new Map(data.matches.map((m) => [m.id, m])),
      betBoard: betBoard(players, data.slips || [], new Map(data.matches.map((m) => [m.id, m]))),
      nameOf: (id) => players.find((p) => p.id === id)?.name ?? '?',
      pendingByMatch: new Map(data.submissions.map((s) => [s.matchId, s])),
      // Every pair that has met enough times, hottest first (null until the history has loaded).
      // Every real game (league and friendlies) dated, for the yearly recap.
      yearGames: history ? collectGames(history, data.friendlies) : null,
      rivalries: history ? computeRivalries(allGames(history)) : null,
      // All-time power ranking (Elo) and the FIFA-style card of every player, across every season.
      power: history ? (() => {
        const rows = computeElo(history)
        return { rows, cards: playerCards(rows, new Map(rows.map((r) => [r.id, gamesOf(history, r.id)]))) }
      })() : null,
    }
  }, [data, history])

  // Wrap an action so the page refreshes after it succeeds. With a list of tables, only those are read again.
  const act = useCallback((fn, tables) => async (...a) => { const r = await fn(...a); await refresh(tables); return r }, [refresh])

  const [who, setWhoState] = useState(() => { try { return localStorage.getItem(WHO_KEY) || '' } catch { return '' } })
  const [pin, setPin] = useState('')
  const [signedIn, setSignedIn] = useState(false) // the PIN has been accepted at least once
  const me = useMemo(() => {
    const typePin = (p) => { setPin(p); setSignedIn(false) }
    return {
      who, pin, signedIn, setPin: typePin,
      // Someone else picked up the phone: the last player's PIN must not carry over to them.
      setWho: (id) => { if (id !== who) typePin(''); setWhoState(id); try { localStorage.setItem(WHO_KEY, id) } catch { /* private mode */ } },
      signIn: async () => { try { await store.verifyPlayer(who, pin); setSignedIn(true) } catch (e) { if (WRONG_PIN.test(e.message)) typePin(''); throw e } },
    }
  }, [who, pin, signedIn])

  // An action a player proves with their PIN: accepted means signed in everywhere, refused means type it again.
  const mine = useCallback((fn, tables) => async (a) => {
    let r
    try { r = await fn(a) } catch (e) { if (WRONG_PIN.test(e.message)) { setPin(''); setSignedIn(false) } throw e }
    setSignedIn(true)
    if (tables) await refresh(tables)
    return r
  }, [refresh])
  // The same for a list, one after another with a single reload at the end. onDone(item) runs as each one is saved, so
  // if one is refused the page knows exactly which ones already went through.
  const mineEach = useCallback((fn, tables) => async (list, onDone) => {
    const one = mine(fn)
    let saved = 0
    try { for (const a of list) { await one(a); saved++; onDone?.(a) } } finally { if (saved) await refresh(tables) }
  }, [mine, refresh])

  const value = useMemo(() => ({
    data, error, isDemo, refresh, history, historyError, liveDraw,
    setLiveDraw: (d) => store.setLiveDraw(d, adminPin).then(() => setLiveDrawState(d ? parseLiveDraw(d) : null)), ...(derived || {}), adminPin,
    unlockAdmin: async (pin) => { await store.verifyAdmin(pin); setAdminPin(pin) },
    lockAdmin: () => setAdminPin(null),
    actions: {
      submitScore: mine(store.submitScore, ['matches', 'submissions']), approve: act(store.approve), editApprove: act(store.editApprove),
      reject: act(store.reject), setResult: act(store.setResult), clearResult: act(store.clearResult),
      forfeit: act(store.forfeit), setCups: act(store.setCups), setYearsReleased: act(store.setYearsReleased), setConfig: act(store.setConfig), setSlotDeadline: act(store.setSlotDeadline),
      resetPin: act(store.resetPin), renamePlayer: act(store.renamePlayer), setClubs: act(store.setClubs), setSlotStarted: act(store.setSlotStarted), publishOdds: act(store.publishOdds),
      submitPredictions: mineEach(store.submitPrediction, ['predictions']), setTitlePick: mine(store.setTitlePick, ['title_picks']), placeBets: mineEach(store.placeBet, ['bet_slips']),
      addPlayer: act(store.addPlayer), addSlot: act(store.addSlot), addCycle: act(store.addCycle), removeSlot: act(store.removeSlot), finishSeason: act(store.finishSeason), deleteSeason: act(store.deleteSeason), createSeason: act(store.createSeason),
      friendlySubmit: mine(store.friendlySubmit, ['friendlies']), friendlyEdit: act(store.friendlyEdit, ['friendlies']), friendlyDelete: act(store.friendlyDelete, ['friendlies']),
      uploadHighlight: store.uploadHighlight, readHighlights: store.readHighlights,
      postComment: mine(store.postComment, ['match_comments']), deleteComment: mine(store.deleteComment, ['match_comments']), adminDeleteComment: act(store.adminDeleteComment, ['match_comments']),
      challengeCreate: mine(store.challengeCreate, ['challenges']), challengeRespond: mine(store.challengeRespond, ['challenges']), challengeCancel: mine(store.challengeCancel, ['challenges']),
      challengeComplete: mine(store.challengeComplete, ['challenges', 'friendlies']), adminDeleteChallenge: act(store.adminDeleteChallenge, ['challenges']),
      pushSubscribe: mine(store.pushSubscribe), pushUnsubscribe: mine(store.pushUnsubscribe), pushStatus: store.pushStatus,
      adminAudit: store.adminAudit, myPredictions: store.myPredictions, adminPredictions: store.adminPredictions,
    },
  }), [data, error, derived, history, historyError, liveDraw, adminPin, refresh, act, mine, mineEach])

  return <Ctx.Provider value={value}><Me.Provider value={me}>{children}</Me.Provider></Ctx.Provider>
}

/** Every season's finished matches (for Seasons, All-time, Hall of fame). Shared with the provider so it is fetched once. */
export function useHistory() {
  const { history, historyError } = useLeague()
  return { history, error: historyError }
}
