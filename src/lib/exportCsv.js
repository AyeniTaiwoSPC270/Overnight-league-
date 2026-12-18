// Spreadsheet export: plain CSV, which Excel, Google Sheets and Numbers all open. Pure functions, so they are testable.

/** One CSV cell. Quotes anything with a comma, quote or line break, and defuses a leading = + - @ so a name can never run as a formula. */
export function cell(v) {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Rows (arrays) to CSV text. A leading byte-order mark makes Excel read accents and the en dash correctly. */
export function toCsv(rows) {
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** Every finished game of every season. history: [{ season, players, matches }]. */
export function resultsRows(history) {
  const rows = [['Season', 'Match', 'Slot', 'Home', 'Away', 'Home goals', 'Away goals', 'Result', 'Forfeit']]
  for (const { season, players, matches } of history) {
    const name = new Map(players.map((p) => [p.id, p.name]))
    for (const m of [...matches].sort((a, b) => a.no - b.no)) {
      if (m.hg == null || m.ag == null) continue
      rows.push([season.name, m.no, m.slot, name.get(m.home) ?? '?', name.get(m.away) ?? '?', m.hg, m.ag, m.hg > m.ag ? 'Home win' : m.hg < m.ag ? 'Away win' : 'Draw', m.forfeit ? 'Yes' : ''])
    }
  }
  return rows
}

/** The league table. table: rows from computeTable. */
export function tableRows(table) {
  return [['Pos', 'Player', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'], ...table.map((r) => [r.pos, r.name, r.mp, r.w, r.d, r.l, r.gf, r.ga, r.gd, r.pts])]
}

/** Players with their clubs in the live season. */
export function playerRows(players) {
  return [['Player', 'Clubs'], ...players.map((p) => [p.name, (p.clubs || []).join(' / ')])]
}
