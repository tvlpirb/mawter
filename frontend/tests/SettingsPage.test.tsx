import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { AuthContextProvider } from '../src/auth/AuthContextProvider'
import { SettingsPage } from '../src/pages/SettingsPage'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Settings install', () => {
  it('shows install guidance when the browser offers no prompt', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('group', { name: 'Install app' })).toBeInTheDocument()
    expect(screen.getByText(/Add to Home screen/i)).toBeInTheDocument()
  })

  it('reports when the app is already installed', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    )

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    expect(screen.getByText(/standalone app/i)).toBeInTheDocument()
  })
})

describe('Settings sign out', () => {
  it('calls sign out when the button is pressed', () => {
    const signOut = vi.fn().mockResolvedValue(undefined)

    render(
      <AuthContextProvider value={{ signOut }}>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </AuthContextProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('hides sign out when authentication is not configured', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    expect(
      screen.queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument()
  })
})
