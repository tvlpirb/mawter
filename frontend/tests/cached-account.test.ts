import { afterEach, describe, expect, it } from 'vitest'

import {
  clearCachedAccount,
  loadCachedAccount,
  saveCachedAccount,
} from '../src/auth/cached-account'

afterEach(() => {
  localStorage.clear()
})

describe('cached account identity', () => {
  it('round-trips the last signed-in account', () => {
    saveCachedAccount({ id: 'user-1', name: 'Driver', email: 'd@example.com' })
    expect(loadCachedAccount()).toEqual({
      id: 'user-1',
      name: 'Driver',
      email: 'd@example.com',
    })
  })

  it('ignores malformed cache values and clears cleanly', () => {
    localStorage.setItem('odojournal.account.v1', '{not json')
    expect(loadCachedAccount()).toBeNull()
    saveCachedAccount({ id: 'user-1', name: null, email: null })
    clearCachedAccount()
    expect(loadCachedAccount()).toBeNull()
  })
})
