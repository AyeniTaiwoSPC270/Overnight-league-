import { describe, expect, it } from 'vitest'
import { CHORDS, STEP, midi, patternFor } from './recapSound.js'
import { clipFor, clipSeconds, hashLine } from './voice.js'

describe('recap soundtrack pattern', () => {
  it('runs at 122 BPM in sixteenths and tunes A4 to 440 Hz', () => {
    expect(STEP).toBeCloseTo(60 / 122 / 4, 6)
    expect(midi(69)).toBe(440)
  })
  it('has four chords of four arpeggio notes each', () => {
    expect(CHORDS).toHaveLength(4)
    for (const c of CHORDS) expect(c.arp).toHaveLength(4)
  })
  it('a dark slide is calmer than a lime one', () => {
    const dark = patternFor('dark'), lime = patternFor('lime')
    expect(dark.cutoff).toBeLessThan(lime.cutoff); expect(dark.gain).toBeLessThan(lime.gain)
    const count = (p, f) => Array.from({ length: 16 }, (_, i) => p[f](i)).filter(Boolean).length
    expect(count(lime, 'hat')).toBeGreaterThan(count(dark, 'hat'))
    expect(count(dark, 'arp')).toBe(0)
  })
})

describe('voice clips', () => {
  it('hashes a line the same way every time and differently for different lines', () => {
    expect(hashLine('Champions: A! 9 points.')).toBe(hashLine('Champions: A! 9 points.'))
    expect(hashLine('a')).not.toBe(hashLine('b'))
    expect(hashLine('x')).toMatch(/^[0-9a-f]{8}$/)
  })
  it('finds a clip only when it was recorded', () => {
    const clips = { [hashLine('Hello')]: 2.5 }
    expect(clipFor(clips, 'Hello')).toEqual({ url: `/voice/${hashLine('Hello')}.mp3`, seconds: 2.5 })
    expect(clipFor(clips, 'Other line')).toBeNull()
    expect(clipFor(clips, undefined)).toBeNull()
  })
  it('works out a 64 kbps clip length from its size', () => expect(clipSeconds(8000)).toBe(1))
})
