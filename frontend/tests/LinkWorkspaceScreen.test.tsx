import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import type {
  LinkPreview,
  LinkRun,
  LinkSkip,
} from '../src/data/workspace-link'

const mocks = vi.hoisted(() => ({
  previewWorkspaceLink: vi.fn(),
  linkWorkspace: vi.fn(),
  finishWorkspaceLink: vi.fn(),
  isCoveredSkip: vi.fn(
    (skip: { reason: string }) =>
      skip.reason === 'account_reminder' ||
      skip.reason === 'duplicate_local_reminder',
  ),
}))

vi.mock('../src/data/workspace-link', () => ({
  previewWorkspaceLink: mocks.previewWorkspaceLink,
  linkWorkspace: mocks.linkWorkspace,
  finishWorkspaceLink: mocks.finishWorkspaceLink,
  isCoveredSkip: mocks.isCoveredSkip,
}))

import { LinkWorkspaceScreen } from '../src/components/LinkWorkspaceScreen'

function counts(overrides: Partial<LinkPreview['local']> = {}) {
  return {
    vehicles: 0,
    fillUps: 0,
    maintenance: 0,
    reminders: 0,
    ...overrides,
  }
}

function preview(overrides: Partial<LinkPreview> = {}): LinkPreview {
  return {
    local: counts({ vehicles: 1, fillUps: 2 }),
    accountVehicles: 2,
    accountOnMatchedVehicles: counts({ vehicles: 1, fillUps: 1 }),
    willAdd: counts({ vehicles: 1, fillUps: 2 }),
    alreadyOnAccount: counts(),
    covered: counts(),
    skips: [],
    vehiclesToCreate: [],
    fillUpsToCreate: [],
    maintenanceToCreate: [],
    remindersToCreate: [],
    archiveVehicleIds: [],
    ...overrides,
  }
}

function run(overrides: Partial<LinkRun> = {}): LinkRun {
  return {
    created: counts({ vehicles: 1, fillUps: 2 }),
    alreadyOnAccount: counts(),
    covered: counts(),
    skips: [],
    serverRecords: {
      vehicles: new Map(),
      fillUps: new Map(),
      maintenance: new Map(),
      reminders: new Map(),
    },
    preview: preview(),
    ...overrides,
  }
}

const getToken = async () => 'test-token'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.previewWorkspaceLink.mockResolvedValue(preview())
  mocks.linkWorkspace.mockResolvedValue(run())
  mocks.finishWorkspaceLink.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('LinkWorkspaceScreen', () => {
  it('shows the preview and finishes a clean link', async () => {
    const onLinked = vi.fn()
    render(
      <LinkWorkspaceScreen
        userId="user-1"
        getToken={getToken}
        onLinked={onLinked}
        onCancel={vi.fn()}
      />,
    )

    expect(
      await screen.findByRole('heading', { name: 'Link this workspace?' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Will be added')).toBeInTheDocument()
    expect(screen.getAllByText('Vehicles').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Link workspace' }))

    await waitFor(() => expect(mocks.linkWorkspace).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(mocks.finishWorkspaceLink).toHaveBeenCalledWith(
        'user-1',
        expect.any(Object),
      ),
    )
    expect(onLinked).toHaveBeenCalledTimes(1)
  })

  it('requires an acknowledgement when a record must stay on the device', async () => {
    const blocker: LinkSkip = {
      entity: 'fill_up',
      id: 'f1',
      reason: 'odometer_order',
      message: 'This reading breaks the odometer order.',
    }
    mocks.previewWorkspaceLink.mockResolvedValue(
      preview({ skips: [blocker] }),
    )
    mocks.linkWorkspace.mockResolvedValue(run({ skips: [blocker] }))
    const onLinked = vi.fn()

    render(
      <LinkWorkspaceScreen
        userId="user-1"
        getToken={getToken}
        onLinked={onLinked}
        onCancel={vi.fn()}
      />,
    )

    const linkButton = await screen.findByRole('button', {
      name: 'Link workspace',
    })
    expect(linkButton).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(linkButton).toBeEnabled()

    fireEvent.click(linkButton)
    expect(
      await screen.findByRole('heading', { name: 'Link complete' }),
    ).toBeInTheDocument()
    expect(mocks.finishWorkspaceLink).not.toHaveBeenCalled()

    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to account' }),
    )
    await waitFor(() =>
      expect(mocks.finishWorkspaceLink).toHaveBeenCalledTimes(1),
    )
    expect(onLinked).toHaveBeenCalledTimes(1)
  })

  it('offers a retry when the preview cannot load', async () => {
    mocks.previewWorkspaceLink
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(preview())

    render(
      <LinkWorkspaceScreen
        userId="user-1"
        getToken={getToken}
        onLinked={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(
      await screen.findByRole('heading', { name: 'Could not prepare the link' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Network down')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(
      await screen.findByRole('heading', { name: 'Link this workspace?' }),
    ).toBeInTheDocument()
    expect(mocks.previewWorkspaceLink).toHaveBeenCalledTimes(2)
  })

  it('cancels back to the local workspace', async () => {
    const onCancel = vi.fn()
    render(
      <LinkWorkspaceScreen
        userId="user-1"
        getToken={getToken}
        onLinked={vi.fn()}
        onCancel={onCancel}
      />,
    )

    await screen.findByRole('heading', { name: 'Link this workspace?' })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
