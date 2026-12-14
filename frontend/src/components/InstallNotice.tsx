import { Link } from 'react-router-dom'

import { isLocalWorkspace } from '../local/workspace'
import { usePwaInstall } from '../pwa/install'

/**
 * Local-only data in a normal iOS Safari tab is ephemeral: Safari can remove
 * website data after seven days without interaction. The installed app is the
 * durable mode, so prompt for it whenever that risk applies.
 */
export function InstallNotice() {
  const { installed, ios } = usePwaInstall()

  if (!isLocalWorkspace() || !ios || installed) {
    return null
  }

  return (
    <div className="install-notice" role="status">
      <p>
        <strong>Keep your log on this iPhone.</strong> Safari can clear
        website data after seven days without use. Add OdoJournal to your Home
        Screen to use the durable app, or export a backup from{' '}
        <Link to="/settings">Settings</Link>.
      </p>
    </div>
  )
}
