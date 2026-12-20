// The yearly recap: every game played in one calendar year, league and friendlies together. A league-wide year in
// review, then one story per player. Pure functions over the history and the friendlies; nothing is stored except
// which years the admin has released to players.
import { computeHallOfFame } from './stats.js'

const MIN_GAMES = 3 // a player needs this many games in the year to be ranked on rates (win rate, defence)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const nth = (n) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const yearOf = (iso) => (iso ? new Date(iso).getUTCFullYear() : null)

/**
 * Every real game as one flat, oldest-first list: { kind, home, away, hg, ag, at, label }. Forfeits (a 3-0 awarded
 * for a no-show) and unconfirmed friendlies are not games. A league game with no date falls back to when its season
 * began, so older seasons still land in a year.
 */
export function collectGames(history, friendlies = []) {
  const league = (history || []).flatMap(({ season, matches }) => matches.filter((m) => m.hg != null && m.ag != null && !m.forfeit)
    .map((m) => ({ kind: 'league', home: m.home, away: m.away, hg: m.hg, ag: m.ag, at: m.playedAt || season.created_at || null, no: m.no, label: season.name, seasonId: season.id })))
  const fun = (friendlies || []).filter((f) => f.status === 'confirmed' && f.hg != null && f.ag != null)
    .map((f) => ({ kind: 'friendly', home: f.home, away: f.away, hg: f.hg, ag: f.ag, at: f.createdAt || null, no: 0, label: 'Friendly' }))
  return [...league, ...fun].sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || a.no - b.no)
}

export const yearsWithGames = (games) => [...new Set(games.map((g) => yearOf(g.at)).filter(Boolean))].sort((a, b) => b - a)
export const gamesInYear = (games, year) => games.filter((g) => yearOf(g.at) === year)

/** One player's games from their own side, oldest first. */
export function logOf(games, id) {
  return games.filter((g) => g.home === id || g.away === id).map((g) => {
    const home = g.home === id
    const gf = home ? g.hg : g.ag, ga = home ? g.ag : g.hg
    return { ...g, opp: home ? g.away : g.home, gf, ga, res: gf > ga ? 'W' : gf < ga ? 'L' : 'D' }
  })
}

const longest = (log, ok) => { let best = 0, cur = 0; for (const g of log) { cur = ok(g) ? cur + 1 : 0; best = Math.max(best, cur) } return best }
const bestOf = (items, score) => {
  let top = -Infinity, hit = []
  for (const x of items) { const v = score(x); if (v > top) { top = v; hit = [x] } else if (v === top) hit.push(x) }
  return hit.length ? { top, hit } : null
}
const names = (hit, nameOf) => hit.map((x) => nameOf(x.id)).join(' and ')

/** The league-wide slides for one year. `history` is only used to find the champions of seasons that ended that year. */
export function yearLeagueSlides(games, year, nameOf, history = []) {
  if (!games.length) return []
  const s = []
  const add = (key, tone, kicker, big, sub, more = {}) => s.push({ key, tone, kicker, big, sub, ...more })
  const ids = [...new Set(games.flatMap((g) => [g.home, g.away]))]
  const logs = new Map(ids.map((id) => [id, logOf(games, id)]))
  const goals = sum(games.map((g) => g.hg + g.ag)), league = games.filter((g) => g.kind === 'league').length, fun = games.length - league
  add('intro', 'blue', 'Overnight League', String(year), 'The year in review', { say: `Here is the ${year} in review.` })
  add('volume', 'dark', 'The year in numbers', plural(games.length, 'game', 'games'), `${plural(goals, 'goal', 'goals')} · ${(goals / games.length).toFixed(1)} a game · ${league} league, ${fun} friendly`, { say: `${plural(games.length, 'game', 'games')} and ${plural(goals, 'goal', 'goals')} in ${year}.` })

  // Champions of the seasons that finished this year.
  const champs = computeHallOfFame((history || []).filter((h) => h.season.status === 'finished' && h.matches.length))
    .filter((c) => c.champion && yearOf((history.find((h) => h.season.id === c.season.id).matches.map((m) => m.playedAt).filter(Boolean).sort().at(-1)) || c.season.created_at) === year)
  if (champs.length) add('champions', 'lime', champs.length === 1 ? 'Champion' : 'Champions', champs.map((c) => c.champion.name).join(' · '), champs.map((c) => `${c.season.name}: ${c.champion.pts} points`).join(' · '), { confetti: true, say: `${champs.length === 1 ? 'The champion' : 'The champions'} of ${year}: ${champs.map((c) => c.champion.name).join(' and ')}.` })

  const rows = ids.map((id) => { const l = logs.get(id); return { id, mp: l.length, w: l.filter((g) => g.res === 'W').length, gf: sum(l.map((g) => g.gf)), ga: sum(l.map((g) => g.ga)), l } })
  const ranked = rows.filter((r) => r.mp >= MIN_GAMES)
  let b = bestOf(rows, (r) => r.mp)
  if (b && b.top > 0) add('busiest', 'blue', 'Busiest player', names(b.hit, nameOf), `${plural(b.top, 'game', 'games')} in ${year}`, { say: `The busiest player was ${names(b.hit, nameOf)}, with ${plural(b.top, 'game', 'games')}.` })
  b = bestOf(rows, (r) => r.gf)
  if (b && b.top > 0) add('scorer', 'lime', 'Top scorer', names(b.hit, nameOf), `${plural(b.top, 'goal', 'goals')} in ${b.hit[0].mp} games`, { say: `The top scorer was ${names(b.hit, nameOf)}, with ${plural(b.top, 'goal', 'goals')}.` })
  b = bestOf(ranked, (r) => Math.round((r.w / r.mp) * 1000))
  if (b) add('winrate', 'blue', 'Best win rate', names(b.hit, nameOf), `${Math.round((b.hit[0].w / b.hit[0].mp) * 100)}% from ${b.hit[0].mp} games`, { say: `The best win rate belongs to ${names(b.hit, nameOf)}.` })
  b = bestOf(ranked, (r) => -Math.round((r.ga / r.mp) * 100))
  if (b) add('defence', 'dark', 'Best defence', names(b.hit, nameOf), `${(b.hit[0].ga / b.hit[0].mp).toFixed(1)} conceded a game`, { say: `The best defence was ${names(b.hit, nameOf)}.` })

  const big = bestOf(games, (g) => Math.abs(g.hg - g.ag))
  if (big && big.top > 0) { const g = big.hit[0]; add('biggest', 'lime', 'Biggest win', `${Math.max(g.hg, g.ag)}–${Math.min(g.hg, g.ag)}`, `${nameOf(g.hg > g.ag ? g.home : g.away)} v ${nameOf(g.hg > g.ag ? g.away : g.home)} · ${g.label}`, { say: `The biggest win was ${Math.max(g.hg, g.ag)} ${Math.min(g.hg, g.ag)}, by ${nameOf(g.hg > g.ag ? g.home : g.away)}.` }) }
  const wild = bestOf(games, (g) => g.hg + g.ag)
  if (wild && wild.top > 0) { const g = wild.hit[0]; add('wildest', 'red', 'Wildest game', `${plural(wild.top, 'goal', 'goals')}`, `${nameOf(g.home)} ${g.hg}–${g.ag} ${nameOf(g.away)} · ${g.label}`, { say: `The wildest game had ${plural(wild.top, 'goal', 'goals')}.` }) }
  b = bestOf(rows, (r) => longest(r.l, (g) => g.res === 'W'))
  if (b && b.top >= 2) add('run', 'blue', 'Longest winning run', names(b.hit, nameOf), plural(b.top, 'win in a row', 'wins in a row'), { say: `The longest winning run was ${plural(b.top, 'win', 'wins')}, by ${names(b.hit, nameOf)}.` })

  // The pair who met most.
  const pairs = new Map()
  for (const g of games) { const [a, c] = g.home < g.away ? [g.home, g.away] : [g.away, g.home]; const k = `${a}|${c}`; const p = pairs.get(k) || { a, c, n: 0, wa: 0, wc: 0, d: 0 }; p.n++; const ga = g.home === a ? g.hg : g.ag, gc = g.home === a ? g.ag : g.hg; if (ga > gc) p.wa++; else if (gc > ga) p.wc++; else p.d++; pairs.set(k, p) }
  b = bestOf([...pairs.values()], (p) => p.n)
  if (b && b.top >= 3) { const p = b.hit[0]; add('rivalry', 'red', 'Rivalry of the year', `${nameOf(p.a)} v ${nameOf(p.c)}`, `${plural(p.n, 'game', 'games')}: ${p.wa} to ${nameOf(p.a)}, ${p.d} drawn, ${p.wc} to ${nameOf(p.c)}`, { say: `The rivalry of the year was ${nameOf(p.a)} against ${nameOf(p.c)}, ${plural(p.n, 'game', 'games')}.` }) }

  // Who got better through the year: points per game in the second half against the first.
  const ppg = (l) => (l.length ? sum(l.map((g) => (g.res === 'W' ? 3 : g.res === 'D' ? 1 : 0))) / l.length : 0)
  const moved = rows.filter((r) => r.mp >= 6).map((r) => { const h = Math.floor(r.mp / 2); return { id: r.id, d: ppg(r.l.slice(h)) - ppg(r.l.slice(0, h)) } })
  b = bestOf(moved, (r) => Math.round(r.d * 100))
  if (b && b.top > 0) add('improved', 'lime', 'Most improved', names(b.hit, nameOf), `${b.hit[0].d >= 0 ? '+' : ''}${b.hit[0].d.toFixed(2)} points a game, second half against first`, { say: `The most improved player was ${names(b.hit, nameOf)}.` })
  return s
}

/** One player's year: their own numbers only, every line worked out from their games. */
export function playerYearSlides(games, year, playerId, nameOf) {
  const log = logOf(games, playerId)
  if (!log.length) return []
  const name = nameOf(playerId), s = []
  const add = (key, tone, kicker, big, sub, more = {}) => s.push({ key, tone, kicker, big, sub, ...more })
  const w = log.filter((g) => g.res === 'W').length, d = log.filter((g) => g.res === 'D').length, l = log.length - w - d
  const gf = sum(log.map((g) => g.gf)), ga = sum(log.map((g) => g.ga))
  const league = log.filter((g) => g.kind === 'league').length, fun = log.length - league
  add('intro', 'blue', String(year), name, 'Your year, in a minute', { say: `${name}, here is your ${year}.` })
  add('record', 'dark', 'Your record', `${w}-${d}-${l}`, `${plural(log.length, 'game', 'games')} · ${league} league, ${fun} friendly · ${Math.round((w / log.length) * 100)}% won`, { say: `You played ${plural(log.length, 'game', 'games')} and won ${w}.` })
  add('goals', 'blue', 'Your goals', `${gf} for, ${ga} against`, `${(gf / log.length).toFixed(1)} scored and ${(ga / log.length).toFixed(1)} conceded a game`)
  const cs = log.filter((g) => g.ga === 0).length, blank = log.filter((g) => g.gf === 0).length
  add('numbers', 'dark', 'Your numbers', `${cs} clean ${cs === 1 ? 'sheet' : 'sheets'}`, `${plural(blank, 'game', 'games')} without scoring · ${plural(log.filter((g) => g.gf >= 5).length, 'game', 'games')} with 5 or more goals · ${plural(log.filter((g) => g.gf - g.ga >= 3).length, 'win', 'wins')} by 3 or more`)
  const best = [...log].sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf)[0]
  if (best.gf > best.ga) add('best', 'lime', 'Your best day', `${best.gf}–${best.ga}`, `v ${nameOf(best.opp)} · ${best.label}`, { say: `Your best day was ${best.gf} ${best.ga} against ${nameOf(best.opp)}.` })
  const worst = [...log].sort((a, b) => (a.gf - a.ga) - (b.gf - b.ga))[0]
  if (worst.gf < worst.ga) add('worst', 'red', 'The one to forget', `${worst.gf}–${worst.ga}`, `v ${nameOf(worst.opp)} · ${worst.label}`)
  const run = longest(log, (g) => g.res === 'W')
  if (run >= 2) add('streak', 'blue', 'Your run', plural(run, 'win in a row', 'wins in a row'), 'Your longest this year')
  const by = new Map()
  for (const g of log) { const o = by.get(g.opp) || { id: g.opp, gd: 0, mp: 0 }; o.gd += g.gf - g.ga; o.mp++; by.set(g.opp, o) }
  const opp = [...by.values()]
  const nemesis = [...opp].sort((a, b) => a.gd - b.gd)[0], victim = [...opp].sort((a, b) => b.gd - a.gd)[0]
  if (nemesis.gd < 0) add('nemesis', 'red', 'Toughest opponent', nameOf(nemesis.id), `Goal difference ${nemesis.gd} over ${plural(nemesis.mp, 'game', 'games')}`)
  if (victim.gd > 0) add('victim', 'lime', 'Your favourite opponent', nameOf(victim.id), `Goal difference +${victim.gd} over ${plural(victim.mp, 'game', 'games')}`)
  add('outro', 'blue', "That's a wrap", 'Well played', `Thanks for ${year}`, { say: `That was your ${year}, ${name}.` })
  return s
}

/** The whole recap the admin runs: the league year, then every player's own year, busiest first. */
export function yearRecapSlides(games, year, nameOf, history = []) {
  const yg = gamesInYear(games, year)
  const ids = [...new Set(yg.flatMap((g) => [g.home, g.away]))].sort((a, b) => logOf(yg, b).length - logOf(yg, a).length || nameOf(a).localeCompare(nameOf(b)))
  const out = yearLeagueSlides(yg, year, nameOf, history)
  if (!out.length) return []
  out.push({ key: 'players', tone: 'dark', kicker: String(year), big: 'Now, everyone\'s year', sub: `${plural(ids.length, 'player', 'players')}, one story each`, say: 'Now, everyone has their own year.', ms: 4500 })
  for (const id of ids) for (const sl of playerYearSlides(yg, year, id, nameOf)) out.push({ ...sl, key: `${id}-${sl.key}` })
  out.push({ key: 'end', tone: 'blue', kicker: "That's a wrap", big: 'See you next year', sub: `Thanks for ${year}`, say: `That was ${year}. See you next year.` })
  return out
}
