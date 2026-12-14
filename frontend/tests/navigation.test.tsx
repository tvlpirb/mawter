import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createMemoryRouter,
  createRoutesFromElements,
  RouterProvider,
} from 'react-router-dom'

import { navigationDirection } from '../src/navigation'
import { completeOnboarding } from '../src/onboarding/state'
import { appRoutes } from '../src/routes'
import { CurrencyProvider } from '../src/CurrencyProvider'
import { UnitsProvider } from '../src/UnitsProvider'
import { TestQueryProvider } from './test-utils'
import type { Vehicle } from '../src/api/vehicles'

const VEHICLE: Vehicle = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Civic',
  make: 'Honda',
  model: 'Civic',
  year: 2021,
  license_plate: null,
  starting_odometer_km: 1000,
  notes: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubApi(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url.includes('/health')) {
        return jsonResponse({ status: 'ok', database: 'connected' })
      }
      if (url.includes('/fill-ups')) {
        return jsonResponse({ items: [] })
      }
      if (url.endsWith(`/api/v1/vehicles/${VEHICLE.id}`)) {
        return jsonResponse(VEHICLE)
      }
      if (url.includes('/api/v1/vehicles?')) {
        return jsonResponse({ items: [VEHICLE] })
      }
      return jsonResponse({ items: [] })
    }),
  )
}

function renderApp(initialEntry = '/') {
  const router = createMemoryRouter(createRoutesFromElements(appRoutes), {
    initialEntries: [initialEntry],
  })
  render(
    <TestQueryProvider>
      <CurrencyProvider>
        <UnitsProvider>
          <RouterProvider router={router} />
        </UnitsProvider>
      </CurrencyProvider>
    </TestQueryProvider>,
  )
  return router
}

function tabLink(label: string): HTMLElement {
  // The rail and bottom tab bar each render one link per tab.
  return screen.getAllByRole('link', { name: label })[0]!
}

async function openQuickAdd(label: 'Refuel' | 'Log service'): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: 'Add record' }))
  fireEvent.click(
    await screen.findByRole('menuitem', { name: new RegExp(label) }),
  )
}

beforeEach(() => {
  localStorage.clear()
  completeOnboarding()
  sessionStorage.clear()
  delete document.documentElement.dataset.nav
  stubApi()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('persistent tab navigation', () => {
  it('skips a duplicate history entry when going back', async () => {
    const router = createMemoryRouter(createRoutesFromElements(appRoutes), {
      initialEntries: ['/', '/vehicles', '/vehicles'],
      initialIndex: 2,
    })
    render(
      <TestQueryProvider>
        <CurrencyProvider>
          <UnitsProvider>
            <RouterProvider router={router} />
          </UnitsProvider>
        </CurrencyProvider>
      </TestQueryProvider>,
    )
    await screen.findByRole('heading', { name: 'Vehicles' })

    await router.navigate(-1)

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('unwinds several identical history entries in one Back', async () => {
    const router = createMemoryRouter(createRoutesFromElements(appRoutes), {
      initialEntries: ['/', '/vehicles', '/vehicles', '/vehicles'],
      initialIndex: 3,
    })
    render(
      <TestQueryProvider>
        <CurrencyProvider>
          <UnitsProvider>
            <RouterProvider router={router} />
          </UnitsProvider>
        </CurrencyProvider>
      </TestQueryProvider>,
    )
    await screen.findByRole('heading', { name: 'Vehicles' })

    await router.navigate(-1)

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('switches tabs and marks the active tab', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))

    expect(screen.getAllByRole('link', { name: 'Vehicles' })[0]).toHaveClass(
      'nav-link--active',
    )
  })

  it('opens the fleet statistics from the Stats tab', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Insights'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/stats'))
    expect(
      await screen.findByRole('heading', { name: 'Insights' }),
    ).toBeInTheDocument()
  })

  it('returns to the deepest level reached on a tab, then re-tap resets it', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))

    // Go one level deep: the vehicle detail screen.
    fireEvent.click(await screen.findByRole('link', { name: /Civic/ }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    // Leave for Settings, then return to Vehicles.
    fireEvent.click(tabLink('Settings'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    // Tapping the active tab again resets it to the root.
    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
  })

  it('keeps the Home screen mounted while another tab is active', async () => {
    renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(screen.getByText('Garage')).toBeInTheDocument())

    // Home content stays in the document, hidden rather than unmounted.
    expect(
      screen.getByRole('heading', { name: 'OdoJournal', hidden: true }),
    ).toBeInTheDocument()
  })

  it('backs within a tab before crossing to another tab', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))

    fireEvent.click(await screen.findByRole('link', { name: /Civic/ }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    fireEvent.click(tabLink('Settings'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    // Back should stay within the Vehicles tab, not land on Settings.
    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
  })

  it('sets the view-transition direction for forward and back navigation', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(document.documentElement.dataset.nav).toBe('tab'))

    fireEvent.click(await screen.findByRole('link', { name: /Civic/ }))
    await waitFor(() =>
      expect(document.documentElement.dataset.nav).toBe('forward'),
    )

    await router.navigate(-1)
    await waitFor(() => expect(document.documentElement.dataset.nav).toBe('back'))
  })

  it('animates the in-app back link like a system back', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
    fireEvent.click(await screen.findByRole('link', { name: /Civic/ }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    const transition = vi.spyOn(document, 'startViewTransition')

    fireEvent.click(await screen.findByText('← Back'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
    expect(document.documentElement.dataset.nav).toBe('back')
    await waitFor(() => expect(transition).toHaveBeenCalled())
    transition.mockRestore()
  })

  it('scrolls to the mileage entries when opened from Home', async () => {
    const fillUp = {
      id: 'fill-1',
      vehicle_id: VEHICLE.id,
      filled_at: '2026-12-01T10:00:00',
      odometer_km: 2000,
      volume_l: 40,
      price_per_liter: 1.5,
      is_partial: false,
      station: null,
      notes: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url.includes('/health')) {
          return jsonResponse({ status: 'ok', database: 'connected' })
        }
        if (url.includes('/fill-ups')) {
          return jsonResponse({ items: [fillUp] })
        }
        if (url.endsWith(`/api/v1/vehicles/${VEHICLE.id}`)) {
          return jsonResponse(VEHICLE)
        }
        if (url.includes('/api/v1/vehicles?')) {
          return jsonResponse({ items: [VEHICLE] })
        }
        return jsonResponse({ items: [] })
      }),
    )

    const scrolledTargets: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolledTargets.push(this.id)
    } as typeof Element.prototype.scrollIntoView

    try {
      const router = renderApp('/')

      await waitFor(() => {
        const link = screen
          .queryAllByRole('link', { name: 'View all' })
          .find((item) => item.getAttribute('href')?.includes('?log=fuel'))
        expect(link).toBeDefined()
      })

      const recentLink = screen
        .getAllByRole('link', { name: 'View all' })
        .find((item) => item.getAttribute('href')?.includes('?log=fuel'))
      fireEvent.click(recentLink!)

      await waitFor(() =>
        expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
      )
      expect(router.state.location.search).toBe('?log=fuel')
      await waitFor(() =>
        expect(scrolledTargets).toContain('mileage-entries'),
      )
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('restores the previous scroll position when cancelling a form', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
    fireEvent.click(await screen.findByRole('link', { name: /Civic/ }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    const scroller = document.querySelector('.shell__content') as HTMLElement
    // Record the detail screen's scroll position, then open its edit form.
    scroller.scrollTop = 500
    fireEvent.scroll(scroller)
    fireEvent.click(await screen.findByRole('link', { name: 'Edit' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}/edit`),
    )
    expect(scroller.scrollTop).toBe(0)

    // Cancelling returns to the detail screen at the same offset.
    fireEvent.click(await screen.findByRole('link', { name: 'Cancel' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )
    expect(scroller.scrollTop).toBe(500)
  })

  it('opens a transient form at the top after an earlier scrolled visit', async () => {
    const router = renderApp('/')
    await screen.findByRole('heading', { name: 'Civic' })

    const scroller = document.querySelector('.shell__content') as HTMLElement
    await openQuickAdd('Refuel')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/vehicles/${VEHICLE.id}/fill-ups/new`,
      ),
    )

    // Leave a saved offset for this form URL.
    scroller.scrollTop = 400
    fireEvent.scroll(scroller)
    fireEvent.click(await screen.findByText('Cancel'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))

    await openQuickAdd('Refuel')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/vehicles/${VEHICLE.id}/fill-ups/new`,
      ),
    )
    expect(scroller.scrollTop).toBe(0)
  })

  it('returns to the tab you came from when pressing back', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Insights'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/stats'))

    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('returns Home from any tab root instead of the previous tab', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
    fireEvent.click(tabLink('Insights'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/stats'))
    fireEvent.click(tabLink('Activity'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/activity'))

    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('sends a root-to-root back to Home even without the replace rule', async () => {
    const router = renderApp('/')

    // Build a history where every root was pushed, as older sessions did.
    await router.navigate('/vehicles')
    await router.navigate('/stats')
    await router.navigate('/service')
    await waitFor(() => expect(router.state.location.pathname).toBe('/service'))

    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('returns to Home from a stats screen opened from Home', async () => {
    const router = renderApp('/')

    await router.navigate(`/vehicles/${VEHICLE.id}/stats`, {
      state: { from: 'home' },
    })
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}/stats`),
    )

    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('returns Home when cancelling a fill-up opened from the Home FAB', async () => {
    const router = renderApp('/')

    // Wait for the vehicle to load so the FAB targets the fill-up form.
    await screen.findByRole('heading', { name: 'Civic' })
    await openQuickAdd('Refuel')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/vehicles/${VEHICLE.id}/fill-ups/new`,
      ),
    )

    fireEvent.click(await screen.findByText('Cancel'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('does not remember a cancelled form as the tab level', async () => {
    const router = renderApp('/')

    await screen.findByRole('heading', { name: 'Civic' })
    await openQuickAdd('Refuel')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/vehicles/${VEHICLE.id}/fill-ups/new`,
      ),
    )
    fireEvent.click(await screen.findByText('Cancel'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/vehicles'),
    )
  })

  it('returns to the Maintenance tab after cancelling add maintenance', async () => {
    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
    fireEvent.click(await screen.findByRole('link', { name: /Civic/ }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )

    fireEvent.click(await screen.findByRole('tab', { name: 'Maintenance' }))
    const addLinks = await screen.findAllByRole('link', { name: 'Log service' })
    fireEvent.click(addLinks[0])
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/vehicles/${VEHICLE.id}/maintenance/new`,
      ),
    )

    fireEvent.click(await screen.findByText('Cancel'))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vehicles/${VEHICLE.id}`),
    )
    expect(
      (await screen.findByRole('tab', { name: 'Maintenance' })).getAttribute(
        'aria-selected',
      ),
    ).toBe('true')
  })

  it('does not refetch a tab when returning to it', async () => {
    const fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input)
      if (url.includes('/health')) {
        return jsonResponse({ status: 'ok', database: 'connected' })
      }
      if (url.includes('/fill-ups')) {
        return jsonResponse({ items: [] })
      }
      if (url.includes('/api/v1/vehicles?')) {
        return jsonResponse({ items: [VEHICLE] })
      }
      if (url.endsWith(`/api/v1/vehicles/${VEHICLE.id}`)) {
        return jsonResponse(VEHICLE)
      }
      return jsonResponse({ items: [] })
    })
    vi.stubGlobal('fetch', fetchMock)

    const router = renderApp('/')

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))
    await screen.findByRole('link', { name: /Civic/ })

    fireEvent.click(tabLink('Settings'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))

    fireEvent.click(tabLink('Vehicles'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/vehicles'))

    const listCalls = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes('/api/v1/vehicles?'),
    )
    expect(listCalls).toHaveLength(1)
  })
})

describe('navigationDirection', () => {
  it('treats a push within a tab as forward', () => {
    expect(navigationDirection('/vehicles', '/vehicles/abc', 'PUSH')).toBe('forward')
  })

  it('treats a pop within a tab as back', () => {
    expect(navigationDirection('/vehicles/abc', '/vehicles', 'POP')).toBe('back')
  })

  it('cross-fades when the tab changes', () => {
    expect(navigationDirection('/vehicles/abc', '/settings', 'PUSH')).toBe('tab')
    expect(navigationDirection('/settings', '/vehicles', 'POP')).toBe('tab')
  })

  it('cross-fades replaces and the first entry', () => {
    expect(navigationDirection('/vehicles/new', '/vehicles', 'REPLACE')).toBe('tab')
    expect(navigationDirection(null, '/', 'POP')).toBe('tab')
  })
})
