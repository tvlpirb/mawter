import { ClerkProvider, SignIn, useAuth } from '@clerk/react'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
} from 'react-router-dom'

import './App.css'
import { AuthContextProvider } from './auth/AuthContextProvider'
import { setCurrentUserId } from './auth/session'
import { setAuthTokenGetter } from './auth/token'
import { CurrencyProvider } from './CurrencyProvider'
import { LoadingState } from './components/PageState'
import { SignOutDialog } from './components/SignOutDialog'
import { WorkspaceChoice } from './components/WorkspaceChoice'
import { hasLocalData } from './data/repository'
import {
  loadWorkspaceMode,
  saveWorkspaceMode,
  type WorkspaceMode,
} from './local/workspace'
import { retryPersistenceForExistingData } from './pwa/storage'
import {
  makeLocalPersistOptions,
  makePersistOptions,
  queryClient,
} from './query-client'
import { appRoutes } from './routes'
import { UnitsProvider } from './UnitsProvider'
import { applySignOutChoice, type SignOutChoice } from './workspace/sign-out'

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as
  | string
  | undefined

const router = createBrowserRouter(createRoutesFromElements(appRoutes))
const anonymousPersistOptions = makePersistOptions(null)
const localPersistOptions = makeLocalPersistOptions()

/**
 * The last account that rendered data in this tab. Kept outside the component
 * so a sign-out followed by a different sign-in still clears the previous
 * account's in-memory results.
 */
let lastSignedInUserId: string | null = null

function AppProviders({
  persistOptions,
  children,
}: {
  persistOptions: ReturnType<typeof makePersistOptions>
  children: ReactNode
}) {
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <CurrencyProvider>
        <UnitsProvider>{children}</UnitsProvider>
      </CurrencyProvider>
    </PersistQueryClientProvider>
  )
}

function SignInScreen() {
  return (
    <div className="auth-screen">
      <div className="auth-screen__brand">drive-IQ</div>
      <SignIn routing="hash" />
    </div>
  )
}

/**
 * The on-device workspace. Clerk is never initialised, no token getter is
 * registered, and every read/write goes through the local repository. The
 * only network-shaped work is the optional storage-persistence API, which is
 * not an API call.
 */
function LocalWorkspaceApp() {
  setCurrentUserId(null)
  setAuthTokenGetter(null)

  useEffect(() => {
    let cancelled = false
    const primePersistence = async () => {
      const hasData = await hasLocalData()
      if (!cancelled) {
        await retryPersistenceForExistingData(hasData)
      }
    }
    void primePersistence()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <AppProviders persistOptions={localPersistOptions}>
      <RouterProvider router={router} />
    </AppProviders>
  )
}

/** Account mode without Clerk configured (local development and tests). */
function AnonymousApp() {
  setCurrentUserId(null)
  setAuthTokenGetter(null)
  return (
    <AppProviders persistOptions={anonymousPersistOptions}>
      <RouterProvider router={router} />
    </AppProviders>
  )
}

function AuthenticatedApp() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth()
  const persistOptions = useMemo(() => makePersistOptions(userId ?? null), [userId])
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signOutBusy, setSignOutBusy] = useState(false)

  // Set synchronously so child query functions name the right workspace
  // database before their first read.
  setCurrentUserId(userId ?? null)

  useEffect(() => {
    setAuthTokenGetter(getToken)
    return () => setAuthTokenGetter(null)
  }, [getToken])

  // Clearing on a direct account switch prevents one account's in-memory
  // results from appearing under another. Sign-out is handled by the
  // keep/delete prompt instead, so `keep` is not wiped here.
  useEffect(() => {
    const current = userId ?? null
    if (current) {
      if (lastSignedInUserId && lastSignedInUserId !== current) {
        queryClient.clear()
      }
      lastSignedInUserId = current
    }
  }, [userId])

  useEffect(() => {
    const onUnauthorized = () => {
      queryClient.clear()
      void signOut()
    }
    window.addEventListener('driveiq:unauthorized', onUnauthorized)
    return () => window.removeEventListener('driveiq:unauthorized', onUnauthorized)
  }, [signOut])

  const chooseSignOut = async (choice: SignOutChoice) => {
    setSignOutBusy(true)
    try {
      await applySignOutChoice(choice, userId ?? null)
      await signOut()
    } finally {
      setSignOutBusy(false)
      setSignOutOpen(false)
    }
  }

  if (!isLoaded) {
    return (
      <div className="auth-screen">
        <LoadingState label="Loading…" />
      </div>
    )
  }

  if (!isSignedIn) {
    return <SignInScreen />
  }

  return (
    <AuthContextProvider
      value={{ signOut: () => setSignOutOpen(true) }}
    >
      <AppProviders persistOptions={persistOptions}>
        <RouterProvider router={router} />
      </AppProviders>
      <SignOutDialog
        open={signOutOpen}
        busy={signOutBusy}
        onKeep={() => void chooseSignOut('keep')}
        onDelete={() => void chooseSignOut('delete')}
        onCancel={() => setSignOutOpen(false)}
      />
    </AuthContextProvider>
  )
}

function App() {
  const [mode, setMode] = useState<WorkspaceMode | null>(() => loadWorkspaceMode())

  const chooseMode = (next: WorkspaceMode) => {
    saveWorkspaceMode(next)
    setMode(next)
  }

  if (mode === 'local') {
    return <LocalWorkspaceApp />
  }

  if (mode === null) {
    return (
      <WorkspaceChoice
        accountAvailable={Boolean(CLERK_PUBLISHABLE_KEY)}
        onChoose={chooseMode}
      />
    )
  }

  if (!CLERK_PUBLISHABLE_KEY) {
    // Authentication is not configured (local development without keys).
    // The API still enforces auth; this only skips the client-side gate.
    return <AnonymousApp />
  }

  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY}>
      <AuthenticatedApp />
    </ClerkProvider>
  )
}

export default App
