import { useEffect, useState } from 'react'

import { applyUpdate, checkForUpdates, type UpdateCheck } from '../pwa/updates'

const CHECK_INTERVAL_MS = 5 * 60_000
const FIRST_CHECK_DELAY_MS = 8_000
const DISMISSED_KEY = 'odojournal.update.dismissed'

function readDismissedBuild(): string | null {
  try {
    return sessionStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

function rememberDismissedBuild(build: string): void {
  try {
    sessionStorage.setItem(DISMISSED_KEY, build)
  } catch {
    // A blocked storage API only means the prompt can return this session.
  }
}

/**
 * A small, dismissible banner when the server is serving a different build
 * than the one this page is running. Mounted above the app so it works on the
 * welcome, sign-in, and workspace screens too.
 */
export function UpdatePrompt() {
  const [update, setUpdate] = useState<UpdateCheck | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [reloading, setReloading] = useState(false)

  useEffect(() => {
    if (!import.meta.env.PROD) {
      return
    }
    let cancelled = false
    let lastCheck = 0

    const check = async () => {
      const now = Date.now()
      if (now - lastCheck < CHECK_INTERVAL_MS) {
        return
      }
      lastCheck = now
      const result = await checkForUpdates()
      if (!cancelled && result.status === 'available') {
        // Do not re-open for a build the user already dismissed this session;
        // a newer deployment still prompts.
        if (
          result.deployed &&
          result.deployed.build === readDismissedBuild()
        ) {
          return
        }
        setUpdate(result)
        setDismissed(false)
      }
    }

    const whenVisible = () => {
      if (document.visibilityState === 'visible') {
        void check()
      }
    }
    const onManual = () => void check()

    const first = window.setTimeout(() => void check(), FIRST_CHECK_DELAY_MS)
    const interval = window.setInterval(whenVisible, CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', whenVisible)
    window.addEventListener('focus', whenVisible)
    window.addEventListener('online', whenVisible)
    window.addEventListener('odojournal:check-updates', onManual)

    return () => {
      cancelled = true
      window.clearTimeout(first)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', whenVisible)
      window.removeEventListener('focus', whenVisible)
      window.removeEventListener('online', whenVisible)
      window.removeEventListener('odojournal:check-updates', onManual)
    }
  }, [])

  if (!update || dismissed) {
    return null
  }

  const deployed = update.deployed

  return (
    <div className="update-prompt" role="status" aria-live="polite">
      <p>
        <strong>A new version is available.</strong>
        {deployed ? ` ${deployed.version} · ${deployed.build}` : ''}
      </p>
      <div className="update-prompt__actions">
        <button
          type="button"
          className="button button--primary button--sm"
          disabled={reloading}
          onClick={() => {
            setReloading(true)
            void applyUpdate()
          }}
        >
          {reloading ? 'Reloading…' : 'Reload'}
        </button>
        <button
          type="button"
          className="button button--ghost button--sm"
          onClick={() => {
            if (deployed) {
              rememberDismissedBuild(deployed.build)
            }
            setDismissed(true)
          }}
        >
          Later
        </button>
      </div>
    </div>
  )
}
