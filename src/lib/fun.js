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

/**
 * The table after every slot, for the animated "title race". Each frame lists every player's position and points
 * plus any moment worth calling out (a new leader, a big climb, the title being clinched).
 * Returns { frames, leadChanges, clinchSlot, clinchId } or frames: [] when fewer than two slots were played.
 */
export function computeProgress(players, matches) {
  const slots = [...new Set(matches.map((m) => m.slot))].sort((a, b) => a - b)
  const total = new Map(players.map((p) => [p.id, matches.filter((m) => m.home === p.id || m.away === p.id).length]))
  const frames = []
  let prevPos = null, prevLeader = null, leadChanges = 0, clinchSlot = null, clinchId = null
  for (const slot of slots) {
    const table = computeTable(players, matches.filter((m) => m.slot <= slot))
    const rows = table.map((r) => ({ id: r.id, name: r.name, pos: r.pos, pts: r.pts, gd: r.gd, prevPos: prevPos ? prevPos.get(r.id) : r.pos }))
    const events = []
    const leader = table[0]
    if (prevLeader && leader.mp > 0 && leader.id !== prevLeader) { events.push({ type: 'lead', text: `${leader.name} takes the lead` }); leadChanges++ }
    let swing = null
    for (const r of rows) { const up = r.prevPos - r.pos; if (up >= 3 && (!swing || up > swing.up)) swing = { ...r, up } }
    if (swing) events.push({ type: 'swing', text: `${swing.name} jumps ${swing.up} places to ${ordinal(swing.pos)}` })
    if (clinchSlot === null && leader.mp > 0) {
      const safe = table.slice(1).every((o) => leader.pts > o.pts + 3 * (total.get(o.id) - o.mp))
      if (safe) { clinchSlot = slot; clinchId = leader.id; events.push({ type: 'clinch', text: `${leader.name} clinches the title` }) }
    }
    frames.push({ slot, rows, events })
    prevPos = new Map(rows.map((r) => [r.id, r.pos])); prevLeader = leader.mp > 0 ? leader.id : prevLeader
  }
  return frames.length < 2 ? { frames: [], leadChanges: 0, clinchSlot: null, clinchId: null } : { frames, leadChanges, clinchSlot, clinchId }
}

/** '1 win', '2 wins'. For the spoken lines, where "1 wins" would be read out loud. */
const pl = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`

/**
 * The slides of one player's recap. Plain data ({ key, tone, kicker, big, sub }) so the on-screen
 * story and the shared PNG draw exactly the same thing. Slides with nothing to say are left out.
 */
export function recapSlides(rec, seasonName, progress = null) {
  const r = rec.row
  const s = []
  // `extra` is the animated detail drawn under the headline on screen. The shared PNG uses the text only.
  const add = (key, tone, kicker, big, sub, more = {}) => s.push({ key, tone, kicker, big, sub, ...more })
  add('intro', 'blue', seasonName, rec.name, 'Your season, in numbers', { say: `Alright ${rec.name}, let's look at your season.`, extra: r.form.length ? { type: 'pills', form: r.form } : null })
  add('record', 'lime', 'The record', `${r.w}-${r.d}-${r.l}`, `Won-drawn-lost · ${rec.champion ? 'Champion' : `Finished ${ordinal(r.pos)}`} · ${r.pts} points from ${r.mp} games`,
    { say: rec.champion ? `You won the league, with ${pl(r.w, 'win')}. Not a bad year.` : r.w >= r.l * 2 ? `${pl(r.w, 'win')} and only ${pl(r.l, 'loss', 'losses')}. That is a strong season.` : r.l > r.w ? `${pl(r.w, 'win')} and ${pl(r.l, 'loss', 'losses')}. It was a tough one.` : `${pl(r.w, 'win')}, ${pl(r.d, 'draw')}, ${pl(r.l, 'loss', 'losses')}. Solid, honestly.`,
      extra: { type: 'bars', rows: [{ label: 'Won', value: r.w, max: r.mp }, { label: 'Drawn', value: r.d, max: r.mp }, { label: 'Lost', value: r.l, max: r.mp }] } })
  add('goals', 'dark', 'The goals', String(r.gf), `scored · ${r.ga} conceded · GD ${r.gd > 0 ? '+' : ''}${r.gd}`,
    { say: `You scored ${r.gf} and let in ${r.ga}.`, extra: { type: 'bars', rows: [{ label: 'Scored', value: r.gf, max: Math.max(r.gf, r.ga) }, { label: 'Conceded', value: r.ga, max: Math.max(r.gf, r.ga) }] } })
  if (progress?.frames.length) {
    const mine = progress.frames.map((f) => ({ slot: f.slot, ...f.rows.find((r) => r.id === rec.id) }))
    const best = mine.reduce((a, b) => (b.pos < a.pos ? b : a)), worst = mine.reduce((a, b) => (b.pos > a.pos ? b : a))
    add('race', 'blue', 'Your race', `Best: ${ordinal(best.pos)}`, `after slot ${best.slot} · finished ${ordinal(r.pos)}`,
      { ms: progress.frames.length * 700 + 4000, say: best.pos === r.pos ? (best.pos >= progress.frames[0].rows.length - 1 ? `Your best was ${ordinal(best.pos)}. Not where you wanted to be.` : `You hit ${ordinal(best.pos)} and stayed there. Respect.`) : `You peaked at ${ordinal(best.pos)} after slot ${best.slot}. Then it slipped away.`, extra: { type: 'race', frames: progress.frames, highlight: rec.id } })
    add('coaster', 'dark', 'Ups and downs', `${ordinal(mine[0].pos)} → ${ordinal(mine[mine.length - 1].pos)}`, `Low point: ${ordinal(worst.pos)} after slot ${worst.slot}`,
      { ms: 8000, say: mine[0].pos === mine[mine.length - 1].pos ? `You started ${ordinal(mine[0].pos)} and finished ${ordinal(mine[0].pos)}. Lots of ups and downs in between.` : `You went from ${ordinal(mine[0].pos)} to ${ordinal(mine[mine.length - 1].pos)}. It was a ride.`, extra: { type: 'path', points: mine.map((m) => ({ slot: m.slot, pos: m.pos })), size: progress.frames[0].rows.length, peak: { slot: best.slot, pos: best.pos }, low: { slot: worst.slot, pos: worst.pos } } })
  }
  if (rec.bestWin) add('best', 'lime', 'Best moment', `${rec.bestWin.gf}–${rec.bestWin.ga}`, `Biggest win, against ${rec.bestWin.opp}`, { say: `Your best night: ${rec.bestWin.gf} to ${rec.bestWin.ga === 0 ? 'nil' : rec.bestWin.ga} against ${rec.bestWin.opp}. They won't forget that one.` })
  if (rec.worstLoss) add('worst', 'red', 'Roughest night', `${rec.worstLoss.gf}–${rec.worstLoss.ga}`, `Heaviest defeat, to ${rec.worstLoss.opp}`, { say: `Your toughest night: ${rec.worstLoss.gf === 0 ? 'nil' : rec.worstLoss.gf} to ${rec.worstLoss.ga} against ${rec.worstLoss.opp}. We don't talk about it.` })
  else if (r.mp) add('worst', 'red', 'Roughest night', 'None', 'You never lost a game', { say: 'You never lost a single game.' })
  if (rec.victim || rec.nemesis) add('rivals', 'blue', 'Rivals', rec.victim ? rec.victim.name : rec.nemesis.name,
    rec.victim ? `Your favourite victim (+${rec.victim.gd} goals)${rec.nemesis ? ` · Nemesis: ${rec.nemesis.name}` : ''}` : `Your nemesis (${rec.nemesis.gd} goals)`,
    { say: rec.victim ? `You beat ${rec.victim.name} more than anyone.${rec.nemesis ? ` ${rec.nemesis.name} was the one who got you.` : ''}` : `${rec.nemesis.name} was the one who got you.` })
  if (rec.awards.length) add('awards', 'lime', 'Trophy cabinet', String(rec.awards.length), rec.awards.slice(0, 3).map((a) => a.title).join(' · ') + (rec.awards.length > 3 ? ' · …' : ''),
    { confetti: true, hideSub: true, say: `You picked up ${rec.awards.length} ${rec.awards.length === 1 ? 'award' : 'awards'} this season.`, extra: { type: 'list', items: rec.awards.slice(0, 4).map((a) => a.title) } })
  if (rec.predictions.played) add('predictions', 'dark', 'Predictions', `${rec.predictions.points} pts`, `${rec.predictions.exact} exact scores · ${rec.predictions.correct} right results`, { say: `${pl(rec.predictions.points, 'prediction point')}. Some good calls in there.` })
  add('persona', 'blue', 'You were', rec.persona.title, rec.persona.blurb,
    { confetti: rec.champion, say: `This season, you were ${rec.persona.title}.`, extra: rec.badges.length ? { type: 'list', items: rec.badges.slice(0, 3).map((b) => b.label) } : null })
  // The last slide is the whole season on one shareable card (drawn by cards.js 'wrapped').
  add('final', 'dark', 'Your season, in one card', rec.name, '', { say: `That was your season, ${rec.name}. Send it to the group chat.`, ms: 8000, extra: { type: 'wrapped' }, card: { kind: 'wrapped', data: playerWrapped(rec, seasonName, progress) } })
  return s
}

/**
 * The league's own recap: totals, the champion, the final table, cycles, rounds and every award.
 * Same slide shape as recapSlides, plus `card` where the shared PNG should be a real card (the table).
 */
export function leagueSlides(players, matches, seasonName, progress = null) {
  const table = computeTable(players, matches)
  const aw = computeAwards(players, matches)
  const champ = table[0]
  const s = []
  const add = (key, tone, kicker, big, sub, more = {}) => s.push({ key, tone, kicker, big, sub, ...more })
  const goals = sum(matches.map((m) => m.hg + m.ag))
  const crazy = [...matches].sort((a, b) => (b.hg + b.ag) - (a.hg + a.ag) || a.no - b.no)[0]
  const name = new Map(players.map((p) => [p.id, p.name]))
  const draws = matches.filter((m) => m.hg === m.ag).length
  const sheets = matches.filter((m) => m.hg === 0).length + matches.filter((m) => m.ag === 0).length
  const tight = matches.filter((m) => Math.abs(m.hg - m.ag) === 1).length
  add('intro', 'blue', seasonName, 'The league', 'The whole season, in numbers', { say: `${seasonName}. Here's how it all went down.` })
  add('goals', 'lime', 'Goals', String(goals), `in ${matches.length} matches · ${(goals / matches.length).toFixed(2)} a game`,
    { say: `${goals} goals scored across the season.`, extra: { type: 'bars', rows: [{ label: 'Home goals', value: sum(matches.map((m) => m.hg)), max: goals }, { label: 'Away goals', value: sum(matches.map((m) => m.ag)), max: goals }] } })
  if (crazy) add('crazy', 'dark', 'Craziest match', `${crazy.hg}–${crazy.ag}`, `${name.get(crazy.home)} v ${name.get(crazy.away)} · ${crazy.hg + crazy.ag} goals`, { say: `${crazy.hg} to ${crazy.ag}. ${name.get(crazy.home)} against ${name.get(crazy.away)}. What a game.` })
  if (aw.biggestBlowout) {
    const b = aw.biggestBlowout
    const m = matches.find((x) => x.no === b.matchNo)
    add('blowout', 'red', 'Biggest hammering', `${b.hg}–${b.ag}`, `${name.get(m.hg > m.ag ? m.home : m.away)} over ${name.get(m.hg > m.ag ? m.away : m.home)}`, { say: `${name.get(m.hg > m.ag ? m.home : m.away)} destroyed ${name.get(m.hg > m.ag ? m.away : m.home)}, ${Math.max(b.hg, b.ag)} to ${Math.min(b.hg, b.ag) === 0 ? 'nil' : Math.min(b.hg, b.ag)}. That one hurt.` })
  }
  add('numbers', 'dark', 'Also this season', String(draws), `draws · ${sheets} clean sheets · ${tight} one-goal games`,
    { say: `${pl(draws, 'draw')} and ${pl(sheets, 'clean sheet')} this season.`, extra: { type: 'bars', rows: [{ label: 'Draws', value: draws, max: matches.length }, { label: 'One-goal games', value: tight, max: matches.length }, { label: 'Clean sheets', value: sheets, max: matches.length }] } })
  if (progress?.frames.length) {
    const sealed = progress.clinchSlot
    add('race', 'blue', 'The title race', progress.leadChanges ? String(progress.leadChanges) : 'Wire to wire', progress.leadChanges ? `lead changes in ${progress.frames.length} slots` : 'one player led from the start',
      { ms: progress.frames.length * 700 + 4000, say: progress.leadChanges ? `The lead changed hands ${pl(progress.leadChanges, 'time')}.` : 'One player led from start to finish.', extra: { type: 'race', frames: progress.frames } })
    add('lines', 'dark', 'When it was won', sealed ? `Slot ${sealed}` : 'Final slot', sealed ? 'The champion could no longer be caught' : 'It went down to the last slot',
      { ms: 9000, say: sealed ? `The title was sealed in slot ${sealed}.` : 'It went all the way to the final slot.', extra: { type: 'lines', frames: progress.frames, champion: sealed ? progress.clinchId : progress.frames[progress.frames.length - 1].rows[0].id } })
  }
  if (champ && champ.mp) {
    const gap = champ.pts - (table[1]?.pts ?? 0)
    add('champion', 'lime', 'Champions', champ.name, `${champ.pts} points · ${champ.w}-${champ.d}-${champ.l}${gap > 0 ? ` · ${gap} clear` : ''}`, { confetti: true, say: `Your champion is ${champ.name}, with ${champ.pts} points.` })
    add('table', 'blue', 'Final table', champ.name, '', {
      say: 'And here is the final table.',
      extra: { type: 'table', rows: table.map((r) => ({ pos: r.pos, name: r.name, pts: r.pts, gd: r.gd })) },
      card: { kind: 'table', data: { season: seasonName, title: 'Final table', sub: `${matches.length} of ${matches.length} played`, rows: table } },
    })
  }
  if (aw.playerOfCycle.length) {
    const wins = new Map()
    for (const c of aw.playerOfCycle) wins.set(c.name, [...(wins.get(c.name) || []), c.cycle])
    const [top, cycles] = [...wins.entries()].sort((a, b) => b[1].length - a[1].length)[0]
    add('cycles', 'lime', 'Cycle kings', top, `won ${cycles.length === 1 ? 'Cycle' : 'Cycles'} ${cycles.join(' and ')}`,
      { say: `${top} was player of the cycle ${cycles.length === 1 ? 'once' : `${cycles.length} times`}.`, extra: { type: 'list', items: aw.playerOfCycle.map((c) => `Cycle ${c.cycle}: ${c.name}`) } })
  }
  if (aw.playerOfRound.length) {
    const t = new Map()
    for (const r of aw.playerOfRound) t.set(r.name, (t.get(r.name) || 0) + 1)
    const rows = [...t.entries()].sort((a, b) => b[1] - a[1])
    add('rounds', 'blue', 'Player of the Round', rows[0][0], `won ${rows[0][1]} of ${aw.playerOfRound.length} rounds`,
      { say: `${rows[0][0]} won the most rounds, ${rows[0][1]} of them.`, extra: { type: 'bars', rows: rows.slice(0, 5).map(([label, value]) => ({ label, value, max: rows[0][1] })) } })
  }
  const parade = [
    ['Golden Boot', aw.goldenBoot, (a) => `${a.value} goals`],
    ['Golden Glove', aw.goldenGlove, (a) => `${a.value.toFixed(2)} conceded a game`],
    ['Player of the Tournament', aw.playerOfTournament, () => 'Best overall'],
    ['Most Improved', aw.mostImproved, () => 'Biggest rise from first half to second'],
    ['Clean Sheet King', aw.cleanSheetKing, (a) => `${a.value} clean sheets`],
    ['Giant Killer', aw.giantKiller, (a) => `${a.value} wins over the top four`],
  ]
  const tones = ['dark', 'blue', 'lime', 'red']
  parade.forEach(([title, a, detail], i) => { if (a) add(`award-${i}`, tones[i % tones.length], title, a.name, detail(a), { confetti: true, say: `${title} goes to ${a.name}.` }) })
  add('outro', 'blue', "That's a wrap", 'See you next season', `Thanks for playing ${seasonName}`, { say: "That's the season. See you next time." })
  add('final', 'dark', 'The whole season, in one card', champ?.name ?? seasonName, '', { say: 'The whole season, on one card.', ms: 8000, extra: { type: 'wrapped' }, card: { kind: 'wrapped', data: leagueWrapped(players, matches, seasonName, progress) } })
  return s
}

/**
 * Data for the combined "whole season on one card" (cards.js drawWrapped). One for the league, one per player,
 * built from the same numbers as the slides so the card can never disagree with the story.
 */
export function leagueWrapped(players, matches, seasonName, progress = null) {
  const table = computeTable(players, matches)
  const aw = computeAwards(players, matches)
  const name = new Map(players.map((p) => [p.id, p.name]))
  const goals = sum(matches.map((m) => m.hg + m.ag))
  const crazy = [...matches].sort((a, b) => (b.hg + b.ag) - (a.hg + a.ag) || a.no - b.no)[0]
  const rounds = new Map()
  for (const r of aw.playerOfRound || []) rounds.set(r.name, (rounds.get(r.name) || 0) + 1)
  const topRound = [...rounds.entries()].sort((a, b) => b[1] - a[1])[0]
  const awards = [['Golden Boot', aw.goldenBoot], ['Golden Glove', aw.goldenGlove], ['Player of the Tournament', aw.playerOfTournament], ['Most Improved', aw.mostImproved], ['Clean Sheet King', aw.cleanSheetKing], ['Giant Killer', aw.giantKiller]]
    .filter(([, a]) => a).map(([title, a]) => ({ title, name: a.name }))
  return {
    kind: 'league', season: seasonName, champion: table[0]?.mp ? { name: table[0].name, pts: table[0].pts, record: `${table[0].w}-${table[0].d}-${table[0].l}` } : null,
    rows: table.map((r) => ({ pos: r.pos, name: r.name, pts: r.pts, gd: r.gd })),
    stats: [{ label: 'Matches', value: String(matches.length) }, { label: 'Goals', value: String(goals) }, { label: 'Lead changes', value: progress?.frames.length ? String(progress.leadChanges) : '-' }],
    moments: [crazy && `Craziest: ${name.get(crazy.home)} ${crazy.hg}–${crazy.ag} ${name.get(crazy.away)}`, topRound && `Most Player of the Round: ${topRound[0]} (${topRound[1]})`].filter(Boolean),
    awards,
  }
}

export function playerWrapped(rec, seasonName, progress = null) {
  const r = rec.row
  const path = progress?.frames.length ? progress.frames.map((f) => f.rows.find((x) => x.id === rec.id)?.pos).filter(Boolean) : []
  return {
    kind: 'player', season: seasonName, name: rec.name, pos: r.pos, champion: rec.champion, pts: r.pts, played: r.mp,
    record: `${r.w}-${r.d}-${r.l}`,
    stats: [{ label: 'Scored', value: String(r.gf) }, { label: 'Conceded', value: String(r.ga) }, { label: 'Goal diff', value: `${r.gd > 0 ? '+' : ''}${r.gd}` }],
    moments: [rec.bestWin && `Best win: ${rec.bestWin.gf}–${rec.bestWin.ga} v ${rec.bestWin.opp}`, rec.worstLoss && `Roughest: ${rec.worstLoss.gf}–${rec.worstLoss.ga} v ${rec.worstLoss.opp}`, rec.victim && `Favourite victim: ${rec.victim.name}`, rec.nemesis && `Nemesis: ${rec.nemesis.name}`].filter(Boolean),
    awards: rec.awards.slice(0, 5).map((a) => ({ title: a.title })), persona: rec.persona.title, path, size: progress?.frames[0]?.rows.length || 0,
    form: r.form,
  }
}
