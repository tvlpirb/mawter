import { useState } from 'react'

import { requestAppPermissions } from '../pwa/permissions'
import { useStoragePersistence } from '../pwa/storage'

type Props = {
  compact?: boolean
  /** Called after a request settles, so callers can refresh storage usage. */
  onFixed?: () => void
}

/**
 * Persistent-storage status and the single Fix action used by onboarding and
 * Settings. No other browser permission is requested until a feature needs it.
 */
export function StoragePermission({ compact = false, onFixed }: Props) {
  const storage = useStoragePersistence()
  const [fixing, setFixing] = useState(false)
  const [message, setMessage] = useState('')

  const fix = async () => {
    setFixing(true)
    setMessage('')
    try {
      const result = await requestAppPermissions()
      onFixed?.()
      if (result.persistentStorage === 'not-granted') {
        setMessage(
          'The browser did not grant persistent storage. Installing OdoJournal or adding it to your Home Screen can help, and an export is still the dependable backup.',
        )
      } else if (result.persistentStorage === 'unsupported') {
        setMessage(
          'This browser does not support persistent storage. Export an OdoJournal archive from Settings to keep a copy.',
        )
      }
    } finally {
      setFixing(false)
    }
  }

  if (storage.status === 'checking') {
    return <p className="muted">Checking storage protection…</p>
  }

  if (storage.status === 'granted') {
    return (
      <p className="storage-permission storage-permission--ok" role="status">
        Storage protection is on. The browser has been asked not to clear
        OdoJournal data automatically.
      </p>
    )
  }

  if (storage.status === 'unsupported') {
    return (
      <p className="muted">
        This browser cannot promise persistent storage. Export an OdoJournal
        archive from Settings if the records matter.
      </p>
    )
  }

  return (
    <div
      className={`storage-permission${compact ? ' storage-permission--compact' : ''}`}
    >
      <div className="storage-permission__copy">
        <p>
          <strong>Storage protection is off.</strong> The browser may clear
          this device&apos;s OdoJournal data when space runs low.
        </p>
        <p className="field__hint">
          Fix asks for persistent storage. This is the only browser permission
          OdoJournal uses; it does not ask for notifications, camera, or location.
        </p>
      </div>
      <button
        type="button"
        className="button button--primary"
        onClick={() => void fix()}
        disabled={fixing}
      >
        {fixing ? 'Fixing…' : 'Fix'}
      </button>
      {message ? (
        <p className="storage-permission__message" role="status">
          {message}
        </p>
      ) : null}
    </div>
  )
}
