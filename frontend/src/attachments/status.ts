import type { LocalAttachment } from '../local/types'
import { isLocalWorkspace } from '../local/workspace'

/** Short durability label for an attachment row. */
export function attachmentStatusLabel(
  attachment: LocalAttachment,
): string | null {
  if (isLocalWorkspace()) {
    return null
  }
  if (attachment.sync_state === 'synced') {
    return 'Synced'
  }
  if (attachment.sync_state === 'failed') {
    return 'Not synced'
  }
  return 'On this device'
}
