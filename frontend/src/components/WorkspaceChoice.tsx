import type { WorkspaceMode } from '../local/workspace'

type Props = {
  /** Sign-in is unavailable when this build has no Clerk publishable key. */
  accountAvailable: boolean
  onChoose: (mode: WorkspaceMode) => void
}

/**
 * One-time first-launch choice between the on-device workspace and an
 * account. The choice is remembered by the app gate. A local workspace can be
 * linked to an account later from Settings, with a merge preview first.
 */
export function WorkspaceChoice({ accountAvailable, onChoose }: Props) {
  return (
    <div className="auth-screen workspace-choice">
      <div className="workspace-choice__card">
        <p className="auth-screen__brand">OdoJournal</p>
        <h1>Where should your log live?</h1>
        <p className="workspace-choice__lead">
          You can change this later. Local data stays in this browser until you
          export or delete it.
        </p>

        <div className="workspace-choice__options">
          <section className="workspace-choice__option">
            <h2>Use on this device</h2>
            <p>
              No account or connection needed. Vehicles, fill-ups, maintenance,
              and reminders are stored in this browser only. This is not backed
              up automatically — export a CSV from Settings, or link it to an
              account later.
            </p>
            <button
              type="button"
              className="button button--primary"
              onClick={() => onChoose('local')}
            >
              Use on this device
            </button>
          </section>

          <section className="workspace-choice__option">
            <h2>Sign in to sync</h2>
            {accountAvailable ? (
              <p>
                Use an account to keep your log across devices. If you already
                have an on-device workspace, Settings can preview and link it
                to your account; the account's existing records are kept.
              </p>
            ) : (
              <p>
                Sign-in is not configured in this build. Use the on-device
                workspace.
              </p>
            )}
            <button
              type="button"
              className="button button--ghost"
              onClick={() => onChoose('account')}
              disabled={!accountAvailable}
            >
              Sign in to sync
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
