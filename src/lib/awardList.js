// Turns the raw awards object from stats.js into display rows. Shared by Home and Awards.
const f1 = (v) => v.toFixed(1)
const f2 = (v) => v.toFixed(2)

export function awardRows(a) {
  const one = (title, what, x, fmt = (v) => v) => (x ? { title, what, name: x.name, detail: fmt(x.value) } : { title, what, name: null })
  return [
    { group: 'Core', ...one('Golden Boot', 'Most goals scored', a.goldenBoot, (v) => `${v} goals`) },
    { group: 'Core', ...one('Golden Glove', 'Fewest conceded per game (min 5 played)', a.goldenGlove, (v) => `${f2(v)} per game`) },
    { group: 'Core', ...one('Most Improved', 'Biggest PPG rise, first half to second half', a.mostImproved, (v) => `+${f2(v)} PPG`) },
    { group: 'Core', title: 'Biggest Blowout', what: 'Largest winning margin in one match', name: a.biggestBlowout?.name ?? null, detail: a.biggestBlowout ? `${a.biggestBlowout.hg} – ${a.biggestBlowout.ag}, match ${a.biggestBlowout.matchNo}` : null },
    { group: 'Core', ...one('Player of the Tournament', 'Best overall composite', a.playerOfTournament, (v) => f2(v)) },
    { group: 'Core', ...one('Best Average Rating', 'Highest average adjusted match rating', a.bestAvgRating, (v) => f2(v)) },
    { group: 'Banter', ...one('Wooden Spoon', 'Last place in the table', a.woodenSpoon, (v) => `${v} pts`) },
    { group: 'Banter', ...one('Bottle Job', 'Biggest PPG drop, first half to second half', a.bottleJob, (v) => `-${f2(v)} PPG`) },
    { group: 'Banter', ...one('Giant Killer', 'Most wins against the current top 4', a.giantKiller, (v) => `${v} wins`) },
    { group: 'Banter', ...one('Clean Sheet King', 'Most matches without conceding', a.cleanSheetKing, (v) => `${v} clean sheets`) },
    { group: 'Banter', title: 'Biggest Bully', what: 'Largest goal difference against one opponent', name: a.biggestBully?.name ?? null, detail: a.biggestBully ? `+${a.biggestBully.gd} v ${a.biggestBully.victim}` : null },
  ]
}
export { f1, f2 }
