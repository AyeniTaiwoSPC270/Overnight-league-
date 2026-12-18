// The "How it works" share cards: three story-size cards with the rules of the competition and how the site works.
// Every number here comes from the code that enforces it (points in stats.js, bets.js, the PIN lock and the
// prediction scoring in supabase/schema.sql), so the cards cannot drift from the site.
import { MAX_LEGS, MIN_STAKE, START_COINS } from './bets.js'

export const POINTS = { win: 3, draw: 1, loss: 0 }
export const PREDICTION_POINTS = { exact: 3, result: 1 }
export const PIN_TRIES = 5
export const PIN_LOCK_MINUTES = 15

/** [{ id, tab, title, sub, items: [{ head, body }] }]. `n` = number of players in the season, when known. */
export function ruleCards(n) {
  const league = n ? `${n} players` : 'Every player'
  return [
    {
      id: 'league', tab: 'The league', title: 'How the league works', sub: 'Rules of the competition',
      items: [
        { head: 'Everyone plays everyone, twice', body: `${league}, one league. You meet every other player at home and away, in two cycles.` },
        { head: 'Slots', body: 'Matches come in slots. In each slot every player plays exactly one game.' },
        { head: `${POINTS.win} · ${POINTS.draw} · ${POINTS.loss}`, body: `A win is ${POINTS.win} points, a draw is ${POINTS.draw}, a loss is ${POINTS.loss}.` },
        { head: 'Level on points?', body: 'Goal difference, then goals scored, then the head-to-head record between the players who are level.' },
        { head: 'The title', body: 'Top of the table when the last slot is done wins the league. It can be sealed early. Awards go out at the end of the season.' },
      ],
    },
    {
      id: 'scores', tab: 'Submitting scores', title: 'How scores get in', sub: 'From final whistle to the table',
      items: [
        { head: '1 · Play your match', body: 'Play it in your slot. The Fixtures page shows who you face and when.' },
        { head: '2 · Submit the score', body: 'Open Submit score, pick the match and enter the result with your own PIN.' },
        { head: '3 · The admin approves it', body: 'Nothing counts until the admin approves it. A new submission for the same match replaces the pending one.' },
        { head: '4 · The table updates', body: 'Standings, awards and head-to-head are worked out from approved results only, so everything stays honest.' },
        { head: 'Your PIN', body: `${PIN_TRIES} wrong tries locks your account for ${PIN_LOCK_MINUTES} minutes. Forgot it? Ask the admin to set a new one.` },
      ],
    },
    {
      id: 'predict', tab: 'Predictions and bets', title: 'Predictions and bets', sub: 'Play along, for bragging rights',
      items: [
        { head: 'Predict the score', body: `Predict every match in a slot before the admin starts it. An exact score is ${PREDICTION_POINTS.exact} points, the right result is ${PREDICTION_POINTS.result}.` },
        { head: 'No peeking', body: 'Everyone else\'s picks stay hidden until the slot starts, then they lock.' },
        { head: 'Pick the champion', body: 'Back who wins the league. You can change your pick any week while the season is live.' },
        { head: `Bets: ${START_COINS.toLocaleString('en')} fake coins`, body: `Everyone starts with ${START_COINS.toLocaleString('en')} coins. Smallest stake ${MIN_STAKE}, up to ${MAX_LEGS} picks on one slip. A multi only pays if every pick wins.` },
        { head: 'No real money', body: 'Coins are for the leaderboard only. Nobody ever stakes real money.' },
      ],
    },
  ]
}
