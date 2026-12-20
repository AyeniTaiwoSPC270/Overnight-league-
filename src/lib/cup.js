// The cup: a one-off event between seasons. The admin picks the format; everything else is derived.
//
// A cup is stored as plain JSON: { id, name, format, seeds: [8 player ids, best first], results: { [tieId]: {ga, gb, pen} } }.
// Who plays whom, the group tables and the champion are all worked out from that, so the only thing the admin ever
// types is a score. `pen` ('a' | 'b') only matters when a knockout tie ends level.

export const FORMATS = {
  knockout: { name: 'Knockout', blurb: 'Quarter-finals, semi-finals, final. One game each, lose and you are out.' },
  groups: { name: 'Groups then knockout', blurb: 'Two groups of four play each other once. The top two in each go to the semi-finals.' },
}
export const ROUND_NAMES = { G: 'Group stage', QF: 'Quarter-finals', SF: 'Semi-finals', F: 'Final' }

const seed = (n) => ({ type: 'seed', n })
const win = (tie) => ({ type: 'win', tie })
const grp = (g, pos) => ({ type: 'grp', g, pos })

// Round-robin order for four teams, so each group's six games spread over three rounds.
const PAIRS = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]]
const GROUPS = { A: [0, 3, 4, 7], B: [1, 2, 5, 6] } // seeds, so both groups are balanced

/** The shape of a cup: every tie and where its two sides come from. */
function layout(format) {
  if (format === 'knockout') {
    return [
      { id: 'q1', round: 'QF', a: seed(0), b: seed(7) }, { id: 'q2', round: 'QF', a: seed(3), b: seed(4) },
      { id: 'q3', round: 'QF', a: seed(1), b: seed(6) }, { id: 'q4', round: 'QF', a: seed(2), b: seed(5) },
      { id: 's1', round: 'SF', a: win('q1'), b: win('q2') }, { id: 's2', round: 'SF', a: win('q3'), b: win('q4') },
      { id: 'f', round: 'F', a: win('s1'), b: win('s2') },
    ]
  }
  const ties = []
  for (const g of ['A', 'B']) PAIRS.forEach(([x, y], i) => ties.push({ id: `g${g}${i + 1}`, round: 'G', group: g, a: seed(GROUPS[g][x]), b: seed(GROUPS[g][y]) }))
  ties.push({ id: 's1', round: 'SF', a: grp('A', 0), b: grp('B', 1) }, { id: 's2', round: 'SF', a: grp('B', 0), b: grp('A', 1) }, { id: 'f', round: 'F', a: win('s1'), b: win('s2') })
  return ties
}

export function newCup(format, name, seeds) {
  if (!FORMATS[format]) throw new Error('Unknown cup format.')
  if (new Set(seeds).size !== 8) throw new Error('A cup needs exactly 8 different players.')
  return { id: `cup-${Date.now()}`, name: (name || '').trim() || 'Overnight Cup', format, seeds: [...seeds], results: {} }
}

/**
 * Change who is in the cup, or their seeding (and optionally its name). Any score that was played by a line-up
 * that no longer exists is dropped (and so is anything that depended on it); the rest stay.
 */
export function reseedCup(cup, seeds, name) {
  if (new Set(seeds).size !== 8 || seeds.length !== 8) throw new Error('A cup needs exactly 8 different players.')
  return prune({ ...cup, seeds: [...seeds], name: (name ?? cup.name).trim() || cup.name })
}

/** Who won a tie? null until it is played, or while a level knockout tie still needs its penalties. */
export function tieWinner(tie, knockout = tie.round !== 'G') {
  const r = tie.res
  if (!r || !tie.a || !tie.b) return null
  if (r.ga > r.gb) return tie.a
  if (r.ga < r.gb) return tie.b
  if (!knockout) return null
  return r.pen === 'a' ? tie.a : r.pen === 'b' ? tie.b : null
}

/** One group's table: points, then goal difference, then goals scored, then seed. */
export function groupTable(cup, g) {
  const ids = GROUPS[g].map((n) => cup.seeds[n])
  const rows = new Map(ids.map((id, i) => [id, { id, seed: i, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0 }]))
  for (const t of layout(cup.format).filter((x) => x.group === g)) {
    const r = cup.results?.[t.id]; if (!r) continue
    const a = rows.get(cup.seeds[t.a.n]), b = rows.get(cup.seeds[t.b.n])
    a.p++; b.p++; a.gf += r.ga; a.ga += r.gb; b.gf += r.gb; b.ga += r.ga
    if (r.ga > r.gb) { a.w++; b.l++; a.pts += 3 } else if (r.ga < r.gb) { b.w++; a.l++; b.pts += 3 } else { a.d++; b.d++; a.pts++; b.pts++ }
  }
  return [...rows.values()].map((x) => ({ ...x, gd: x.gf - x.ga })).sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.seed - y.seed)
}

const groupsDone = (cup, g) => groupTable(cup, g).every((r) => r.p === 3)

/** Every tie with its two players filled in as far as the results allow. */
export function cupTies(cup) {
  const out = []; const byId = new Map()
  for (const t of layout(cup.format)) {
    const side = (s) => {
      if (s.type === 'seed') return cup.seeds[s.n]
      if (s.type === 'win') return tieWinner(byId.get(s.tie))
      return groupsDone(cup, s.g) ? groupTable(cup, s.g)[s.pos].id : null
    }
    const x = { id: t.id, round: t.round, group: t.group, a: side(t.a), b: side(t.b), res: cup.results?.[t.id] ?? null, from: [t.a, t.b] }
    x.winner = tieWinner(x)
    x.played = !!x.res
    byId.set(x.id, x); out.push(x)
  }
  return out
}

export const cupChampion = (cup) => cupTies(cup).find((t) => t.id === 'f')?.winner ?? null

/** Text for an unresolved side, like "Winner of Quarter-final 1" or "Group A winner". */
export function placeholder(side) {
  if (side.type === 'win') return `Winner of ${side.tie === 's1' ? 'semi-final 1' : side.tie === 's2' ? 'semi-final 2' : `quarter-final ${side.tie.slice(1)}`}`
  if (side.type === 'grp') return `Group ${side.g} ${side.pos === 0 ? 'winner' : 'runner-up'}`
  return 'To be decided'
}

// Changing or removing an early result can change who plays later. Drop any later score whose line-up is no longer the one it was played for.
function prune(cup) {
  const next = { ...cup, results: { ...cup.results } }
  for (let again = true; again;) {
    again = false
    for (const x of cupTies(next)) {
      const r = next.results[x.id]
      if (r && (!x.a || !x.b || r.a !== x.a || r.b !== x.b)) { delete next.results[x.id]; again = true }
    }
  }
  return next
}

/** Save a score. Returns a new cup, or throws with a message an admin can act on. */
export function scoreTie(cup, tieId, ga, gb, pen) {
  const t = cupTies(cup).find((x) => x.id === tieId)
  if (!t) throw new Error('Unknown tie.')
  if (!t.a || !t.b) throw new Error('This game is not set yet: its earlier rounds have to finish first.')
  if (!Number.isInteger(ga) || !Number.isInteger(gb) || ga < 0 || gb < 0 || ga > 99 || gb > 99) throw new Error('Scores are whole numbers from 0 to 99.')
  const res = { ga, gb, a: t.a, b: t.b } // who played is kept, so a score never outlives the line-up it was played for
  if (t.round !== 'G' && ga === gb) { if (pen !== 'a' && pen !== 'b') throw new Error('Knockout games cannot end level: pick who won on penalties.'); res.pen = pen }
  return prune({ ...cup, results: { ...cup.results, [tieId]: res } })
}

export function clearTie(cup, tieId) {
  const results = { ...cup.results }; delete results[tieId]
  return prune({ ...cup, results })
}
