import { useEffect, useRef, useState } from 'react'

import { errorMessage } from '../api/client'
import { setCurrentUserId } from '../auth/session'
import { setAuthTokenGetter } from '../auth/token'
import {
  finishWorkspaceLink,
  isCoveredSkip,
  linkWorkspace,
  previewWorkspaceLink,
  type LinkCounts,
  type LinkPreview,
  type LinkRun,
  type LinkSkip,
} from '../data/workspace-link'
import { LoadingState } from './PageState'

type Props = {
  userId: string
  getToken: () => Promise<string | null>
  onLinked: () => void
  onCancel: () => void
}

type Phase = 'loading' | 'preview' | 'applying' | 'result'

const ENTITY_LABELS: Record<LinkSkip['entity'], string> = {
  vehicle: 'Vehicle',
  fill_up: 'Fill-up',
  maintenance: 'Maintenance',
  reminder: 'Reminder',
}

const COUNT_LABELS: Array<[keyof LinkCounts, string]> = [
  ['vehicles', 'Vehicles'],
  ['fillUps', 'Fill-ups'],
  ['maintenance', 'Maintenance'],
  ['reminders', 'Reminders'],
]

function Counts({ counts }: { counts: LinkCounts }) {
  return (
    <dl className="link-workspace__counts">
      {COUNT_LABELS.map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>{counts[key]}</dd>
        </div>
      ))}
    </dl>
  )
}

function SkipList({ skips }: { skips: LinkSkip[] }) {
  if (skips.length === 0) {
    return null
  }
  return (
    <ul className="link-workspace__skips">
      {skips.map((entry, index) => (
        <li key={`${entry.entity}:${entry.id}:${index}`}>
          <strong>
            {ENTITY_LABELS[entry.entity]}
            {isCoveredSkip(entry) ? ' (kept on device)' : ''}
          </strong>{' '}
          {entry.message}
        </li>
      ))}
    </ul>
  )
}

/**
 * Pure link preview and upload screen (no Clerk import) so the data flow can
 * be tested with an injected user id and token getter.
 */
export function LinkWorkspaceScreen({
  userId,
  getToken,
  onLinked,
  onCancel,
}: Props) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [preview, setPreview] = useState<LinkPreview | null>(null)
  const [result, setResult] = useState<LinkRun | null>(null)
  const [error, setError] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [progress, setProgress] = useState({
    done: 0,
    total: 0,
    label: 'Preparing…',
  })
  const getTokenRef = useRef(getToken)

  useEffect(() => {
    getTokenRef.current = getToken
  }, [getToken])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setCurrentUserId(null)
      setAuthTokenGetter(getTokenRef.current)
      try {
        const next = await previewWorkspaceLink()
        if (!cancelled) {
          setPreview(next)
          setPhase('preview')
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(errorMessage(loadError))
          setPhase('preview')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [attempt])

  const blockingSkips =
    preview?.skips.filter((entry) => !isCoveredSkip(entry)) ?? []
  const needsAcknowledgement = blockingSkips.length > 0

  const finish = async (run: LinkRun) => {
    setFinishing(true)
    setError('')
    try {
      await finishWorkspaceLink(userId, run.serverRecords)
      onLinked()
    } catch (finishError) {
      setError(errorMessage(finishError))
    } finally {
      setFinishing(false)
    }
  }

  const confirm = async () => {
    if (!preview) {
      return
    }
    setPhase('applying')
    setError('')
    try {
      const run = await linkWorkspace((done, total, label) => {
        setProgress({ done, total, label })
      })
      setResult(run)
      const remaining = run.skips.filter((entry) => !isCoveredSkip(entry))
      if (remaining.length === 0) {
        await finish(run)
      } else {
        setPhase('result')
      }
    } catch (applyError) {
      setError(errorMessage(applyError))
      setPhase('preview')
    }
  }

  if (phase === 'loading') {
    return (
      <div className="auth-screen link-workspace">
        <div className="link-workspace__card">
          <LoadingState label="Reading this workspace…" />
        </div>
      </div>
    )
  }

  if (!preview) {
    return (
      <div className="auth-screen link-workspace">
        <div className="link-workspace__card">
          <p className="auth-screen__brand">OdoJournal</p>
          <h1>Could not prepare the link</h1>
          {error ? (
            <div className="alert" role="alert">
              {error}
            </div>
          ) : null}
          <div className="form-actions">
            <button
              type="button"
              className="button button--ghost"
              onClick={onCancel}
            >
              Back to local workspace
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                setError('')
                setPhase('loading')
                setAttempt((value) => value + 1)
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  const active = result ?? null

  return (
    <div className="auth-screen link-workspace">
      <div className="link-workspace__card">
        <p className="auth-screen__brand">OdoJournal</p>
        <h1>{phase === 'result' ? 'Link complete' : 'Link this workspace?'}</h1>
        <p className="link-workspace__lead">
          Your on-device records will be added to your account. Existing
          account records are kept as they are, and this device keeps its own
          copy as a backup.
        </p>

        {error ? (
          <div className="alert" role="alert">
            {error}
          </div>
        ) : null}

        {phase === 'applying' ? (
          <div className="link-workspace__progress" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>
              {progress.label}
              {progress.total > 0
                ? ` ${progress.done}/${progress.total}`
                : ''}
            </span>
          </div>
        ) : null}

        <div className="link-workspace__summary">
          <section>
            <h2>On this device</h2>
            <Counts counts={preview.local} />
          </section>
          <section>
            <h2>Already on the account</h2>
            <p className="muted">
              {preview.accountVehicles} vehicle
              {preview.accountVehicles === 1 ? '' : 's'} can be reached;
              {preview.accountOnMatchedVehicles.vehicles} match this workspace.
              Existing account records stay as they are.
            </p>
            <p className="muted">On matching vehicles:</p>
            <Counts counts={preview.accountOnMatchedVehicles} />
          </section>
          <section>
            <h2>{phase === 'result' ? 'Added' : 'Will be added'}</h2>
            <Counts counts={active?.created ?? preview.willAdd} />
          </section>
          <section>
            <h2>Already matched</h2>
            <Counts counts={preview.alreadyOnAccount} />
          </section>
          {preview.covered.reminders > 0 ? (
            <section>
              <h2>Covered reminders</h2>
              <p className="muted">
                {preview.covered.reminders} reminder
                {preview.covered.reminders === 1 ? '' : 's'} already covered by
                the account or by another on-device reminder. The on-device
                copies stay in the backup.
              </p>
            </section>
          ) : null}
        </div>

        <SkipList skips={active?.skips ?? preview.skips} />

        {phase === 'preview' && needsAcknowledgement ? (
          <label className="link-workspace__ack">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
            />
            I understand that {blockingSkips.length} record
            {blockingSkips.length === 1 ? '' : 's'} will stay on this device
            only.
          </label>
        ) : null}

        {phase === 'result' ? (
          <>
            <p className="muted">
              {active?.created.vehicles ?? 0} vehicle
              {(active?.created.vehicles ?? 0) === 1 ? '' : 's'} and{' '}
              {(active?.created.fillUps ?? 0) +
                (active?.created.maintenance ?? 0) +
                (active?.created.reminders ?? 0)}{' '}
              other record
              {(active?.created.fillUps ?? 0) +
                (active?.created.maintenance ?? 0) +
                (active?.created.reminders ?? 0) ===
              1
                ? ''
                : 's'}{' '}
              were added. Records listed above stay only in the on-device
              backup.
            </p>
            <div className="form-actions">
              <button
                type="button"
                className="button button--ghost"
                onClick={onCancel}
                disabled={finishing}
              >
                Return to local workspace
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => active && void finish(active)}
                disabled={finishing}
              >
                {finishing ? 'Opening account…' : 'Continue to account'}
              </button>
            </div>
          </>
        ) : (
          <div className="form-actions">
            <button
              type="button"
              className="button button--ghost"
              onClick={onCancel}
              disabled={phase === 'applying'}
            >
              Back
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => void confirm()}
              disabled={
                phase === 'applying' ||
                (needsAcknowledgement && !acknowledged)
              }
            >
              {phase === 'applying' ? 'Linking…' : 'Link workspace'}
            </button>
          </div>
        )}

        <p className="muted link-workspace__note">
          Nothing is deleted. The account copy and this device’s local copy are
          independent until the sync phases arrive.
        </p>
        <p className="muted">
          Signed in.{' '}
          <button
            type="button"
            className="button button--ghost"
            onClick={onCancel}
            disabled={phase === 'applying' || finishing}
          >
            Cancel
          </button>
        </p>
      </div>
    </div>
  )
}
