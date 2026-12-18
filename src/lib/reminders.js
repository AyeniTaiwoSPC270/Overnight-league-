// WhatsApp messages for the group chat. The admin taps a button, WhatsApp opens with the text filled in,
// and they pick the group. Plain text with WhatsApp's own *bold*, so it reads well in the chat.
import { buildDigest, digestText } from './digest.js'

const fmtDeadline = (iso) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** The slot the league is on: the first one with an unplayed match. */
export const currentSlot = (matches) => matches.find((m) => m.status !== 'final')?.slot ?? null

/** [{ id, title, text }] ready to send. `url` = the site address. */
export function reminderMessages({ data, table, nameOf, url, now = Date.now() }) {
  const out = []
  const slot = currentSlot(data.matches)
  const slotRow = data.slots.find((s) => s.slot === slot)
  const pending = new Set(data.submissions.map((s) => s.matchId))
  const deadline = slotRow?.deadline ? ` Deadline: *${fmtDeadline(slotRow.deadline)}*.` : ''

  if (slot != null) {
    const games = data.matches.filter((m) => m.slot === slot)
    out.push({
      id: 'slot', title: `Slot ${slot} is up`,
      text: [`⚽ *Overnight League · Slot ${slot}*`, '', ...games.map((m) => `#${m.no} ${nameOf(m.home)} v ${nameOf(m.away)}${m.status === 'final' ? ` (${m.hg}-${m.ag})` : ''}`), '',
        `Play your game and send the score on the site.${deadline}`,
        slotRow?.startedAt ? null : '🎯 Get your predictions and bets in before the slot starts.', url].filter((x) => x != null).join('\n'),
    })
    const owed = games.filter((m) => m.status !== 'final' && !pending.has(m.id))
    if (owed.length) {
      const late = slotRow?.deadline && new Date(slotRow.deadline).getTime() < now
      out.push({
        id: 'owed', title: `Still to play (${owed.length})`,
        text: [`⏰ *Slot ${slot}: still to play*`, '', ...owed.map((m) => `• ${nameOf(m.home)} v ${nameOf(m.away)}`), '',
          late ? 'The deadline has passed. Play today or it goes down as a 3-0 forfeit.' : `Get these played and the score sent in.${deadline}`, `${url}/submit`].join('\n'),
      })
    }
  }

  // The digest of the last finished slot: results, table movement, Player of the Round and what is next.
  const last = [...new Set(data.matches.map((m) => m.slot))].sort((x, y) => x - y)
    .filter((sl) => data.matches.filter((m) => m.slot === sl).every((m) => m.status === 'final')).at(-1)
  const digest = last == null ? null : buildDigest({ players: data.players, matches: data.matches, slots: data.slots, slot: last })
  if (digest) out.push({ id: 'results', title: `Slot ${last} digest`, text: digestText(digest, url), card: `/share?card=digest&slot=${last}` })
  return out
}

export const waLink = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`
