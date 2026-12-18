// Sorting challenges into the lists the page shows. Pure, so it is testable.
export const OPEN_DAYS = 7 // an open or unanswered challenge fades from the board after a week

/** Splits every challenge into the sections of the page, from the point of view of `me` (a player id or ''). */
export function sortChallenges(list, me, now = Date.now()) {
  const fresh = (c) => now - new Date(c.createdAt).getTime() < OPEN_DAYS * 86400000
  const out = { forMe: [], board: [], waiting: [], accepted: [], played: [] }
  for (const c of list) {
    if (c.status === 'open' && fresh(c)) {
      if (c.to == null) out.board.push(c)
      else if (c.to === me) out.forMe.push(c)
      else out.waiting.push(c)
    } else if (c.status === 'accepted') out.accepted.push(c)
    else if (c.status === 'played') out.played.push(c)
  }
  out.played = out.played.slice(0, 8)
  return out
}

/** The two players of an accepted challenge, or null while it has no second player. */
export const sides = (c) => (c.acceptedBy ? [c.from, c.acceptedBy] : null)

/** Which tables does `me` act in: can they take, answer, cancel or log this challenge? */
export function canAct(c, me) {
  if (!me) return { take: false, answer: false, cancel: false, log: false }
  return {
    take: c.status === 'open' && c.to == null && c.from !== me,
    answer: c.status === 'open' && c.to === me,
    cancel: ['open', 'accepted'].includes(c.status) && c.from === me,
    log: c.status === 'accepted' && (c.from === me || c.acceptedBy === me),
  }
}
