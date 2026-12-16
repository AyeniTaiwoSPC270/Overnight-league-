// Fake-coin bets. Pure: the page, the leaderboard and the tests share these rules, and the SQL in
// supabase/schema.sql repeats them (place_bet checks the same things). Nobody ever stakes real money.
//
// A slip has one leg (a "single") or several legs (a "multi"). A multi pays stake x every leg's odds, and
// only if every leg wins. Settlement is never stored: it is worked out from the results each time, so
// correcting a result on the Admin page fixes every slip that depended on it.

export const START_COINS = 1000
export const MIN_STAKE = 10
export const MAX_LEGS = 8

export const PICK_LABEL = { H: 'Home win', D: 'Draw', A: 'Away win', O: 'Over', U: 'Under' }

/** 'won' | 'lost' | 'pending' for one leg. */
export function legResult(leg, match) {
  if (!match || match.status !== 'final') return 'pending'
  if (leg.market === 'result') {
    const actual = match.hg > match.ag ? 'H' : match.hg === match.ag ? 'D' : 'A'
    return leg.pick === actual ? 'won' : 'lost'
  }
  const actual = match.hg + match.ag > leg.line ? 'O' : 'U'
  return leg.pick === actual ? 'won' : 'lost'
}

/** A slip is lost the moment any leg loses, even with other games still to play. */
export function slipState(slip, matchById) {
  const rs = slip.legs.map((l) => legResult(l, matchById.get(l.matchId)))
  if (rs.includes('lost')) return 'lost'
  if (rs.every((r) => r === 'won')) return 'won'
  return 'pending'
}

/** Combined odds of a list of legs, to 2 decimals (the server rounds the same way). */
export const combinedOdds = (legs) => Math.round(legs.reduce((t, l) => t * l.odds, 1) * 100) / 100

/** What a slip pays back in total when it wins (whole coins, rounded down). */
export const payout = (stake, totalOdds) => Math.floor(stake * totalOdds)

/** Wallet for one player: coins settled so far, coins tied up in open slips, and what is free to stake. */
export function wallet(slips, playerId, matchById, start = START_COINS) {
  let settled = start, open = 0
  for (const s of slips) {
    if (s.playerId !== playerId) continue
    const st = slipState(s, matchById)
    if (st === 'won') settled += payout(s.stake, s.totalOdds) - s.stake
    else if (st === 'lost') settled -= s.stake
    else open += s.stake
  }
  return { coins: settled, open, free: settled - open }
}

/** The leaderboard, richest first. Ties share a position. */
export function betBoard(players, slips, matchById, start = START_COINS) {
  const rows = players.map((p) => {
    const mine = slips.filter((s) => s.playerId === p.id)
    const states = mine.map((s) => slipState(s, matchById))
    const w = wallet(slips, p.id, matchById, start)
    const wins = mine.filter((_, i) => states[i] === 'won')
    return {
      id: p.id, name: p.name, coins: w.coins, open: w.open, profit: w.coins - start,
      bets: mine.length, won: wins.length, lost: states.filter((x) => x === 'lost').length,
      bestWin: wins.reduce((best, s) => Math.max(best, payout(s.stake, s.totalOdds) - s.stake), 0),
    }
  }).sort((a, b) => b.coins - a.coins || b.won - a.won || a.name.localeCompare(b.name))
  rows.forEach((r, i) => { r.pos = i > 0 && rows[i - 1].coins === r.coins ? rows[i - 1].pos : i + 1 })
  return rows
}

/** Checks a draft slip the way the server will. Returns an error message or null. */
export function checkSlip({ legs, stake, free }) {
  if (!legs.length) return 'Pick at least one outcome.'
  if (legs.length > MAX_LEGS) return `A slip can have at most ${MAX_LEGS} picks.`
  if (new Set(legs.map((l) => l.matchId)).size !== legs.length) return 'Only one pick per game in a multi.'
  if (!Number.isInteger(stake) || stake < MIN_STAKE) return `The smallest stake is ${MIN_STAKE} coins.`
  if (stake > free) return 'You do not have that many free coins.'
  return null
}
