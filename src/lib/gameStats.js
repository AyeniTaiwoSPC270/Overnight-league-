// Leaderboards and awards built from the goal times and match stats that highlight screenshots carry.
// Takes league games shaped like `allGames()` output ({home, away, hg, ag, stats, ...}). Games without stats are
// skipped, so a season with no screenshots simply has empty boards rather than wrong ones.
import { STAT_LABELS, gameStory, statsMatchScore } from './highlights.js'

export const withStats = (games) => games.filter((g) => g.stats && statsMatchScore(g.stats, g.hg, g.ag))
const sides = (g) => [{ id: g.home, key: 'home', gf: g.hg, ga: g.ag }, { id: g.away, key: 'away', gf: g.ag, ga: g.hg }]

/** Per player: how many games had a timeline, bottles, comebacks, quickest goal, late goals scored and let in. */
export function storyBoard(games) {
  const rows = new Map()
  const row = (id) => { if (!rows.has(id)) rows.set(id, { id, games: 0, bottled: 0, lostLead: 0, comebacks: 0, wonFromBehind: 0, bigComeback: 0, quickest: null, lateFor: 0, lateAgainst: 0, firstScorer: 0 }); return rows.get(id) }
  for (const g of games) {
    const story = gameStory(g.stats, g.hg, g.ag)
    if (!story) continue
    for (const s of sides(g)) {
      const r = row(s.id), st = story[s.key]
      r.games++
      if (st.bottled) r.bottled++
      if (st.lostLead) r.lostLead++
      if (st.cameBack) r.comebacks++
      if (st.wonFromBehind) r.wonFromBehind++
      if (st.wonFromBehind && st.maxDeficit >= 2) r.bigComeback++
      if (story.first.side === s.key) r.firstScorer++
      for (const goal of story.tl) {
        const mine = goal.side === s.key
        if (mine && (r.quickest === null || goal.minute < r.quickest.minute)) r.quickest = { minute: goal.minute, against: s.key === 'home' ? g.away : g.home, game: g }
        if (goal.minute >= 85) { if (mine) r.lateFor++; else r.lateAgainst++ }
      }
    }
  }
  return [...rows.values()]
}

/** The fastest goals in the league, quickest first. */
export function quickestGoals(games, n = 5) {
  const out = []
  for (const g of games) for (const goal of gameStory(g.stats, g.hg, g.ag)?.tl || []) out.push({ minute: goal.minute, scorer: goal.side === 'home' ? g.home : g.away, against: goal.side === 'home' ? g.away : g.home, player: goal.player, game: g })
  return out.sort((a, b) => a.minute - b.minute).slice(0, n)
}

/** Per player match-stat totals and per-game averages for each stat the screenshots showed. */
export function statBoard(games) {
  const rows = new Map()
  for (const g of games) for (const s of sides(g)) {
    const mine = g.stats[s.key] || {}
    if (!rows.has(s.id)) rows.set(s.id, { id: s.id, games: 0, totals: {}, counts: {} })
    const r = rows.get(s.id); r.games++
    for (const [k, v] of Object.entries(mine)) { r.totals[k] = (r.totals[k] || 0) + v; r.counts[k] = (r.counts[k] || 0) + 1 }
  }
  return [...rows.values()].map((r) => ({ ...r, avg: Object.fromEntries(Object.keys(r.totals).map((k) => [k, r.totals[k] / r.counts[k]])) }))
}

/** Best player for one stat (by per-game average), needing at least `min` games so one lucky match is not a record. */
export function leaderFor(board, key, { min = 3, low = false } = {}) {
  const eligible = board.filter((r) => r.counts[key] >= min)
  return eligible.sort((a, b) => (low ? a.avg[key] - b.avg[key] : b.avg[key] - a.avg[key]))[0] || null
}

/** Headline awards for the Stats page: [{title, id, value}] with only the ones that have data. */
export function statAwards(games) {
  const good = withStats(games)
  const story = storyBoard(good), board = statBoard(good)
  const top = (arr, f) => arr.filter((r) => f(r) > 0).sort((a, b) => f(b) - f(a))[0]
  const out = []
  const q = quickestGoals(good, 1)[0]
  if (q) out.push({ title: 'Quickest goal', id: q.scorer, value: `${q.minute}'` })
  const bot = top(story, (r) => r.bottled)
  if (bot) out.push({ title: 'Bottler', id: bot.id, value: `${bot.bottled} blown lead${bot.bottled === 1 ? '' : 's'}` })
  const cb = top(story, (r) => r.wonFromBehind)
  if (cb) out.push({ title: 'Comeback king', id: cb.id, value: `${cb.wonFromBehind} win${cb.wonFromBehind === 1 ? '' : 's'} from behind` })
  const late = top(story, (r) => r.lateFor)
  if (late) out.push({ title: 'Late show', id: late.id, value: `${late.lateFor} goal${late.lateFor === 1 ? '' : 's'} after 85'` })
  const sad = top(story, (r) => r.lateAgainst)
  if (sad) out.push({ title: 'Cries late', id: sad.id, value: `${sad.lateAgainst} conceded after 85'` })
  for (const [key, title] of [['shots', 'Trigger happy'], ['tackles', 'Tackling machine'], ['dribbles', 'Dribble king'], ['passes', 'Passing master'], ['possession', 'Ball hog']]) {
    const l = leaderFor(board, key)
    if (l) out.push({ title, id: l.id, value: `${l.avg[key].toFixed(['possession', 'passes'].includes(key) ? 0 : 1)}${key === 'possession' ? '%' : ''} ${STAT_LABELS[key].toLowerCase()} a game` })
  }
  return out
}
