import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { AdminUser } from '../src/api/admin'
import { AdminPage } from '../src/pages/AdminPage'

const MIB = 1024 * 1024

const adminUser: AdminUser = {
  id: 'admin-1',
  email: 'admin@example.com',
  display_name: 'Admin Person',
  created_at: '2026-01-01T00:00:00Z',
  last_sync_at: '2026-02-01T12:30:00Z',
  access_version: 2,
  vehicle_count: 1,
  attachment_count: 0,
  attachment_usage_bytes: 0,
  attachment_quota_bytes: 50 * MIB,
  is_admin: true,
}

const memberUser: AdminUser = {
  id: 'member-1',
  email: 'member@example.com',
  display_name: null,
  created_at: '2026-01-02T00:00:00Z',
  last_sync_at: null,
  access_version: 1,
  vehicle_count: 3,
  attachment_count: 2,
  attachment_usage_bytes: 5 * MIB,
  attachment_quota_bytes: 50 * MIB,
  is_admin: false,
}

type Call = { url: string; method: string; body?: string }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubAdminApi(
  status = 200,
  detail = 'Administrator access required',
) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: unknown, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: init?.body as string | undefined })
      if (status !== 200) {
        return Promise.resolve(jsonResponse({ detail }, status))
      }
      if (url.includes('/api/v1/admin/users/') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as {
          attachment_quota_bytes: number
        }
        return Promise.resolve(
          jsonResponse({
            ...memberUser,
            attachment_quota_bytes: body.attachment_quota_bytes,
          }),
        )
      }
      return Promise.resolve(
        jsonResponse({ items: [adminUser, memberUser] }),
      )
    }),
  )
  return calls
}

function renderAdminPage() {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      <AdminPage />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AdminPage', () => {
  it('lists accounts with sync activity, usage, and quota', async () => {
    stubAdminApi()
    renderAdminPage()

    expect(await screen.findByText('admin@example.com')).toBeInTheDocument()
    expect(screen.getByText('member@example.com')).toBeInTheDocument()
    expect(screen.getByText('Admin Person · Administrator')).toBeInTheDocument()
    expect(screen.getByText('No display name')).toBeInTheDocument()
    expect(screen.getByText('3 vehicles')).toBeInTheDocument()
    expect(
      screen.getByText(/2 attachments · 5\.0 MB \(10% of quota\)/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Last sync: Never/)).toBeInTheDocument()
    expect(
      screen.getByLabelText('Attachment quota for member@example.com in MB'),
    ).toHaveValue(50)
  })

  it('saves a quota in bytes and reflects the new percentage', async () => {
    const calls = stubAdminApi()
    renderAdminPage()

    await screen.findByText('member@example.com')
    const input = screen.getByLabelText(
      'Attachment quota for member@example.com in MB',
    )
    fireEvent.change(input, { target: { value: '25' } })
    const row = input.closest('li')
    if (!row) {
      throw new Error('Quota input is not inside an account row')
    }
    fireEvent.click(within(row).getByRole('button', { name: 'Save quota' }))

    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PATCH')).toBe(true),
    )
    const patch = calls.find((call) => call.method === 'PATCH')
    expect(patch?.url).toContain('/api/v1/admin/users/member-1')
    expect(JSON.parse(String(patch?.body))).toEqual({
      attachment_quota_bytes: 25 * MIB,
    })
    expect(await screen.findByText(/20% of quota/)).toBeInTheDocument()
  })

  it('shows an access notice when the API forbids the request', async () => {
    stubAdminApi(403)
    renderAdminPage()

    expect(
      await screen.findByText('Administrator access required'),
    ).toBeInTheDocument()
    expect(screen.getByText(/ADMIN_EMAILS/)).toBeInTheDocument()
  })

  it('offers a retry when the list cannot be loaded', async () => {
    stubAdminApi(500, 'Server is unavailable')
    renderAdminPage()

    expect(await screen.findByText('Server is unavailable')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument()
  })
})
