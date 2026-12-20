// One place that loads the season, keeps it fresh and derives the numbers every page needs.
import { parseLiveDraw } from './draw.js'
import { collectGames } from './yearRecap.js'
import { allGames } from './matchStats.js'
import { computeRivalries } from './rivals.js'
import { computeElo, gamesOf, playerCards } from './elo.js'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { store, isDemo } from './data.js'
import { computeOdds, pastMatches } from './odds.js'
import { betBoard } from './bets.js'
import { computeTable, computeAwards, computeRatings, computeH2H, computeTitleRace, predictionLeaderboard } from './stats.js'

const Ctx = createContext(null)
export const useLeague = () => useContext(Ctx)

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

  const refresh = useCallback(async () => {
    try { setData(await store.load()); setError(null) } catch (e) { setError(e.message) }
  }, [])

  useEffect(() => {
    refresh()
    // Debounce bursts of realtime events into a single reload.
    const off = store.subscribe(() => { clearTimeout(timer.current); timer.current = setTimeout(refresh, 300) })
    return () => { clearTimeout(timer.current); off() }
  }, [refresh])

  useEffect(() => {
    let on = true
    const poll = () => { if (document.visibilityState === 'visible') store.loadLiveDraw().then((d) => { if (on) setLiveDrawState((cur) => (JSON.stringify(cur) === JSON.stringify(d) ? cur : d)) }).catch(() => {}) }
    poll(); const t = setInterval(poll, 4000)
    return () => { on = false; clearInterval(t) }
  }, [])

  useEffect(() => { if (data) store.loadHistory().then(setHistory).catch((e) => setHistoryError(e.message)) }, [data])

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

  // Wrap an action so the page refreshes after it succeeds.
  const act = useCallback((fn) => async (...a) => { const r = await fn(...a); await refresh(); return r }, [refresh])

  const value = useMemo(() => ({
    data, error, isDemo, refresh, history, historyError, liveDraw,
    setLiveDraw: (d) => store.setLiveDraw(d, adminPin).then(() => setLiveDrawState(d ? parseLiveDraw(d) : null)), ...(derived || {}), adminPin,
    unlockAdmin: async (pin) => { await store.verifyAdmin(pin); setAdminPin(pin) },
    lockAdmin: () => setAdminPin(null),
    actions: {
      submitScore: act(store.submitScore), approve: act(store.approve), editApprove: act(store.editApprove),
      reject: act(store.reject), setResult: act(store.setResult), clearResult: act(store.clearResult),
      forfeit: act(store.forfeit), setCups: act(store.setCups), setYearsReleased: act(store.setYearsReleased), setConfig: act(store.setConfig), setSlotDeadline: act(store.setSlotDeadline),
      resetPin: act(store.resetPin), renamePlayer: act(store.renamePlayer), setClubs: act(store.setClubs),
      setSlotStarted: act(store.setSlotStarted), submitPrediction: act(store.submitPrediction), setTitlePick: act(store.setTitlePick), placeBet: act(store.placeBet), publishOdds: act(store.publishOdds),
      addPlayer: act(store.addPlayer), addSlot: act(store.addSlot), addCycle: act(store.addCycle), removeSlot: act(store.removeSlot), finishSeason: act(store.finishSeason), deleteSeason: act(store.deleteSeason), createSeason: act(store.createSeason),
      friendlySubmit: act(store.friendlySubmit), friendlyEdit: act(store.friendlyEdit), friendlyDelete: act(store.friendlyDelete),
      uploadHighlight: store.uploadHighlight, readHighlights: store.readHighlights,
      postComment: act(store.postComment), deleteComment: act(store.deleteComment), adminDeleteComment: act(store.adminDeleteComment),
      challengeCreate: act(store.challengeCreate), challengeRespond: act(store.challengeRespond), challengeCancel: act(store.challengeCancel),
      challengeComplete: act(store.challengeComplete), adminDeleteChallenge: act(store.adminDeleteChallenge),
      pushSubscribe: act(store.pushSubscribe), pushUnsubscribe: act(store.pushUnsubscribe), pushStatus: store.pushStatus,
      adminAudit: store.adminAudit, myPredictions: store.myPredictions, adminPredictions: store.adminPredictions,
    },
  }), [data, error, derived, history, historyError, adminPin, refresh, act])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Every season's finished matches (for Seasons, All-time, Hall of fame). Shared with the provider so it is fetched once. */
export function useHistory() {
  const { history, historyError } = useLeague()
  return { history, error: historyError }
}
