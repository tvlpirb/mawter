import { SignIn, useAuth } from '@clerk/react'
import { useEffect } from 'react'

import { setCurrentUserId } from '../auth/session'
import { setAuthTokenGetter } from '../auth/token'
import { AccountAccessGate } from './AccountAccessGate'
import { LinkWorkspaceScreen } from './LinkWorkspaceScreen'
import { LoadingState } from './PageState'

type Props = {
  onCancel: () => void
  onLinked: () => void
}

/**
 * Clerk-aware wrapper around the pure link screen. Registering the token
 * getter during render (not in an effect) matters: child effects run before
 * parent effects, and the screen starts its preview request in an effect.
 */
export function LinkWorkspaceGate({ onCancel, onLinked }: Props) {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth()

  useEffect(() => {
    const onUnauthorized = () => {
      void signOut()
    }
    window.addEventListener('odojournal:unauthorized', onUnauthorized)
    return () => window.removeEventListener('odojournal:unauthorized', onUnauthorized)
  }, [signOut])

  if (!isLoaded) {
    return (
      <div className="auth-screen">
        <LoadingState label="Loading…" />
      </div>
    )
  }

  if (!isSignedIn || !userId) {
    return (
      <div className="auth-screen link-workspace">
        <div className="link-workspace__signin">
          <p className="auth-screen__brand">OdoJournal</p>
          <p className="muted">
            Sign in to preview and link this on-device workspace to your
            account.
          </p>
          <SignIn routing="hash" />
          <button
            type="button"
            className="button button--ghost"
            onClick={onCancel}
          >
            Back to local workspace
          </button>
        </div>
      </div>
    )
  }

  setCurrentUserId(null)
  setAuthTokenGetter(getToken)

  return (
    <AccountAccessGate key={userId} userId={userId} onSignOut={signOut}>
      <LinkWorkspaceScreen
        userId={userId}
        getToken={getToken}
        onCancel={onCancel}
        onLinked={onLinked}
      />
    </AccountAccessGate>
  )
}
