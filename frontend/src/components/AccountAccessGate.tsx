import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

import { getCurrentAccount } from '../api/account'
import { ApiError, errorMessage } from '../api/client'
import { LoadingState } from './PageState'

type Status = 'checking' | 'ready' | 'invite' | 'error'

type Props = {
  children: ReactNode
  onSignOut: () => void | Promise<void>
}

/**
 * Confirms that the signed-in Clerk identity has a Mawter account before the
 * app or sync engine starts. When registration is closed, a valid single-use
 * invite code claims the account (ADR 0026).
 */
export function AccountAccessGate({ children, onSignOut }: Props) {
  const [status, setStatus] = useState<Status>('checking')
  const [error, setError] = useState('')
  const [claimError, setClaimError] = useState('')
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const check = async () => {
    setStatus('checking')
    setError('')
    try {
      await getCurrentAccount()
      setStatus('ready')
    } catch (checkError) {
      if (checkError instanceof ApiError && checkError.status === 403) {
        setClaimError('')
        setStatus('invite')
      } else {
        setError(errorMessage(checkError))
        setStatus('error')
      }
    }
  }

  useEffect(() => {
    void check()
  }, [])

  const claim = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!code.trim()) {
      return
    }
    setSubmitting(true)
    setClaimError('')
    try {
      await getCurrentAccount(code)
      setStatus('ready')
    } catch (claimFailure) {
      setClaimError(errorMessage(claimFailure))
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'ready') {
    return <>{children}</>
  }

  if (status === 'checking') {
    return (
      <div className="auth-screen">
        <div className="auth-screen__brand">Mawter</div>
        <LoadingState label="Checking your account…" />
      </div>
    )
  }

  return (
    <div className="auth-screen registration-gate">
      <div className="workspace-choice__card">
        <p className="auth-screen__brand">Mawter</p>
        {status === 'error' ? (
          <>
            <h1>Couldn’t check your account</h1>
            <p className="muted" role="alert">
              {error}
            </p>
            <div className="header-actions">
              <button
                type="button"
                className="button button--primary"
                onClick={() => void check()}
              >
                Try again
              </button>
              <button
                type="button"
                className="button button--ghost"
                onClick={() => void onSignOut()}
              >
                Sign out
              </button>
            </div>
          </>
        ) : (
          <>
            <h1>An invite is required</h1>
            <p className="muted">
              New accounts are invite-only right now. Enter the code an
              administrator gave you. Existing accounts can sign in as usual.
            </p>
            <form className="registration-gate__form" onSubmit={(event) => void claim(event)}>
              <label className="field">
                <span>Invite code</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  autoFocus
                />
              </label>
              {claimError ? (
                <p className="field__error" role="alert">
                  {claimError}
                </p>
              ) : null}
              <div className="header-actions">
                <button
                  type="submit"
                  className="button button--primary"
                  disabled={submitting || !code.trim()}
                >
                  {submitting ? 'Checking…' : 'Continue'}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => void onSignOut()}
                >
                  Sign out
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
