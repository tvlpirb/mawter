import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { usePresence } from '../hooks/usePresence'

type Props = {
  open: boolean
  busy?: boolean
  onKeep: () => void
  onDelete: () => void
  onCancel: () => void
}

const EXIT_MS = 160

/**
 * Sign-out asks what to do with the account's local workspace. Keeping it lets
 * the same account restore its data on this device; deleting it removes the
 * local database and persisted cache. Neither choice affects the server.
 */
export function SignOutDialog({
  open,
  busy = false,
  onKeep,
  onDelete,
  onCancel,
}: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const { mounted, closing } = usePresence(open, EXIT_MS)

  useEffect(() => {
    if (!open) {
      return
    }
    previousFocus.current = (document.activeElement as HTMLElement | null) ?? null
    cancelRef.current?.focus()

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus.current?.focus?.()
    }
  }, [open, busy, onCancel])

  if (!mounted) {
    return null
  }

  return createPortal(
    <div
      className={`dialog-backdrop${closing ? ' dialog-backdrop--closing' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel()
        }
      }}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="signout-title"
        aria-describedby="signout-message"
      >
        <h2 id="signout-title">Sign out</h2>
        <p id="signout-message">
          Keep this device’s local workspace so this account can use it again,
          or delete it. Your account data on the server is not affected.
        </p>
        <div className="dialog-actions dialog-actions--stack">
          <button
            ref={cancelRef}
            type="button"
            className="button button--ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={onKeep}
            disabled={busy}
          >
            {busy ? 'Working…' : 'Keep local data'}
          </button>
          <button
            type="button"
            className="button button--danger"
            onClick={onDelete}
            disabled={busy}
          >
            {busy ? 'Working…' : 'Delete local data'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
