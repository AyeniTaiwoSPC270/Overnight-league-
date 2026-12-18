// The slot digest: one summary of a finished slot for the group chat, as a card and as WhatsApp text.
// Results, how the table moved, Player of the Round, and what is next. Pure functions.
import { computeAwards, computeTable } from './stats.js'

const fmtWhen = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' })

/**
 * players: [{id,name}], matches: every match of the season, slots: [{slot, deadline}], slot: the finished slot to report.
 * Returns null when the slot has no games or is not finished yet.
 */
export function buildDigest({ players, matches, slots = [], slot, seasonName = '' }) {
  const games = matches.filter((m) => m.slot === slot).sort((a, b) => a.no - b.no)
  if (!games.length || games.some((m) => m.status !== 'final')) return null
  const name = new Map(players.map((p) => [p.id, p.name]))
  const finals = matches.filter((m) => m.status === 'final')
  const before = computeTable(players, finals.filter((m) => m.slot < slot))
  const after = computeTable(players, finals.filter((m) => m.slot <= slot))
  const posBefore = new Map(before.map((r) => [r.id, r.pos]))
  const hadGames = before.some((r) => r.mp > 0)
  const por = computeAwards(players, finals.filter((m) => m.slot <= slot)).playerOfRound?.find((r) => r.slot === slot) ?? null
  const nextSlot = [...new Set(matches.filter((m) => m.status !== 'final').map((m) => m.slot))].sort((a, b) => a - b)[0] ?? null
  const nextGames = nextSlot == null ? [] : matches.filter((m) => m.slot === nextSlot).sort((a, b) => a.no - b.no)
  const deadline = slots.find((s) => s.slot === nextSlot)?.deadline ?? null
  return {
    season: seasonName, slot,
    results: games.map((m) => ({ no: m.no, home: name.get(m.home), away: name.get(m.away), hg: m.hg, ag: m.ag, forfeit: !!m.forfeit })),
    table: after.map((r) => ({ pos: r.pos, name: r.name, pts: r.pts, gd: r.gd, mp: r.mp, move: hadGames && r.mp > 0 ? posBefore.get(r.id) - r.pos : 0 })),
    potr: por ? { name: por.name, rating: Number(por.value.toFixed(1)), matchNo: por.matchNo } : null,
    next: nextSlot == null ? null : { slot: nextSlot, games: nextGames.map((m) => ({ home: name.get(m.home), away: name.get(m.away) })), deadline },
  }
}

const arrow = (move) => (move > 0 ? ` ▲${move}` : move < 0 ? ` ▼${-move}` : '')

/** The WhatsApp message (WhatsApp's own *bold*). `url` is the site address. */
export function digestText(d, url) {
  const lines = [`📰 *Overnight League · Slot ${d.slot} digest*`, '', '*Results*',
    ...d.results.map((r) => `${r.home} ${r.hg}-${r.ag} ${r.away}${r.forfeit ? ' (forfeit)' : ''}`), '']
  if (d.potr) lines.push(`⭐ *Player of the Round:* ${d.potr.name} (${d.potr.rating})`, '')
  lines.push('*Table*', ...d.table.map((r) => `${r.pos}. ${r.name} · ${r.pts} pt${r.pts === 1 ? '' : 's'} (${r.gd > 0 ? '+' : ''}${r.gd})${arrow(r.move)}`), '')
  if (d.next) {
    lines.push(`*Next: Slot ${d.next.slot}*`, ...d.next.games.map((g) => `${g.home} v ${g.away}`))
    if (d.next.deadline) lines.push(`Deadline: ${fmtWhen(d.next.deadline)}`)
    lines.push('')
  } else lines.push('That was the last slot of the season. 🏆', '')
  lines.push(url)
  return lines.join('\n')
}
