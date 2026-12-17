// Turns what the screenshot reader returned into the stats we store, and judges them.
// Pure and framework-free. The reader's output is untrusted: every number is clamped and checked here,
// because the AI can misread a small digit and a wrong goal minute would hand out a wrong award.

const STAT_KEYS = ['possession', 'shots', 'shotsOnTarget', 'passes', 'tackles', 'dribbles', 'fouls', 'corners', 'saves', 'xg']
export const STAT_LABELS = { possession: 'Possession', shots: 'Shots', shotsOnTarget: 'Shots on target', passes: 'Passes', tackles: 'Tackles', dribbles: 'Dribbles', fouls: 'Fouls', corners: 'Corners', saves: 'Saves', xg: 'Expected goals' }
const num = (v, max) => (Number.isFinite(Number(v)) && v !== null && v !== '' && Number(v) >= 0 && Number(v) <= max ? Number(v) : null)

/** Clean one side's stats object: only known keys, only sane numbers. */
function cleanSide(raw) {
  const out = {}
  for (const k of STAT_KEYS) {
    const v = num(raw?.[k], k === 'possession' ? 100 : k === 'xg' ? 15 : 999)
    if (v !== null) out[k] = v
  }
  return out
}

/**
 * `reading` is the reader's JSON (left/right). `swap` is true when the left team on screen is the AWAY side of
 * the game being logged. Returns { hg, ag, stats, warnings }. `stats` is what the database keeps, in home/away terms.
 */
export function readingToStats(reading, { swap = false } = {}) {
  const warnings = []
  if (!reading || reading.error) return { hg: null, ag: null, stats: null, warnings: [reading?.error || 'Nothing could be read.'] }
  const flip = (side) => (swap ? (side === 'left' ? 'right' : 'left') : side)
  const homeSide = flip('left'), awaySide = flip('right')
  const hg = num(reading[homeSide]?.goals, 30), ag = num(reading[awaySide]?.goals, 30)
  if (hg === null || ag === null) warnings.push('The score could not be read. Type it in.')

  const goals = (Array.isArray(reading.scorers) ? reading.scorers : [])
    .map((g) => ({ side: (swap ? (g.side === 'left' ? 'away' : 'home') : (g.side === 'left' ? 'home' : 'away')), minute: num(g.minute, 130), player: typeof g.player === 'string' ? g.player.slice(0, 40) : null, own: g.ownGoal === true }))
    .filter((g) => g.minute !== null && (g.side === 'home' || g.side === 'away'))
    .sort((a, b) => a.minute - b.minute)
  // Goal times only earn awards if they add up to the score. If not, keep the stats and drop the timeline.
  const timelineOk = hg !== null && ag !== null && goals.filter((g) => g.side === 'home').length === hg && goals.filter((g) => g.side === 'away').length === ag
  if (goals.length && !timelineOk && hg !== null) warnings.push('The goal times do not add up to the score, so they were not saved. Check the picture or type the score.')
  const home = cleanSide(reading.stats?.[homeSide]), away = cleanSide(reading.stats?.[awaySide])
  if (home.possession != null && away.possession != null && Math.abs(home.possession + away.possession - 100) > 3) warnings.push('Possession does not add up to 100%.')
  const hasStats = Object.keys(home).length + Object.keys(away).length > 0
  const stats = (timelineOk && goals.length) || hasStats
    ? { goals: timelineOk ? goals : [], home, away, confidence: reading.confidence || null }
    : null
  return { hg, ag, stats, warnings }
}

/** Does a stored stats object still agree with the score it sits beside? */
export function statsMatchScore(stats, hg, ag) {
  const gs = stats?.goals || []
  return gs.length === 0 || (gs.filter((g) => g.side === 'home').length === hg && gs.filter((g) => g.side === 'away').length === ag)
}

/** Score after each goal: [{minute, side, h, a}]. */
export function timeline(stats) {
  let h = 0, a = 0
  return (stats?.goals || []).map((g) => { if (g.side === 'home') h++; else a++; return { ...g, h, a } })
}

/**
 * Story of one game from the goal times. For each side: whether it led at any point, trailed at any point,
 * and so whether it bottled (led, then lost or drew) or came back (trailed, then won or drew).
 */
export function gameStory(stats, hg, ag) {
  const tl = timeline(stats)
  if (!tl.length) return null
  const side = (mine, theirs, goalsFor, goalsAgainst) => {
    const led = tl.some((t) => t[mine] > t[theirs]), trailed = tl.some((t) => t[mine] < t[theirs])
    const maxLead = Math.max(0, ...tl.map((t) => t[mine] - t[theirs])), maxDeficit = Math.max(0, ...tl.map((t) => t[theirs] - t[mine]))
    return {
      led, trailed, maxLead, maxDeficit,
      bottled: led && goalsFor <= goalsAgainst, // led and then did not win
      lostLead: led && goalsFor < goalsAgainst,
      cameBack: trailed && goalsFor >= goalsAgainst,
      wonFromBehind: trailed && goalsFor > goalsAgainst,
    }
  }
  return { home: side('h', 'a', hg, ag), away: side('a', 'h', ag, hg), first: tl[0], last: tl[tl.length - 1], tl }
}
