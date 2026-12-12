import { describe, expect, it } from 'vitest'

import { urlBase64ToUint8Array } from '../src/pwa/notifications'

describe('VAPID key conversion', () => {
  it('converts a URL-safe base64 key to bytes', () => {
    expect(Array.from(urlBase64ToUint8Array('AQAB'))).toEqual([1, 0, 1])
    expect(Array.from(urlBase64ToUint8Array('AQAB-_8'))).toEqual([
      1, 0, 1, 251, 255,
    ])
  })
})
