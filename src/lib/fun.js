// The "fun" layer: badges, trash-talk lines, rivalry and the season recap.
// Pure functions over the same inputs as stats.js, so nothing here is stored.
import { buildLogs, computeAwards, computeH2H, computeTable } from './stats.js'

const sum = (xs) => xs.reduce((a, b) => a + b, 0)

/** Milestone badges for one player. `row` is a computeTable row, `log` the player's buildLogs entries. */
export function computeBadges(row, log) {
  const badges = []
  const add = (key, label, detail) => badges.push({ key, label, detail })
  if (log.some((g) => g.res === 'W')) add('first-win', 'First win', 'Opened the account')
  if (log.some((g) => g.gf >= 3)) add('hat-trick', 'Hat-trick', `Scored ${Math.max(...log.map((g) => g.gf))} in a match`)
  if (log.some((g) => g.res === 'W' && g.gf - g.ga >= 4)) add('thrashing', 'Thrashing', 'Won by 4 or more')
  if (row.cleanSheets >= 1) add('clean-sheet', 'Clean sheet', `${row.cleanSheets} shut-out${row.cleanSheets === 1 ? '' : 's'}`)
  if (row.bestWinStreak >= 3) add('streak', 'On fire', `${row.bestWinStreak} wins in a row`)
  if (row.bestUnbeaten >= 5) add('unbeaten', 'Unbeaten run', `${row.bestUnbeaten} without defeat`)
  if (row.mp >= 10) add('veteran', 'Ten up', 'Played 10 matches')
  return badges
}

/** One cheeky line per player, chosen by the first rule that fits. Deterministic so it does not flicker. */
export function trashTalk(row, tableSize = 8) {
  if (!row.mp) return 'Yet to play. The suspense is unbearable.'
  if (row.pos === 1) return 'Top of the table and not shy about it.'
  if (row.streak?.type === 'L' && row.streak.count >= 2) return `${row.streak.count} defeats on the spin. Someone check on them.`
  if (row.pos === tableSize) return 'Bottom of the league. Only way is up.'
  if (row.streak?.type === 'W' && row.streak.count >= 3) return `${row.streak.count} wins on the bounce. Do not look away.`
  if (row.d > row.w && row.d >= 2) return 'Draw specialist. Never loses, rarely wins.'
  if (row.cleanSheets >= 3) return 'Defence like a locked door.'
  if (row.gd < 0 && row.gf > row.ga - 1) return 'Entertaining, but the defending is optional.'
  return 'Quietly getting on with it.'
}

/** Rivalry between two players: record, goals and the most recent meeting. Null if they have not met. */
export function computeRivalry(players, matches, aId, bId) {
  const meetings = matches.filter((m) => (m.home === aId && m.away === bId) || (m.home === bId && m.away === aId))
    .sort((x, y) => x.no - y.no)
  if (!meetings.length) return null
  const cell = computeH2H(players, matches)[aId][bId]
  const last = meetings[meetings.length - 1]
  const biggest = [...meetings].sort((x, y) => Math.abs(y.hg - y.ag) - Math.abs(x.hg - x.ag) || x.no - y.no)[0]
  return { ...cell, meetings, last, biggest }
}

/** Recap persona: a fun label for how the season went. */
function persona(row, awards, isChampion) {
  if (isChampion) return { title: 'The Champion', blurb: 'Won the league. Nothing else to say.' }
  if (awards.some((a) => a.title === 'Golden Boot')) return { title: 'The Goal Machine', blurb: 'Nobody scored more.' }
  if (awards.some((a) => a.title === 'Clean Sheet King')) return { title: 'The Brick Wall', blurb: 'Kept the most clean sheets.' }
  if ((row.halves.ppgChange ?? 0) > 0.4) return { title: 'The Late Show', blurb: 'Got better as the season went on.' }
  if ((row.halves.ppgChange ?? 0) < -0.4) return { title: 'The Fast Starter', blurb: 'Flew out of the blocks, then cooled off.' }
  if (row.d >= row.w && row.d > 0) return { title: 'The Draw Merchant', blurb: 'Hard to beat, harder to watch.' }
  if (row.pos === 8 || row.l > row.w + row.d) return { title: 'The Underdog', blurb: 'Took the bruises so others could shine.' }
  return { title: 'The Grafter', blurb: 'Turned up every night.' }
}

/**
 * Recap for every player in a finished season.
 * predictions: [{ playerId, matchId, hg, ag, points }], may be empty.
 * Returns an array (table order) of plain objects the Recap component and the share card both read.
 */
export function computeRecap(players, matches, predictions = [], awardList = null) {
  const table = computeTable(players, matches)
  const logs = buildLogs(players, matches)
  const awards = awardList || computeAwards(players, matches)
  const name = new Map(players.map((p) => [p.id, p.name]))
  const h2h = computeH2H(players, matches)
  // Awards as {title, who, detail} so one player's list is a simple filter.
  const won = []
  const mark = (title, a, detail) => { if (a) won.push({ title, id: a.id, detail }) }
  mark('Golden Boot', awards.goldenBoot, `${awards.goldenBoot?.value} goals`)
  mark('Golden Glove', awards.goldenGlove, 'Best defence')
  mark('Most Improved', awards.mostImproved, 'Biggest rise')
  mark('Player of the Tournament', awards.playerOfTournament, 'Best overall')
  mark('Clean Sheet King', awards.cleanSheetKing, `${awards.cleanSheetKing?.value} clean sheets`)
  mark('Giant Killer', awards.giantKiller, 'Beat the top four')
  if (awards.playerOfRound) for (const r of awards.playerOfRound) won.push({ title: `Player of Round ${r.slot}`, id: r.id, detail: `Rating ${r.value.toFixed(1)}` })

  return table.map((row) => {
    const log = logs.get(row.id)
    const wins = log.filter((g) => g.res === 'W')
    const bestWin = [...wins].sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf)[0] || null
    const losses = log.filter((g) => g.res === 'L')
    const worstLoss = [...losses].sort((a, b) => (a.gf - a.ga) - (b.gf - b.ga))[0] || null
    const others = players.filter((p) => p.id !== row.id && h2h[row.id][p.id].mp > 0)
    const byGd = [...others].sort((a, b) => h2h[row.id][b.id].gd - h2h[row.id][a.id].gd)
    const victim = byGd[0] && h2h[row.id][byGd[0].id].gd > 0 ? byGd[0] : null
    const nemesis = byGd.length ? byGd[byGd.length - 1] : null
    const nemesisBad = nemesis && h2h[row.id][nemesis.id].gd < 0 ? nemesis : null
    const mine = predictions.filter((x) => x.playerId === row.id && x.points != null)
    const myAwards = won.filter((a) => a.id === row.id)
    return {
      id: row.id, name: row.name, row,
      champion: row.pos === 1 && row.mp > 0,
      bestWin: bestWin && { opp: name.get(bestWin.opp), gf: bestWin.gf, ga: bestWin.ga, no: bestWin.no },
      worstLoss: worstLoss && { opp: name.get(worstLoss.opp), gf: worstLoss.gf, ga: worstLoss.ga, no: worstLoss.no },
      victim: victim && { name: victim.name, gd: h2h[row.id][victim.id].gd },
      nemesis: nemesisBad && { name: nemesisBad.name, gd: h2h[row.id][nemesisBad.id].gd },
      awards: myAwards,
      badges: computeBadges(row, log),
      persona: persona(row, myAwards, row.pos === 1 && row.mp > 0),
      predictions: { played: mine.length, points: sum(mine.map((x) => x.points)), exact: mine.filter((x) => x.points === 3).length, correct: mine.filter((x) => x.points === 1).length },
    }
  })
}

const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`

/**
 * The slides of one player's recap. Plain data ({ key, tone, kicker, big, sub }) so the on-screen
 * story and the shared PNG draw exactly the same thing. Slides with nothing to say are left out.
 */
export function recapSlides(rec, seasonName) {
  const r = rec.row
  const s = []
  const add = (key, tone, kicker, big, sub) => s.push({ key, tone, kicker, big, sub })
  add('intro', 'blue', seasonName, rec.name, 'Your season, in numbers')
  add('record', 'lime', 'The record', `${r.w}-${r.d}-${r.l}`, `Won-drawn-lost · ${rec.champion ? 'Champion' : `Finished ${ordinal(r.pos)}`} · ${r.pts} points from ${r.mp} games`)
  add('goals', 'dark', 'The goals', String(r.gf), `scored · ${r.ga} conceded · GD ${r.gd > 0 ? '+' : ''}${r.gd}`)
  if (rec.bestWin) add('best', 'lime', 'Best moment', `${rec.bestWin.gf}–${rec.bestWin.ga}`, `Biggest win, against ${rec.bestWin.opp}`)
  if (rec.worstLoss) add('worst', 'red', 'Roughest night', `${rec.worstLoss.gf}–${rec.worstLoss.ga}`, `Heaviest defeat, to ${rec.worstLoss.opp}`)
  else if (r.mp) add('worst', 'red', 'Roughest night', 'None', 'You never lost a game')
  if (rec.victim || rec.nemesis) add('rivals', 'blue', 'Rivals', rec.victim ? rec.victim.name : rec.nemesis.name,
    rec.victim ? `Your favourite victim (+${rec.victim.gd} goals)${rec.nemesis ? ` · Nemesis: ${rec.nemesis.name}` : ''}` : `Your nemesis (${rec.nemesis.gd} goals)`)
  if (rec.awards.length) add('awards', 'lime', 'Trophy cabinet', String(rec.awards.length), rec.awards.slice(0, 3).map((a) => a.title).join(' · ') + (rec.awards.length > 3 ? ' · …' : ''))
  if (rec.predictions.played) add('predictions', 'dark', 'Predictions', `${rec.predictions.points} pts`, `${rec.predictions.exact} exact scores · ${rec.predictions.correct} right results`)
  add('persona', 'blue', 'You were', rec.persona.title, rec.persona.blurb)
  return s
}
