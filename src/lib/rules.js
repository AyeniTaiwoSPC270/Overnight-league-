// The "How it works" share cards: three story-size cards with the rules of the competition and how the site works.
// Every number here comes from the code that enforces it (points in stats.js, bets.js, the PIN lock and the
// prediction scoring in supabase/schema.sql), so the cards cannot drift from the site.
import { MAX_LEGS, MIN_STAKE, START_COINS } from './bets.js'
import { COMPOSITE_GD_WEIGHT, MIN_GAMES_GOLDEN_GLOVE } from './stats.js'

export const POINTS = { win: 3, draw: 1, loss: 0 }
export const PREDICTION_POINTS = { exact: 3, result: 1 }
export const PIN_TRIES = 5
export const PIN_LOCK_MINUTES = 15
export const FRIENDLIES_PER_DAY = 10 // friendly_submit in supabase/migrations/20261220_friendlies_no_confirm.sql
export const LATE_MINUTE = 85 // 'late' goals in gameStats.js
export const MIN_STAT_GAMES = 3 // games with a stat before a stat award is handed out (leaderFor in gameStats.js)

/** [{ id, tab, title, sub, items: [{ head, body }] }]. `n` = number of players in the season, when known.
 *  `autoApprove` = the admin's auto mode (scores count without approval). */
export function ruleCards(n, { autoApprove = false } = {}) {
  const league = n ? `${n} players` : 'Every player'
  return [
    {
      id: 'league', tab: 'The league', title: 'How the league works', sub: 'Rules of the competition',
      items: [
        { head: 'Everyone plays everyone, twice', body: `${league}, one league. You meet every other player at home and away, in two cycles.` },
        { head: 'Slots', body: 'Matches come in slots, one game each. Not played by the deadline? A no-show loses 3–0.' },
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
        autoApprove
          ? { head: '3 · It counts straight away', body: 'The score goes on the table the moment you send it, so check it first. A wrong score? The admin can fix it.' }
          : { head: '3 · The admin approves it', body: 'Nothing counts until the admin approves it. A new submission for the same match replaces the pending one.' },
        { head: '4 · The table updates', body: 'Standings, awards and head-to-head are worked out from confirmed results only, so everything stays honest.' },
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
    {
      id: 'awards', tab: 'Awards', title: 'How awards are decided', sub: 'Player of the Round, Cycle and more',
      items: [
        { head: 'Player of the Round', body: 'One winner per slot: the best single match, by rating. A rating starts at 6, then +2 for a win, +0.5 for a draw, -1 for a loss, +0.3 per goal scored, -0.2 per goal conceded, +0.5 for a clean sheet. Beating an opponent in form going into the slot counts for up to 30% more. Range 1 to 10.' },
        { head: 'Player of the Cycle', body: `Best form over one cycle, using only that cycle's games: points per game plus ${COMPOSITE_GD_WEIGHT} times goal difference per game.` },
        { head: 'Player of the Tournament', body: 'The same measure over the whole season.' },
        { head: 'Golden Boot and Golden Glove', body: `Boot: most goals scored. Glove: fewest goals conceded per game, once you have played ${MIN_GAMES_GOLDEN_GLOVE} games.` },
        { head: 'And the rest', body: 'Most Improved, Giant Killer (most wins over the top 4), Clean Sheet King, Biggest Bully, Biggest Blowout, Wooden Spoon, Bottle Job. Ties go to whoever is listed first.' },
      ],
    },
    {
      id: 'stats', tab: 'Match stats', title: 'Screenshots and stats', sub: 'Optional, and it unlocks more awards',
      items: [
        { head: 'Add a screenshot', body: 'When you submit a score you can add a picture of the game\'s result screen. A score alone is always fine.' },
        { head: 'What it reads', body: 'Goal times, possession, shots, passes, tackles, dribbles and more. The picture is read by software, so check the numbers before you submit.' },
        { head: 'Story awards', body: `Quickest Goal. Bottler: led, then did not win. Comeback King: wins from behind. Late Show: most goals after ${LATE_MINUTE}'. Cries Late: most goals let in after ${LATE_MINUTE}'.` },
        { head: 'Stat awards', body: `Trigger Happy, Tackling Machine, Dribble King, Passing Master and Ball Hog go to the best average per game, once you have ${MIN_STAT_GAMES} games with stats.` },
        { head: 'No picture, no problem', body: 'Games without a screenshot still count for the table. They just do not count for these awards.' },
      ],
    },
    {
      id: 'friendlies', tab: 'Friendlies', title: 'Friendlies', sub: 'Play for fun, outside the league',
      items: [
        { head: 'Play any time', body: 'Any two players who have played in the league can have a friendly whenever they like.' },
        { head: 'Log it', body: 'One of you logs the score on Submit score, with your PIN. It counts straight away, and the other player does not need to confirm. A screenshot is optional here too.' },
        { head: 'Fair play', body: `Scores run from 0 to 30, and you can log up to ${FRIENDLIES_PER_DAY} friendlies a day. The admin can fix or delete any friendly.` },
        { head: 'Their own table', body: 'Friendlies have their own table and head-to-head, for the players who have played one.' },
        { head: 'Never the league', body: 'A friendly never counts towards the league table, the odds, the awards or the recaps.' },
      ],
    },
  ]
}
