import { useEffect, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'

import { LoadingState } from '../components/PageState'
import { hasLocalData } from '../data/repository'
import { completeOnboarding, hasCompletedOnboarding } from './state'

/**
 * Sends a brand-new workspace to the guided tour before mounting the app
 * shell. Existing local data counts as onboarding-complete so upgrades and
 * imported workspaces do not see the first-run tour.
 */
export function OnboardingGate() {
  const navigate = useNavigate()
  const [ready, setReady] = useState(() => hasCompletedOnboarding())

  useEffect(() => {
    if (ready) {
      return
    }
    let cancelled = false
    void hasLocalData().then((hasData) => {
      if (cancelled) {
        return
      }
      if (hasData) {
        completeOnboarding()
        setReady(true)
      } else {
        navigate('/welcome', { replace: true })
      }
    })
    return () => {
      cancelled = true
    }
  }, [navigate, ready])

  if (!ready) {
    return (
      <div className="auth-screen">
        <LoadingState label="Getting things ready…" />
      </div>
    )
  }

  return <Outlet />
}
