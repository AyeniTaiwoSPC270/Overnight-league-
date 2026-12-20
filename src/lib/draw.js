// The live draw. The admin runs a draw on a full screen; the result is worked out up front (random, then locked), and
// revealed one step at a time. Only the steps already revealed are ever written to the shared row, so nobody can peek.

/** A fair shuffle (Fisher–Yates). `rand` is injectable so tests are repeatable. */
export function shuffle(items, rand = Math.random) {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

// Every draw is a list of steps: { title, big, sub }. `big` is the thing revealed.
// Season draw: the order decides each player's number, and the circle-method schedule follows from the numbers.
export function seasonDrawSteps(order, nameOf) {
  return order.map((id, i) => ({ title: `Player ${i + 1}`, big: nameOf(id), sub: i === 0 ? 'The fixed seat in the schedule' : '' }))
}

const KNOCKOUT_TIES = [[0, 7], [3, 4], [1, 6], [2, 5]] // seed indexes, as in cup.js
const GROUP_SEEDS = { A: [0, 3, 4, 7], B: [1, 2, 5, 6] }

/** Cup draw: seeds are drawn one at a time; the sub-line says where each one lands. */
export function cupDrawSteps(order, format, nameOf) {
  return order.map((id, i) => {
    let sub
    if (format === 'knockout') {
      const t = KNOCKOUT_TIES.findIndex((p) => p.includes(i))
      sub = `Quarter-final ${t + 1}, against seed ${KNOCKOUT_TIES[t].find((x) => x !== i) + 1}`
    } else sub = `Group ${GROUP_SEEDS.A.includes(i) ? 'A' : 'B'}`
    return { title: `Seed ${i + 1}`, big: nameOf(id), sub }
  })
}

/** Cycle reveal: every match of the cycle, slot by slot. Nothing is random, it only unveils the schedule. */
export function cycleRevealSteps(matches, cycle, nameOf) {
  return matches.filter((m) => m.cycle === cycle).sort((a, b) => a.slot - b.slot || a.no - b.no)
    .map((m) => ({ title: `Slot ${m.slot}`, big: `${nameOf(m.home)} v ${nameOf(m.away)}`, sub: `Match ${m.no}` }))
}

/** What is written to the shared row: only the steps shown so far. */
export function publicDraw(draw, shown) {
  return { id: draw.id, title: draw.title, style: draw.style, total: draw.steps.length, shown: draw.steps.slice(0, shown), at: Date.now() }
}

/** A row read from storage, or null if it is missing or damaged. */
export function parseLiveDraw(text) {
  try {
    const v = typeof text === 'string' ? JSON.parse(text || 'null') : text
    if (!v || typeof v !== 'object' || !Array.isArray(v.shown) || !v.id) return null
    return { id: String(v.id), title: String(v.title || 'Live draw'), style: v.style === 'cards' ? 'cards' : 'balls', total: Number(v.total) || v.shown.length,
      shown: v.shown.filter((s) => s && typeof s.big === 'string').map((s) => ({ title: String(s.title || ''), big: s.big, sub: String(s.sub || '') })), at: Number(v.at) || 0 }
  } catch { return null }
}
