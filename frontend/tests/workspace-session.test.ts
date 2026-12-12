import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  cancelWorkspaceLink,
  clearWorkspaceMode,
  isLocalWorkspace,
  isWorkspaceLinkPending,
  requestWorkspaceLink,
  saveWorkspaceMode,
} from '../src/local/workspace'

afterEach(() => {
  vi.restoreAllMocks()
  clearWorkspaceMode()
})

function blockStorage() {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('storage blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('storage blocked')
  })
}

describe('blocked workspace storage', () => {
  it('keeps the local workspace choice for the session', () => {
    blockStorage()
    saveWorkspaceMode('local')
    expect(isLocalWorkspace()).toBe(true)
  })

  it('keeps the account-link intent for the session', () => {
    blockStorage()
    requestWorkspaceLink()
    expect(isWorkspaceLinkPending()).toBe(true)
    cancelWorkspaceLink()
    expect(isWorkspaceLinkPending()).toBe(false)
  })
})
