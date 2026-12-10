import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { AuthContextProvider } from '../src/auth/AuthContextProvider'
import { SettingsPage } from '../src/pages/SettingsPage'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  const root = document.documentElement
  delete root.dataset.theme
  delete root.dataset.density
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


describe('Settings about', () => {
  it('shows the application version', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    expect(screen.getByText(`driveIQ ${__APP_VERSION__}`)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'claveranass' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: '5spokehubcap' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'CC BY 4.0' }).length).toBe(2)
  })
})

describe('Settings appearance', () => {
  it('applies the Workshop and Night shift themes', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByLabelText(/Night shift/))
    expect(document.documentElement.dataset.theme).toBe('carbon')
    expect(localStorage.getItem('driveiq.theme')).toBe('carbon')

    fireEvent.click(screen.getByLabelText(/Workshop/))
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  })

  it('applies and remembers the density preference', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByLabelText(/Comfortable/))
    expect(document.documentElement.dataset.density).toBe('comfortable')
    expect(localStorage.getItem('driveiq.density')).toBe('comfortable')

    fireEvent.click(screen.getByLabelText(/Compact/))
    expect(document.documentElement.dataset.density).toBe('compact')
    expect(localStorage.getItem('driveiq.density')).toBe('compact')
  })
})
