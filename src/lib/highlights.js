// Turns what the screenshot reader returned into the stats we store, and judges them.
// Pure and framework-free. The reader's output is untrusted: every number is clamped and checked here,
// because the AI can misread a small digit and a wrong goal minute would hand out a wrong award.

const STAT_KEYS = ['possession', 'shots', 'shotsOnTarget', 'passes', 'tackles', 'tacklesWon', 'dribbles', 'interceptions', 'fouls', 'offsides', 'corners', 'saves', 'xg', 'dribbleSuccess', 'shotAccuracy', 'passAccuracy']
export const STAT_LABELS = { possession: 'Possession', shots: 'Shots', shotsOnTarget: 'Shots on target', passes: 'Passes', tackles: 'Tackles', tacklesWon: 'Tackles won', dribbles: 'Dribbles', interceptions: 'Interceptions', fouls: 'Fouls', offsides: 'Offsides', corners: 'Corners', saves: 'Saves', xg: 'Expected goals', dribbleSuccess: 'Dribble success', shotAccuracy: 'Shot accuracy', passAccuracy: 'Pass accuracy' }
const num = (v, max) => (Number.isFinite(Number(v)) && v !== null && v !== '' && Number(v) >= 0 && Number(v) <= max ? Number(v) : null)

// Printed labels that mean one of our standard stats, so a row read from any tab also fills the headline numbers.
const LABEL_KEYS = { 'possession %': 'possession', possession: 'possession', shots: 'shots', 'shots on target': 'shotsOnTarget', passes: 'passes', 'total passes': 'passes', tackles: 'tackles', 'tackles won': 'tacklesWon', dribbles: 'dribbles', interceptions: 'interceptions', fouls: 'fouls', 'fouls committed': 'fouls', offsides: 'offsides', offside: 'offsides', corners: 'corners', saves: 'saves', 'expected goals': 'xg', 'dribble success rate': 'dribbleSuccess', 'shot accuracy': 'shotAccuracy', 'pass accuracy': 'passAccuracy' }
const norm = (l) => String(l || '').trim().toLowerCase()

/** Every labelled row the reader saw, cleaned: a short label and two sane numbers (either may be missing). Capped so a bad read cannot bloat a game. */
function cleanRows(raw) {
  const seen = new Set(), out = []
  for (const r of Array.isArray(raw) ? raw : []) {
    const label = typeof r?.label === 'string' ? r.label.trim().slice(0, 40) : ''
    const left = num(r?.left, 9999), right = num(r?.right, 9999)
    if (!label || (left === null && right === null) || seen.has(norm(label))) continue
    seen.add(norm(label)); out.push({ label, left, right })
    if (out.length >= 45) break
  }
  return out
}

/** Clean one side's stats object: only known keys, only sane numbers. */
function cleanSide(raw) {
  const out = {}
  for (const k of STAT_KEYS) {
    const v = num(raw?.[k], ['possession', 'dribbleSuccess', 'shotAccuracy', 'passAccuracy'].includes(k) ? 100 : k === 'xg' ? 15 : 999)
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
  for (const [name, side] of [['home', home], ['away', away]]) {
    if (side.shotsOnTarget != null && side.shots != null && side.shotsOnTarget > side.shots) { warnings.push(`${name === 'home' ? 'Home' : 'Away'} shots on target is more than shots, so shots were dropped. Check the picture.`); delete side.shots; delete side.shotsOnTarget }
    if (side.tacklesWon != null && side.tackles != null && side.tacklesWon > side.tackles) { warnings.push(`${name === 'home' ? 'Home' : 'Away'} tackles won is more than tackles, so both were dropped.`); delete side.tackles; delete side.tacklesWon }
  }
  // Rows from any tab also fill the standard stats that the headline views and awards use (first source wins).
  const rows = cleanRows(reading.rows)
  for (const r of rows) {
    const key = LABEL_KEYS[norm(r.label)]
    if (!key) continue
    const [h, a] = swap ? [r.right, r.left] : [r.left, r.right]
    if (home[key] == null && h != null) home[key] = h
    if (away[key] == null && a != null) away[key] = a
  }
  const hasStats = Object.keys(home).length + Object.keys(away).length > 0
  // `rows` are stored home/away (not left/right) so a game reads the same whichever way the screen was framed.
  const outRows = rows.map((r) => (swap ? { label: r.label, home: r.right, away: r.left } : { label: r.label, home: r.left, away: r.right }))
  const stats = (timelineOk && goals.length) || hasStats || outRows.length
    ? { goals: timelineOk ? goals : [], home, away, rows: outRows, confidence: reading.confidence || null }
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

/** How much a reading tells us: goal times plus stats numbers. Used to pick which picture to keep. */
export function readingWeight(r) {
  if (!r || r.error) return 0
  const n = (o) => Object.values(o || {}).filter((v) => v != null).length
  return (Array.isArray(r.scorers) ? r.scorers.length : 0) * 2 + n(r.stats?.left) + n(r.stats?.right) + (Array.isArray(r.rows) ? r.rows.length : 0)
}

/**
 * Several screens of one game (results, stats, highlights) each give a partial reading. Merge them into one:
 * the score comes from the first picture that has one, the goal list from the picture with the most goals
 * (screens repeat the same goals, so they are never added together), and each stat from the first picture that shows it.
 */
export function mergeReadings(readings) {
  const good = (readings || []).filter((r) => r && !r.error)
  if (!good.length) return readings?.[0] || { error: 'Nothing could be read.' }
  const side = (k) => ({ team: good.find((r) => r[k]?.team)?.[k].team ?? null, goals: good.find((r) => r[k]?.goals != null)?.[k].goals ?? null })
  const scorers = good.map((r) => r.scorers || []).sort((a, b) => b.length - a.length)[0]
  const stat = (k) => { const out = {}; for (const r of good) for (const [key, v] of Object.entries(r.stats?.[k] || {})) if (out[key] == null && v != null) out[key] = v; return out }
  const rank = { high: 3, medium: 2, low: 1 }
  const confidence = good.map((r) => r.confidence).sort((a, b) => (rank[a] || 0) - (rank[b] || 0))[0] || null // the weakest picture sets it
  // Rows from different tabs are different rows; a label seen twice keeps its first reading.
  const rows = [], have = new Set()
  for (const r of good) for (const row of r.rows || []) if (row?.label && !have.has(norm(row.label))) { have.add(norm(row.label)); rows.push(row) }
  return { left: side('left'), right: side('right'), scorers, stats: { left: stat('left'), right: stat('right') }, rows, confidence }
}
