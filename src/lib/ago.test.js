import { describe, expect, it } from 'vitest'
import { ago } from './ago.js'

const now = Date.parse('2026-12-20T12:00:00Z')
const t = (sec) => new Date(now - sec * 1000).toISOString()
describe('ago', () => {
  it('words recent times', () => {
    expect(ago(t(10), now)).toBe('just now')
    expect(ago(t(5 * 60), now)).toBe('5 min ago')
    expect(ago(t(3 * 3600), now)).toBe('3 h ago')
    expect(ago(t(2 * 86400), now)).toBe('2 d ago')
  })
  it('falls back to a date after a week, and never goes negative for a clock that is slightly ahead', () => {
    expect(ago(t(10 * 86400), now)).toMatch(/Dec/)
    expect(ago(new Date(now + 5000).toISOString(), now)).toBe('just now')
  })
})
