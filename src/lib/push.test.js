import { describe, expect, it } from 'vitest'
import { VAPID_PUBLIC_KEY, keyBytes, needsInstall, pushSupported, subscriptionFields } from './push.js'

describe('push helpers', () => {
  it('turns the public key into the 65 bytes of an uncompressed P-256 point', () => {
    const b = keyBytes(VAPID_PUBLIC_KEY)
    expect(b).toHaveLength(65); expect(b[0]).toBe(4)
  })
  it('reads a browser subscription into the three stored strings', () => {
    expect(subscriptionFields({ toJSON: () => ({ endpoint: 'https://p/x', keys: { p256dh: 'AAA', auth: 'BBB' } }) })).toEqual({ endpoint: 'https://p/x', p256dh: 'AAA', auth: 'BBB' })
  })
  it('detects missing support and an iPhone that has not installed the site', () => {
    expect(pushSupported({ navigator: {} })).toBe(false)
    expect(pushSupported({ navigator: { serviceWorker: {} }, PushManager: function () {}, Notification: function () {} })).toBe(true)
    const iphone = { navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', standalone: false }, matchMedia: () => ({ matches: false }) }
    expect(needsInstall(iphone)).toBe(true)
    expect(needsInstall({ ...iphone, navigator: { ...iphone.navigator, standalone: true } })).toBe(false)
    expect(needsInstall({ navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14)' }, matchMedia: () => ({ matches: false }) })).toBe(false)
  })
})
