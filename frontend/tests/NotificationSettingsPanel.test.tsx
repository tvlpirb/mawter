import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { NotificationSettingsPanel } from '../src/components/NotificationSettingsPanel'

const settings = {
  push_enabled: false,
  email_enabled: false,
  vapid_public_key: '',
  digest_hour: 8,
  timezone: 'UTC',
  notify_due: true,
  notify_weekly: true,
  email_notifications: false,
  push_devices: 0,
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubFetch() {
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/notifications/settings')) {
      if (init?.method === 'PATCH') {
        return json({ ...settings, notify_due: false })
      }
      return json(settings)
    }
    if (url.includes('/notifications/test')) {
      return json({ push: 0, email: false })
    }
    return json({})
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('NotificationSettingsPanel', () => {
  it('explains that local workspaces cannot receive notifications', () => {
    const fetchMock = stubFetch()
    render(<NotificationSettingsPanel local signedIn={false} active />)

    expect(
      screen.getByText(/Notifications need an account/i),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('loads preferences and saves the due-reminder switch', async () => {
    const fetchMock = stubFetch()
    render(<NotificationSettingsPanel local={false} signedIn active />)

    expect(
      await screen.findByText('Push on this device'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Push is not configured on this server.'),
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByLabelText('Due and overdue service reminders'),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Save notification settings' }),
    )

    await screen.findByText('Notification settings saved.')
    const patch = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
    )
    expect(patch).toBeDefined()
    expect(JSON.parse(String((patch?.[1] as RequestInit).body))).toMatchObject({
      notify_due: false,
    })
  })

  it('reports when the test action has no channel', async () => {
    stubFetch()
    render(<NotificationSettingsPanel local={false} signedIn active />)

    await screen.findByText('Push on this device')
    fireEvent.click(
      screen.getByRole('button', { name: 'Send test notification' }),
    )

    await screen.findByText(/No active notification channel/i)
  })
})
