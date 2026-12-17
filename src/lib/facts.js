// "Did you know" facts, found automatically in every finished game of every season.
// Pure: give it the history from store.loadHistory() and a name lookup, get back a list of facts to share.
// Each fact is { id, kind, big, label, text } - `big` is the headline number, `label` says what it counts,
// `text` is the sentence. A fact is left out when the data cannot back it, so nothing is ever invented.
import { allGames, headToHead, playerGames } from './matchStats.js'
import { computeTable } from './stats.js'

export const FACT_KINDS = { record: 'Records', h2h: 'Head-to-head', seasons: 'Season v season', banter: 'Banter' }

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const scoreOf = (g) => `${g.hg}–${g.ag}`

/** Longest run of games (oldest first) for which `test` holds. Returns { n, from, to } or null. */
function longestRun(log, test) {
  let best = null, cur = 0
  log.forEach((g, i) => {
    cur = test(g) ? cur + 1 : 0
    if (cur > 0 && (!best || cur > best.n)) best = { n: cur, from: log[i - cur + 1], to: g }
  })
  return best
}

export function computeFacts(history, name) {
  const games = allGames(history)
  if (!games.length) return []
  const facts = []
  const add = (kind, id, big, label, text) => facts.push({ id, kind, big: String(big), label, text })
  const where = (g) => `${g.seasonName}, match ${g.no}`

  // ---- Records
  const goals = games.reduce((t, g) => t + g.hg + g.ag, 0)
  add('record', 'rec-goals', goals.toLocaleString('en'), 'goals scored', `${goals.toLocaleString('en')} goals in ${plural(games.length, 'game')} across ${plural(history.length, 'season')}: ${(goals / games.length).toFixed(1)} a game.`)
  const wild = games.reduce((m, g) => (g.hg + g.ag > (m ? m.hg + m.ag : -1) ? g : m), null)
  add('record', 'rec-wildest', wild.hg + wild.ag, 'goals in one game', `${name(wild.home)} ${scoreOf(wild)} ${name(wild.away)} is the highest-scoring game ever (${where(wild)}).`)
  const rout = games.reduce((m, g) => (Math.abs(g.hg - g.ag) > (m ? Math.abs(m.hg - m.ag) : -1) ? g : m), null)
  if (rout.hg !== rout.ag) {
    const homeWon = rout.hg > rout.ag
    add('record', 'rec-biggest-win', scoreOf(rout), 'the biggest win', `${name(homeWon ? rout.home : rout.away)} beat ${name(homeWon ? rout.away : rout.home)} ${homeWon ? scoreOf(rout) : `${rout.ag}–${rout.hg}`} (${where(rout)}). Nobody has won by more.`)
  }
  const ids = [...new Set(games.flatMap((g) => [g.home, g.away]))]
  const logs = new Map(ids.map((id) => [id, playerGames(games, id)]))
  const streak = (test) => ids.map((id) => ({ id, run: longestRun(logs.get(id), test) })).filter((x) => x.run).sort((a, b) => b.run.n - a.run.n)[0]
  const wins = streak((g) => g.res === 'W')
  if (wins && wins.run.n >= 3) add('record', 'rec-win-streak', wins.run.n, 'wins in a row', `${name(wins.id)} won ${wins.run.n} in a row, from ${where(wins.run.from)} to ${where(wins.run.to)}.`)
  const unbeaten = streak((g) => g.res !== 'L')
  if (unbeaten && unbeaten.run.n >= 4) add('record', 'rec-unbeaten', unbeaten.run.n, 'games unbeaten', `${name(unbeaten.id)} went ${unbeaten.run.n} games without losing, the longest unbeaten run on record.`)
  const clean = ids.map((id) => ({ id, n: logs.get(id).filter((g) => g.ga === 0).length })).sort((a, b) => b.n - a.n)[0]
  if (clean && clean.n >= 3) add('record', 'rec-clean', clean.n, 'clean sheets', `${name(clean.id)} has kept ${plural(clean.n, 'clean sheet')}, more than anyone else.`)
  const draws = games.filter((g) => g.hg === g.ag).length
  add('record', 'rec-draws', `${Math.round((draws / games.length) * 100)}%`, 'of games drawn', `Only ${draws} of ${games.length} games ended level. This league does not do draws.`)

  // ---- Head-to-head quirks: every pair once, from the first player's side
  const pairs = []
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const h = headToHead(games, ids[i], ids[j])
    if (h.mp) pairs.push({ a: ids[i], b: ids[j], h })
  }
  const oneSided = pairs.filter((p) => (p.h.w === 0 || p.h.l === 0) && p.h.d === 0 && p.h.mp >= 4)
    .map((p) => (p.h.l === 0 ? { win: p.a, lose: p.b, n: p.h.w, gf: p.h.gf, ga: p.h.ga } : { win: p.b, lose: p.a, n: p.h.l, gf: p.h.ga, ga: p.h.gf }))
    .sort((x, y) => y.n - x.n || (y.gf - y.ga) - (x.gf - x.ga))[0]
  if (oneSided) add('h2h', 'h2h-never-beaten', `${oneSided.n}–0`, 'and never a draw', `${name(oneSided.lose)} has never taken a point off ${name(oneSided.win)}: ${plural(oneSided.n, 'meeting')}, ${plural(oneSided.n, 'win')} for ${name(oneSided.win)}, goals ${oneSided.gf}–${oneSided.ga}.`)
  const noDraw = pairs.filter((p) => p.h.d === 0 && p.h.mp >= 5).sort((x, y) => y.h.mp - x.h.mp)[0]
  if (noDraw) add('h2h', 'h2h-no-draw', noDraw.h.mp, 'meetings, no draws', `${name(noDraw.a)} and ${name(noDraw.b)} have met ${noDraw.h.mp} times and never drawn. Somebody always wins.`)
  const drawn = pairs.filter((p) => p.h.d >= 2).sort((x, y) => y.h.d - x.h.d)[0]
  if (drawn) add('h2h', 'h2h-draws', drawn.h.d, 'draws', `${name(drawn.a)} v ${name(drawn.b)} has ended level ${plural(drawn.h.d, 'time')} in ${drawn.h.mp} meetings, more than any other pair.`)
  const wildPair = pairs.filter((p) => p.h.mp >= 3).sort((x, y) => y.h.avgTotal - x.h.avgTotal)[0]
  if (wildPair) add('h2h', 'h2h-goals', wildPair.h.avgTotal.toFixed(1), 'goals a game', `${name(wildPair.a)} v ${name(wildPair.b)} is the most explosive fixture: ${wildPair.h.avgTotal.toFixed(1)} goals a game over ${wildPair.h.mp} meetings.`)
  const grudge = pairs.filter((p) => p.h.mp >= 4).sort((x, y) => y.h.mp - x.h.mp)[0]
  if (grudge) add('h2h', 'h2h-most-played', grudge.h.mp, 'meetings', `${name(grudge.a)} and ${name(grudge.b)} have played each other ${grudge.h.mp} times: ${grudge.h.w}-${grudge.h.d}-${grudge.h.l} from ${name(grudge.a)}'s side.`)

  // ---- Season v season
  const perSeason = history.map((h) => {
    const g = h.matches.reduce((t, m) => t + m.hg + m.ag, 0)
    const table = computeTable(h.players, h.matches)
    return { h, n: h.matches.length, goals: g, per: h.matches.length ? g / h.matches.length : 0, table, champ: table[0]?.mp ? table[0] : null }
  }).filter((s) => s.n)
  if (perSeason.length >= 2) {
    const last = perSeason[perSeason.length - 1], prev = perSeason[perSeason.length - 2]
    add('seasons', 'ss-goals', last.per.toFixed(1), 'goals a game', `${last.h.season.name} averaged ${last.per.toFixed(1)} goals a game, ${last.per >= prev.per ? 'up' : 'down'} from ${prev.per.toFixed(1)} in ${prev.h.season.name}.`)
    const climb = last.table.map((r) => { const before = prev.table.find((x) => x.id === r.id); return before && before.mp && r.mp ? { r, gain: before.pos - r.pos, from: before.pos } : null }).filter(Boolean).sort((x, y) => y.gain - x.gain)[0]
    if (climb && climb.gain > 0) add('seasons', 'ss-climber', `+${climb.gain}`, 'places climbed', `${name(climb.r.id)} climbed ${plural(climb.gain, 'place')} between seasons, from ${climb.from} to ${climb.r.pos}.`)
  }
  const champs = perSeason.filter((s) => s.h.season.status === 'finished' && s.champ)
  if (champs.length >= 2) add('seasons', 'ss-champs', champs.length, 'different champions', `${champs.map((s) => `${s.h.season.name}: ${name(s.champ.id)} (${s.champ.pts} pts)`).join(' · ')}.`)
  const bestSeason = perSeason.filter((s) => s.champ).sort((x, y) => y.champ.pts - x.champ.pts)[0]
  if (bestSeason && perSeason.length >= 2) add('seasons', 'ss-best-points', bestSeason.champ.pts, 'points, the best season', `${name(bestSeason.champ.id)} set the points record with ${bestSeason.champ.pts} in ${bestSeason.h.season.name}.`)

  // ---- Banter
  if (rout.hg !== rout.ag) {
    const homeWon = rout.hg > rout.ag
    const lo = Math.min(rout.hg, rout.ag), hi = Math.max(rout.hg, rout.ag)
    add('banter', 'ban-worst', `${lo}–${hi}`, 'the heaviest defeat', `${name(homeWon ? rout.away : rout.home)} took the biggest beating in league history, ${lo}–${hi}. We do not speak of ${where(rout)}.`)
  }
  const concededSeason = perSeason.flatMap((s) => s.table.filter((r) => r.mp).map((r) => ({ r, s }))).sort((x, y) => y.r.ga - x.r.ga)[0]
  if (concededSeason) add('banter', 'ban-conceded', concededSeason.r.ga, 'goals conceded', `${name(concededSeason.r.id)} let in ${concededSeason.r.ga} goals in ${concededSeason.s.h.season.name}. The goalkeeper filed a complaint.`)
  const spoon = perSeason.filter((s) => s.h.season.status === 'finished').flatMap((s) => s.table.filter((r) => r.mp).slice(-1).map((r) => ({ r, s }))).sort((x, y) => x.r.pts - y.r.pts)[0]
  if (spoon) add('banter', 'ban-spoon', spoon.r.pts, spoon.r.pts === 1 ? 'point all season' : 'points all season', `${name(spoon.r.id)} finished ${spoon.s.h.season.name} with ${plural(spoon.r.pts, 'point')}. The wooden spoon was a lock.`)
  const losses = ids.map((id) => ({ id, n: logs.get(id).filter((g) => g.res === 'L').length })).sort((x, y) => y.n - x.n)[0]
  if (losses && losses.n >= 5) add('banter', 'ban-losses', losses.n, 'defeats', `${name(losses.id)} has lost ${losses.n} games, more than anyone. Brave of them to keep showing up.`)
  const shut = ids.map((id) => ({ id, n: logs.get(id).filter((g) => g.gf === 0).length })).sort((x, y) => y.n - x.n)[0]
  if (shut && shut.n >= 2) add('banter', 'ban-blank', shut.n, 'games without a goal', `${name(shut.id)} has failed to score in ${plural(shut.n, 'game')}. Blanks are rare in a league this loud.`)
  return facts
}
