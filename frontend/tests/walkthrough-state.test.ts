import { afterEach, describe, expect, it } from 'vitest'

import {
  WALKTHROUGH_STORAGE_KEY,
  armWalkthrough,
  completeWalkthrough,
  getWalkthroughStatus,
} from '../src/walkthrough/state'

afterEach(() => {
  localStorage.clear()
})

describe('walkthrough state', () => {
  it('is absent for existing workspaces', () => {
    expect(getWalkthroughStatus()).toBeNull()
  })

  it('arms after the welcome and completes when the tour ends', () => {
    armWalkthrough()
    expect(getWalkthroughStatus()).toBe('pending')
    expect(localStorage.getItem(WALKTHROUGH_STORAGE_KEY)).toBe('pending')

    completeWalkthrough()
    expect(getWalkthroughStatus()).toBe('done')
  })
})
