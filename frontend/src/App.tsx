import { ClerkProvider, SignIn, useAuth } from '@clerk/react'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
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
import { clearLocalData, makePersistOptions, queryClient } from './query-client'
import { appRoutes } from './routes'
import { UnitsProvider } from './UnitsProvider'

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as
  | string
  | undefined

const router = createBrowserRouter(createRoutesFromElements(appRoutes))
const anonymousPersistOptions = makePersistOptions(null)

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

function AuthenticatedApp() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth()
  const persistOptions = useMemo(() => makePersistOptions(userId ?? null), [userId])
  const previousUser = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    setCurrentUserId(userId ?? null)
    setAuthTokenGetter(getToken)
    return () => setAuthTokenGetter(null)
  }, [userId, getToken])

  // Never show one account's cached data to another.
  useEffect(() => {
    const current = userId ?? null
    if (previousUser.current !== undefined && previousUser.current !== current) {
      void clearLocalData()
    }
    previousUser.current = current
  }, [userId])

  useEffect(() => {
    const onUnauthorized = () => {
      void signOut()
    }
    window.addEventListener('driveiq:unauthorized', onUnauthorized)
    return () => window.removeEventListener('driveiq:unauthorized', onUnauthorized)
  }, [signOut])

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
    <AuthContextProvider value={{ signOut: () => signOut() }}>
      <AppProviders persistOptions={persistOptions}>
        <RouterProvider router={router} />
      </AppProviders>
    </AuthContextProvider>
  )
}

function App() {
  if (!CLERK_PUBLISHABLE_KEY) {
    // Authentication is not configured (local development without keys).
    // The API still enforces auth; this only skips the client-side gate.
    return (
      <AppProviders persistOptions={anonymousPersistOptions}>
        <RouterProvider router={router} />
      </AppProviders>
    )
  }

  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY}>
      <AuthenticatedApp />
    </ClerkProvider>
  )
}

export default App
