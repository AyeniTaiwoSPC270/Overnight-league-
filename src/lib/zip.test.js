import { describe, expect, it } from 'vitest'
import { crc32, makeZip } from './zip.js'

describe('zip', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('writes a zip with the right entry count, names and sizes', async () => {
    const a = new TextEncoder().encode('hello'), b = new Uint8Array(1000).fill(7)
    const z = new Uint8Array(await makeZip([{ name: 'a.txt', data: a }, { name: 'dir/é.bin', data: b }]).arrayBuffer())
    const v = new DataView(z.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    const end = z.length - 22
    expect(v.getUint32(end, true)).toBe(0x06054b50)
    expect(v.getUint16(end + 10, true)).toBe(2)
    const cdOffset = v.getUint32(end + 16, true)
    expect(v.getUint32(cdOffset, true)).toBe(0x02014b50)
    expect(v.getUint32(cdOffset + 20, true)).toBe(5)
    expect(new TextDecoder().decode(z.slice(cdOffset + 46, cdOffset + 46 + 5))).toBe('a.txt')
  })
  it('is byte-for-byte repeatable', async () => {
    const f = [{ name: 'x', data: new Uint8Array([1, 2, 3]) }]
    expect(Array.from(new Uint8Array(await makeZip(f).arrayBuffer()))).toEqual(Array.from(new Uint8Array(await makeZip(f).arrayBuffer())))
  })
})
