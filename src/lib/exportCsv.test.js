import { describe, expect, it } from 'vitest'
import { cell, playerRows, resultsRows, tableRows, toCsv } from './exportCsv.js'

describe('csv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(cell('a,b')).toBe('"a,b"')
    expect(cell('say "hi"')).toBe('"say ""hi"""')
    expect(cell('x\ny')).toBe('"x\ny"')
    expect(cell(null)).toBe('')
    expect(cell(0)).toBe('0')
  })
  it('defuses spreadsheet formulas but keeps negative numbers', () => {
    expect(cell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(cell('@cmd')).toBe("'@cmd")
    expect(cell(-3)).toBe('-3')
    expect(cell('-3')).toBe('-3')
  })
  it('starts with a byte-order mark and ends rows with CRLF', () => {
    expect(toCsv([['a', 'b'], [1, 2]])).toBe('\uFEFFa,b\r\n1,2\r\n')
  })
})

describe('exports', () => {
  const history = [{ season: { name: 'Season 1' }, players: [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bo, Jr' }], matches: [
    { no: 2, slot: 1, home: 'b', away: 'a', hg: 0, ag: 3, forfeit: 'home' }, { no: 1, slot: 1, home: 'a', away: 'b', hg: 2, ag: 2 }, { no: 3, slot: 2, home: 'a', away: 'b', hg: null, ag: null },
  ] }]
  it('lists finished games in match order with a result label', () => {
    const r = resultsRows(history)
    expect(r).toHaveLength(3)
    expect(r[1]).toEqual(['Season 1', 1, 1, 'Ada', 'Bo, Jr', 2, 2, 'Draw', ''])
    expect(r[2]).toEqual(['Season 1', 2, 1, 'Bo, Jr', 'Ada', 0, 3, 'Away win', 'Yes'])
  })
  it('builds table and player rows', () => {
    expect(tableRows([{ pos: 1, name: 'Ada', mp: 1, w: 1, d: 0, l: 0, gf: 2, ga: 0, gd: 2, pts: 3 }])[1]).toEqual([1, 'Ada', 1, 1, 0, 0, 2, 0, 2, 3])
    expect(playerRows([{ name: 'Ada', clubs: ['Real', 'Inter'] }])[1]).toEqual(['Ada', 'Real / Inter'])
  })
})
