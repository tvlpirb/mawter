import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { ATTACHMENT_WRITE_EVENT } from '../data/attachments'
import { syncAttachments } from '../data/attachment-sync'
import { isLocalWorkspace } from '../local/workspace'

const SYNC_INTERVAL_MS = 5 * 60 * 1000

/** Reconcile local attachment evidence with the account's server copy. */
export function AttachmentSync() {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (isLocalWorkspace()) {
      return
    }
    let cancelled = false
    let debounce = 0

    const run = async () => {
      if (cancelled) {
        return
      }
      const changed = await syncAttachments()
      if (changed && !cancelled) {
        await queryClient.invalidateQueries({ queryKey: ['attachments'] })
      }
    }

    const schedule = () => {
      window.clearTimeout(debounce)
      debounce = window.setTimeout(() => void run(), 500)
    }

    void run()
    const interval = window.setInterval(() => void run(), SYNC_INTERVAL_MS)
    window.addEventListener(ATTACHMENT_WRITE_EVENT, schedule)
    window.addEventListener('online', schedule)
    window.addEventListener('focus', schedule)
    window.addEventListener('odojournal:sync-complete', schedule)
    return () => {
      cancelled = true
      window.clearTimeout(debounce)
      window.clearInterval(interval)
      window.removeEventListener(ATTACHMENT_WRITE_EVENT, schedule)
      window.removeEventListener('online', schedule)
      window.removeEventListener('focus', schedule)
      window.removeEventListener('odojournal:sync-complete', schedule)
    }
  }, [queryClient])

  return null
}
