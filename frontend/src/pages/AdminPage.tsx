import { useEffect, useState } from 'react'

import { ApiError, errorMessage } from '../api/client'
import {
  listAdminUsers,
  updateAdminUserQuota,
  type AdminUser,
} from '../api/admin'
import { formatBytes } from '../attachments/storage'
import { BackLink } from '../components/BackLink'
import { ErrorState, LoadingState } from '../components/PageState'

const MIB = 1024 * 1024

function quotaMb(bytes: number): string {
  return String(Math.round((bytes / MIB) * 10) / 10)
}

function lastSync(value: string | null): string {
  return value ? new Date(value).toLocaleString() : 'Never'
}

function AdminUserRow({
  user,
  onUpdated,
}: {
  user: AdminUser
  onUpdated: (user: AdminUser) => void
}) {
  const [value, setValue] = useState(() => quotaMb(user.attachment_quota_bytes))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const percent =
    user.attachment_quota_bytes > 0
      ? Math.round(
          (user.attachment_usage_bytes / user.attachment_quota_bytes) * 100,
        )
      : null

  const save = async () => {
    const megabytes = Number(value)
    if (!Number.isFinite(megabytes) || megabytes < 0) {
      setError('Enter a quota of 0 MB or more.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const updated = await updateAdminUserQuota(
        user.id,
        Math.round(megabytes * MIB),
      )
      onUpdated(updated)
      setValue(quotaMb(updated.attachment_quota_bytes))
    } catch (saveError) {
      setError(errorMessage(saveError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="admin-user">
      <div className="admin-user__identity">
        <strong>{user.email}</strong>
        <span className="muted">
          {user.display_name ?? 'No display name'}
          {user.is_admin ? ' · Administrator' : ''}
        </span>
      </div>
      <div className="admin-user__meta">
        <span>Last sync: {lastSync(user.last_sync_at)}</span>
        <span>{user.vehicle_count} vehicles</span>
        <span>
          {user.attachment_count} attachments ·{' '}
          {formatBytes(user.attachment_usage_bytes)}
          {percent !== null ? ` (${percent}% of quota)` : ''}
        </span>
      </div>
      <div className="admin-user__quota">
        <label className="field">
          <span>Quota (MB)</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label={`Attachment quota for ${user.email} in MB`}
          />
        </label>
        <button
          type="button"
          className="button button--ghost button--sm"
          onClick={() => void save()}
          disabled={busy}
        >
          {busy ? 'Saving…' : 'Save quota'}
        </button>
      </div>
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </li>
  )
}

/** Administrator-only account list and attachment quota editor (ADR 0025). */
export function AdminPage() {
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [forbidden, setForbidden] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const body = await listAdminUsers()
      setUsers(body.items)
      setForbidden(false)
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setForbidden(true)
      } else {
        setError(errorMessage(loadError))
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to="/settings">← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Accounts</h1>
          <p className="subtitle">
            Sync activity and attachment quotas for every account on this
            server.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="button button--ghost button--sm"
            onClick={() => void load()}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </header>

      {loading ? <LoadingState label="Reading accounts…" /> : null}

      {!loading && forbidden ? (
        <div className="empty-state">
          <h3>Administrator access required</h3>
          <p>
            Ask the owner to add your account email to <code>ADMIN_EMAILS</code>{' '}
            on the server.
          </p>
        </div>
      ) : null}

      {!loading && !forbidden && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && !forbidden && !error && users ? (
        users.length === 0 ? (
          <div className="empty-state">
            <h3>No accounts yet</h3>
            <p>Accounts appear here after their first sign-in or sync.</p>
          </div>
        ) : (
          <ul className="admin-users" aria-label="Accounts">
            {users.map((user) => (
              <AdminUserRow
                key={user.id}
                user={user}
                onUpdated={(updated) =>
                  setUsers((current) =>
                    (current ?? []).map((entry) =>
                      entry.id === updated.id ? updated : entry,
                    ),
                  )
                }
              />
            ))}
          </ul>
        )
      ) : null}
    </section>
  )
}
