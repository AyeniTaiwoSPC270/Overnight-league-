// "Did you know" facts, found automatically in every finished game of every season.
// Pure: give it the history from store.loadHistory() and a name lookup, get back a list of facts to share.
// Each fact is { id, kind, big, label, text } - `big` is the headline number, `label` says what it counts,
// `text` is the sentence. A fact is left out when the data cannot back it, so nothing is ever invented.
import { allGames, goalTrends, headToHead, playerGames } from './matchStats.js'
import { computeAwards, computeRatings, computeTable } from './stats.js'

export const FACT_KINDS = { record: 'Records', scores: 'Scorelines', h2h: 'Head-to-head', seasons: 'Season v season', banter: 'Banter', player: 'Players', defence: 'Defence', awards: 'Awards and ratings' }

const MIN_GAMES = 5 // a per-player fact needs this many games behind it, or it is noise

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

// [{ id, v }] sorted best first. `dir` 1 = lowest value is best (goals against), -1 = highest.
function ranked_(ids, pick, dir) {
  return ids.map((id) => ({ id, v: pick(id) })).filter((x) => x.v !== null).sort((x, y) => dir * (x.v - y.v))
}

export function computeFacts(history, name) {
  const games = allGames(history)
  if (!games.length) return []
  const facts = []
  // `tag` (a player's name) shows in the picker so 8 players' worth of facts can be told apart.
  const add = (kind, id, big, label, text, tag = '') => facts.push({ id, kind, big: String(big), label, text, tag })
  const where = (g) => `${g.seasonName}, match ${g.no}`
  // A run inside one season reads "Season 2, match 5 to match 33"; across seasons both ends are named.
  const span = (r) => (r.from.seasonId === r.to.seasonId ? `${where(r.from)} to match ${r.to.no}` : `${where(r.from)} to ${where(r.to)}`)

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
  if (wins && wins.run.n >= 3) add('record', 'rec-win-streak', wins.run.n, 'wins in a row', `${name(wins.id)} won ${wins.run.n} in a row, from ${span(wins.run)}.`, name(wins.id))
  const unbeaten = streak((g) => g.res !== 'L')
  if (unbeaten && unbeaten.run.n >= 4) add('record', 'rec-unbeaten', unbeaten.run.n, 'games unbeaten', `${name(unbeaten.id)} went ${unbeaten.run.n} games without losing, the longest unbeaten run on record.`, name(unbeaten.id))
  const clean = ids.map((id) => ({ id, n: logs.get(id).filter((g) => g.ga === 0).length })).sort((a, b) => b.n - a.n)[0]
  if (clean && clean.n >= 3) add('record', 'rec-clean', clean.n, 'clean sheets', `${name(clean.id)} has kept ${plural(clean.n, 'clean sheet')}, more than anyone else.`, name(clean.id))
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
    if (climb && climb.gain > 0) add('seasons', 'ss-climber', `+${climb.gain}`, 'places climbed', `${name(climb.r.id)} climbed ${plural(climb.gain, 'place')} between seasons, from ${climb.from} to ${climb.r.pos}.`, name(climb.r.id))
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
  if (concededSeason) add('banter', 'ban-conceded', concededSeason.r.ga, 'goals conceded', `${name(concededSeason.r.id)} let in ${concededSeason.r.ga} goals in ${concededSeason.s.h.season.name}. The goalkeeper filed a complaint.`, name(concededSeason.r.id))
  const spoon = perSeason.filter((s) => s.h.season.status === 'finished').flatMap((s) => s.table.filter((r) => r.mp).slice(-1).map((r) => ({ r, s }))).sort((x, y) => x.r.pts - y.r.pts)[0]
  if (spoon) add('banter', 'ban-spoon', spoon.r.pts, spoon.r.pts === 1 ? 'point all season' : 'points all season', `${name(spoon.r.id)} finished ${spoon.s.h.season.name} with ${plural(spoon.r.pts, 'point')}. The wooden spoon was a lock.`, name(spoon.r.id))
  const losses = ids.map((id) => ({ id, n: logs.get(id).filter((g) => g.res === 'L').length })).sort((x, y) => y.n - x.n)[0]
  if (losses && losses.n >= 5) add('banter', 'ban-losses', losses.n, 'defeats', `${name(losses.id)} has lost ${losses.n} games, more than anyone. Brave of them to keep showing up.`, name(losses.id))
  const shut = ids.map((id) => ({ id, n: logs.get(id).filter((g) => g.gf === 0).length })).sort((x, y) => y.n - x.n)[0]
  if (shut && shut.n >= 2) add('banter', 'ban-blank', shut.n, 'games without a goal', `${name(shut.id)} has failed to score in ${plural(shut.n, 'game')}. Blanks are rare in a league this loud.`, name(shut.id))

  // ---- Scorelines and streaks
  const result = (g) => `${Math.max(g.hg, g.ag)}–${Math.min(g.hg, g.ag)}`
  const tally = new Map()
  for (const g of games) if (g.hg !== g.ag) tally.set(result(g), (tally.get(result(g)) || 0) + 1)
  const common = [...tally].sort((x, y) => y[1] - x[1])[0]
  if (common && common[1] >= 3) add('scores', 'sc-common', common[0], 'the most common result', `${common[0]} has happened ${common[1]} times, more than any other winning score.`)
  const drawGames = games.filter((g) => g.hg === g.ag)
  const bigDraw = drawGames.reduce((m, g) => (g.hg > (m ? m.hg : -1) ? g : m), null)
  if (bigDraw && bigDraw.hg >= 2) add('scores', 'sc-big-draw', scoreOf(bigDraw), 'the highest-scoring draw', `${name(bigDraw.home)} and ${name(bigDraw.away)} shared ${bigDraw.hg + bigDraw.ag} goals and still could not be separated (${where(bigDraw)}).`)
  const oneGoal = games.filter((g) => Math.abs(g.hg - g.ag) === 1).length
  add('scores', 'sc-one-goal', oneGoal, 'games won by a single goal', `${oneGoal} of ${games.length} games (${Math.round((oneGoal / games.length) * 100)}%) were settled by one goal. The rest were not close.`)
  const double = games.filter((g) => g.hg + g.ag >= 10).length
  add('scores', 'sc-ten-plus', double, 'games with 10+ goals', `${double} of ${games.length} games saw ten goals or more.`)
  const sides = games.flatMap((g) => [{ g, who: g.home, gf: g.hg }, { g, who: g.away, gf: g.ag }])
  const hitTen = sides.filter((x) => x.gf >= 10)
  if (hitTen.length) {
    const byWho = new Map(); for (const x of hitTen) byWho.set(x.who, (byWho.get(x.who) || 0) + 1)
    const top = [...byWho].sort((x, y) => y[1] - x[1])[0]
    add('scores', 'sc-double-figures', hitTen.length, 'times a player scored 10+', `Double figures has happened ${hitTen.length} times. ${name(top[0])} did it ${plural(top[1], 'time')}, more than anyone.`)
  }
  const lostBig = sides.filter((x) => (x.who === x.g.home ? x.g.hg < x.g.ag : x.g.ag < x.g.hg)).sort((x, y) => y.gf - x.gf)[0]
  if (lostBig && lostBig.gf >= 3) add('scores', 'sc-lost-scoring', lostBig.gf, 'goals scored in a defeat', `${name(lostBig.who)} scored ${lostBig.gf} and still lost ${scoreOf(lostBig.g)} (${where(lostBig.g)}).`, name(lostBig.who))
  const blanks = games.filter((g) => g.hg === 0 || g.ag === 0).length
  add('scores', 'sc-shutouts', `${Math.round((blanks / games.length) * 100)}%`, 'of games had a shutout', `Somebody failed to score in ${blanks} of ${games.length} games.`)
  const losing = streak((g) => g.res === 'L')
  if (losing && losing.run.n >= 3) add('scores', 'sc-losing-run', losing.run.n, 'defeats in a row', `${name(losing.id)} lost ${losing.run.n} straight, from ${span(losing.run)}.`, name(losing.id))
  const winless = streak((g) => g.res !== 'W')
  if (winless && winless.run.n >= 4) add('scores', 'sc-winless', winless.run.n, 'games without a win', `${name(winless.id)} went ${winless.run.n} games without a win, the longest drought on record.`, name(winless.id))

  // ---- One set of facts per player (only players with enough games behind the number)
  const ranked = (pick) => ids.map((id) => ({ id, v: pick(id) })).filter((x) => x.v !== null).sort((x, y) => y.v - x.v)
  const gpg = ranked((id) => (logs.get(id).length >= MIN_GAMES ? logs.get(id).reduce((t, g) => t + g.gf, 0) / logs.get(id).length : null))
  for (const id of ids) {
    const log = logs.get(id)
    if (log.length < MIN_GAMES) continue
    const who = name(id)
    const t = goalTrends(log)
    const rank = gpg.findIndex((x) => x.id === id) + 1
    add('player', `p-gpg-${id}`, t.avgFor.toFixed(1), 'goals a game', `${who} has scored ${log.reduce((n, g) => n + g.gf, 0)} goals in ${plural(log.length, 'game')}: ${t.avgFor.toFixed(1)} a game, ${rank === 1 ? 'the best' : `number ${rank} of ${gpg.length}`} in the league.`, who)
    add('player', `p-winrate-${id}`, `${Math.round(t.winPct * 100)}%`, 'win rate', `${who} has won ${log.filter((g) => g.res === 'W').length} of ${log.length} games.`, who)
    const homeLog = log.filter((g) => g.venue === 'H'), awayLog = log.filter((g) => g.venue === 'A')
    if (homeLog.length >= MIN_GAMES && awayLog.length >= MIN_GAMES) {
      if (!homeLog.some((g) => g.res === 'L')) add('player', `p-home-${id}`, 0, 'home defeats', `${who} has never lost at home in ${plural(homeLog.length, 'game')}.`, who)
      else if (Math.abs(t.home.gf - t.away.gf) >= 1) add('player', `p-venue-${id}`, `${t.home.gf.toFixed(1)} v ${t.away.gf.toFixed(1)}`, 'goals a game, home v away', `${who} scores ${t.home.gf.toFixed(1)} a game at home and ${t.away.gf.toFixed(1)} away.`, who)
      if (!awayLog.some((g) => g.res === 'L')) add('player', `p-away-${id}`, 0, 'away defeats', `${who} has never lost away from home in ${plural(awayLog.length, 'game')}.`, who)
    }
    const wr = longestRun(log, (g) => g.res === 'W'), ur = longestRun(log, (g) => g.res !== 'L')
    const run = ur ? log.slice(log.indexOf(ur.from), log.indexOf(ur.to) + 1) : []
    if (wr && wr.n >= 2) add('player', `p-winstreak-${id}`, wr.n, 'wins in a row', `${who}'s longest winning streak is ${wr.n}, from ${span(wr)}.`, who)
    if (ur && ur.n >= 3) add('player', `p-unbeaten-${id}`, ur.n, 'games unbeaten', `${who}'s longest unbeaten run is ${ur.n} games${ur.n > (wr?.n ?? 0) ? ` (${plural(run.filter((g) => g.res === 'W').length, 'win')}, ${plural(run.filter((g) => g.res === 'D').length, 'draw')})` : ''}, from ${span(ur)}.`, who)
    const best = log.filter((g) => g.gf > g.ga).sort((x, y) => (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf)[0]
    if (best) add('player', `p-best-${id}`, `${best.gf}–${best.ga}`, 'the best win', `${who}'s biggest win: ${best.gf}–${best.ga} against ${name(best.opp)} (${where(best)}).`, who)
    const worst = log.filter((g) => g.gf < g.ga).sort((x, y) => (y.ga - y.gf) - (x.ga - x.gf))[0]
    if (worst) add('player', `p-worst-${id}`, `${worst.gf}–${worst.ga}`, 'the heaviest defeat', `${who}'s toughest night: lost ${worst.gf}–${worst.ga} to ${name(worst.opp)} (${where(worst)}).`, who)
    const vs = new Map()
    for (const g of log) { const r = vs.get(g.opp) || { opp: g.opp, mp: 0, gd: 0, gf: 0, ga: 0 }; r.mp++; r.gd += g.gf - g.ga; r.gf += g.gf; r.ga += g.ga; vs.set(g.opp, r) }
    const rows = [...vs.values()].filter((r) => r.mp >= 2)
    const victim = rows.sort((x, y) => y.gd - x.gd)[0]
    if (victim && victim.gd > 0) add('player', `p-victim-${id}`, `+${victim.gd}`, `goal difference v ${name(victim.opp)}`, `${name(victim.opp)} is ${who}'s favourite opponent: ${victim.gf}–${victim.ga} on goals over ${plural(victim.mp, 'game')}.`, who)
    const nemesis = rows.sort((x, y) => x.gd - y.gd)[0]
    if (nemesis && nemesis.gd < 0) add('player', `p-nemesis-${id}`, String(nemesis.gd), `goal difference v ${name(nemesis.opp)}`, `${name(nemesis.opp)} is ${who}'s nemesis: ${nemesis.gf}–${nemesis.ga} on goals over ${plural(nemesis.mp, 'game')}.`, who)
  }


  // ---- Defence: who is hard to score against, and who leaks
  const bestDef = ranked_(ids, (id) => (logs.get(id).length >= MIN_GAMES ? logs.get(id).reduce((t, g) => t + g.ga, 0) / logs.get(id).length : null), 1)
  const bestSeasonDef = perSeason.flatMap((s) => s.table.filter((r) => r.mp >= 10).map((r) => ({ r, s }))).sort((x, y) => x.r.ga / x.r.mp - y.r.ga / y.r.mp)[0]
  if (bestSeasonDef) add('defence', 'def-best-season', (bestSeasonDef.r.ga / bestSeasonDef.r.mp).toFixed(2), 'conceded a game, the best defence', `${name(bestSeasonDef.r.id)} conceded just ${(bestSeasonDef.r.ga / bestSeasonDef.r.mp).toFixed(2)} a game in ${bestSeasonDef.s.h.season.name}, the tightest defence in any season.`, name(bestSeasonDef.r.id))
  const stretch = ids.map((id) => {
    const log = logs.get(id); let best = null
    for (let i = 0; i + 5 <= log.length; i++) {
      const ga = log.slice(i, i + 5).reduce((t, g) => t + g.ga, 0)
      if (!best || ga < best.ga) best = { ga, from: log[i], to: log[i + 4] }
    }
    return best && { id, ...best }
  }).filter(Boolean).sort((x, y) => x.ga - y.ga)[0]
  if (stretch) add('defence', 'def-stretch', stretch.ga, 'goals conceded in 5 games', `${name(stretch.id)} let in only ${plural(stretch.ga, 'goal')} over five straight games, from ${span(stretch)}. Nobody has been tighter.`, name(stretch.id))
  const csRun = streak((g) => g.ga === 0)
  if (csRun && csRun.run.n >= 2) add('defence', 'def-cs-run', csRun.run.n, 'clean sheets in a row', `${name(csRun.id)} kept ${csRun.run.n} clean sheets in a row, from ${span(csRun.run)}.`, name(csRun.id))
  for (const id of ids) {
    const log = logs.get(id)
    if (log.length < MIN_GAMES) continue
    const who = name(id)
    const ga = log.reduce((t, g) => t + g.ga, 0)
    const rank = bestDef.findIndex((x) => x.id === id) + 1
    add('defence', `def-gapg-${id}`, (ga / log.length).toFixed(1), 'goals conceded a game', `${who} has let in ${ga} goals in ${plural(log.length, 'game')}: ${(ga / log.length).toFixed(1)} a game, ${rank === 1 ? 'the tightest defence' : `number ${rank} of ${bestDef.length}`} in the league.`, who)
    const cs = log.filter((g) => g.ga === 0).length
    if (cs) add('defence', `def-cs-${id}`, cs, cs === 1 ? 'clean sheet' : 'clean sheets', `${who} has kept ${plural(cs, 'clean sheet')} in ${plural(log.length, 'game')} (${Math.round((cs / log.length) * 100)}%).`, who)
    const vs = new Map()
    for (const g of log) { const r = vs.get(g.opp) || { opp: g.opp, mp: 0, ga: 0 }; r.mp++; r.ga += g.ga; vs.set(g.opp, r) }
    const rows = [...vs.values()].filter((r) => r.mp >= 2).map((r) => ({ ...r, per: r.ga / r.mp }))
    const stingy = [...rows].sort((x, y) => x.per - y.per)[0], leaky = [...rows].sort((x, y) => y.per - x.per)[0]
    if (stingy && leaky && stingy.opp !== leaky.opp) {
      add('defence', `def-stingy-${id}`, stingy.per.toFixed(1), `conceded a game to ${name(stingy.opp)}`, `${name(stingy.opp)} has scored only ${stingy.per.toFixed(1)} a game against ${who} over ${plural(stingy.mp, 'meeting')}, less than any other opponent.`, who)
      add('defence', `def-leaky-${id}`, leaky.per.toFixed(1), `conceded a game to ${name(leaky.opp)}`, `${who}'s weak spot is ${name(leaky.opp)}, who scores ${leaky.per.toFixed(1)} a game against them over ${plural(leaky.mp, 'meeting')}.`, who)
    }
  }

  // ---- Awards and ratings, season by season
  const tally2 = { por: new Map(), poc: new Map(), trophies: new Map() }
  const bump = (m, id) => m.set(id, (m.get(id) || 0) + 1)
  const bestNights = []
  for (const h of history) {
    if (!h.matches.length) continue
    const aw = computeAwards(h.players, h.matches)
    aw.playerOfRound.forEach((r) => bump(tally2.por, r.id))
    aw.playerOfCycle.forEach((r) => bump(tally2.poc, r.id))
    for (const k of ['goldenBoot', 'goldenGlove', 'playerOfTournament', 'bestAvgRating', 'cleanSheetKing', 'giantKiller', 'mostImproved']) if (aw[k]) bump(tally2.trophies, aw[k].id)
    const ratings = computeRatings(h.players, h.matches)
    for (const [id, list] of ratings) for (const g of list) bestNights.push({ id, adj: g.adj, g: { ...g, seasonName: h.season.name } })
  }
  for (const [id, n] of tally2.por) add('awards', `aw-por-${id}`, n, 'Player of the Round wins', `${name(id)} has been Player of the Round ${plural(n, 'time')}.`, name(id))
  for (const [id, n] of tally2.poc) add('awards', `aw-poc-${id}`, n, n === 1 ? 'Player of the Cycle win' : 'Player of the Cycle wins', `${name(id)} has won Player of the Cycle ${plural(n, 'time')}.`, name(id))
  const trophyKing = [...tally2.trophies].sort((x, y) => y[1] - x[1])[0]
  if (trophyKing && trophyKing[1] >= 2) add('awards', 'aw-trophies', trophyKing[1], 'season awards', `${name(trophyKing[0])} has collected ${trophyKing[1]} season awards (Golden Boot, Golden Glove, Player of the Tournament and the rest), more than anyone.`, name(trophyKing[0]))
  const bestEver = [...bestNights].sort((x, y) => y.adj - x.adj)[0]
  // Ratings stop at 10, so several nights can share the top. A "best ever" needs one clear winner.
  if (bestEver && bestNights.filter((x) => x.adj >= bestEver.adj - 1e-9).length === 1) add('awards', 'aw-best-rating', bestEver.adj.toFixed(1), 'the best rating ever', `${name(bestEver.id)} scored a ${bestEver.adj.toFixed(1)} out of 10 rating for a ${bestEver.g.gf}–${bestEver.g.ga} win over ${name(bestEver.g.opp)} (${where(bestEver.g)}).`, name(bestEver.id))
  for (const id of ids) {
    const mine = bestNights.filter((x) => x.id === id).sort((x, y) => y.adj - x.adj)[0]
    if (mine && logs.get(id).length >= MIN_GAMES) add('awards', `aw-night-${id}`, mine.adj.toFixed(1), 'best match rating', `${name(id)}'s best night: ${mine.adj.toFixed(1)} out of 10 for ${mine.g.gf}–${mine.g.ga} ${mine.g.res === 'W' ? 'against' : 'v'} ${name(mine.g.opp)} (${where(mine.g)}).`, name(id))
  }
  return facts
}
