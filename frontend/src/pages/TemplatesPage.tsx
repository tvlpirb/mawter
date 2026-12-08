import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { ApiError, errorMessage } from '../api/client'
import { useCreateReminder, useReminders, useVehicle } from '../api/queries'
import { BackLink } from '../components/BackLink'
import { ServiceIcon } from '../components/ServiceIcon'
import { ErrorState, LoadingState } from '../components/PageState'
import { newId } from '../offline/id'
import {
  monthsToDays,
  SUGGESTED_TEMPLATE_KEYS,
  TEMPLATE_GROUPS,
  type TemplateItem,
} from '../maintenance-templates'
import { convertDisplayToKilometers, odometerUnitLabel } from '../units'
import { useUnits } from '../units-context'

type Row = TemplateItem & { enabled: boolean }

type CustomRow = {
  id: string
  name: string
  months: string
  km: string
}

const ALL_ITEMS = TEMPLATE_GROUPS.flatMap((group) => group.items)

function validate(
  rows: Row[],
  customs: CustomRow[],
  existing: Set<string>,
): string {
  for (const row of rows) {
    if (!row.enabled || existing.has(row.key)) {
      continue
    }
    if (!row.months.trim() && !row.km.trim()) {
      return `Set an interval for ${row.label} or turn it off.`
    }
    if (
      row.months.trim() &&
      (!Number.isInteger(Number(row.months)) || Number(row.months) <= 0)
    ) {
      return `${row.label} months must be a whole number greater than 0.`
    }
    if (row.km.trim() && (!Number.isFinite(Number(row.km)) || Number(row.km) <= 0)) {
      return `${row.label} kilometres must be greater than 0.`
    }
  }

  const seen = new Set<string>()
  for (const custom of customs) {
    const name = custom.name.trim()
    if (!name) {
      return 'Give each custom service a name.'
    }
    if (name.length > 80) {
      return 'Custom service names must be 80 characters or fewer.'
    }
    if (existing.has(name) || seen.has(name.toLowerCase())) {
      return `A reminder for ${name} already exists.`
    }
    seen.add(name.toLowerCase())
    if (!custom.months.trim() && !custom.km.trim()) {
      return `Set an interval for ${name}.`
    }
    if (
      custom.months.trim() &&
      (!Number.isInteger(Number(custom.months)) || Number(custom.months) <= 0)
    ) {
      return `${name} months must be a whole number greater than 0.`
    }
    if (
      custom.km.trim() &&
      (!Number.isFinite(Number(custom.km)) || Number(custom.km) <= 0)
    ) {
      return `${name} kilometres must be greater than 0.`
    }
  }
  return ''
}

export function TemplatesPage() {
  const { vehicleId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice
  const { units } = useUnits()

  const vehicleQuery = useVehicle(vehicleId)
  const remindersQuery = useReminders(vehicleId)
  const createReminder = useCreateReminder(vehicleId ?? '')
  const vehicle = vehicleQuery.data ?? null

  const existing = useMemo(
    () => new Set((remindersQuery.data ?? []).map((reminder) => reminder.service_type)),
    [remindersQuery.data],
  )

  const [rows, setRows] = useState<Row[]>(() =>
    ALL_ITEMS.map((item) => ({ ...item, enabled: false })),
  )
  const [customs, setCustoms] = useState<CustomRow[]>([])
  const [seeded, setSeeded] = useState(false)
  const [fieldError, setFieldError] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Preselect the common services once we know which ones already exist.
  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (seeded || remindersQuery.isPending) {
      return
    }
    setRows(
      ALL_ITEMS.map((item) => ({
        ...item,
        enabled: SUGGESTED_TEMPLATE_KEYS.includes(item.key) && !existing.has(item.key),
      })),
    )
    setSeeded(true)
  }, [seeded, remindersQuery.isPending, existing])
  // oxlint-enable react/set-state-in-effect

  const loading = vehicleQuery.isPending || remindersQuery.isPending
  const loadError = vehicleQuery.isError
    ? errorMessage(vehicleQuery.error)
    : remindersQuery.isError
      ? errorMessage(remindersQuery.error)
      : ''

  const updateRow = (key: string, patch: Partial<Row>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
    setFieldError('')
  }

  const addCustom = () => {
    setCustoms((current) => [
      ...current,
      { id: newId(), name: '', months: '', km: '' },
    ])
    setFieldError('')
  }

  const updateCustom = (id: string, patch: Partial<CustomRow>) => {
    setCustoms((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    )
    setFieldError('')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!vehicleId) {
      return
    }
    const message = validate(rows, customs, existing)
    setFieldError(message)
    setFormError('')
    if (message) {
      return
    }

    const payloads: Array<{
      service_type: string
      interval_days: number | null
      interval_km: number | null
    }> = []

    for (const row of rows) {
      if (!row.enabled || existing.has(row.key)) {
        continue
      }
      payloads.push({
        service_type: row.key,
        interval_days: row.months.trim() ? monthsToDays(Number(row.months)) : null,
        interval_km: row.km.trim()
          ? Math.round(convertDisplayToKilometers(Number(row.km), units) * 10) / 10
          : null,
      })
    }
    for (const custom of customs) {
      payloads.push({
        service_type: custom.name.trim(),
        interval_days: custom.months.trim()
          ? monthsToDays(Number(custom.months))
          : null,
        interval_km: custom.km.trim()
          ? Math.round(convertDisplayToKilometers(Number(custom.km), units) * 10) / 10
          : null,
      })
    }

    if (payloads.length === 0) {
      setFieldError('Select at least one service.')
      return
    }

    setSubmitting(true)
    let failures = 0
    for (const payload of payloads) {
      try {
        await createReminder.mutateAsync(payload)
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          continue
        }
        failures += 1
      }
    }
    setSubmitting(false)

    if (failures > 0) {
      setFormError(`${failures} reminder(s) could not be saved.`)
      return
    }
    navigate(`/vehicles/${vehicleId}?log=maintenance`, {
      replace: true,
      viewTransition: true,
    })
  }

  if (loading) {
    return <LoadingState label="Loading templates…" />
  }

  if (loadError || !vehicle) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to={`/vehicles/${vehicleId ?? ''}`}>← Back</BackLink>
        </p>
        <ErrorState message={loadError || 'Vehicle not found.'} />
      </section>
    )
  }

  const backTo = `/vehicles/${vehicle.id}?log=maintenance`
  const odometerLabel = odometerUnitLabel(units)

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to={backTo}>← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Maintenance</p>
          <h1>Maintenance templates</h1>
        </div>
        <button
          type="submit"
          form="templates-form"
          className="button button--primary"
          disabled={submitting}
        >
          {submitting ? 'Adding…' : 'Add selected'}
        </button>
      </header>

      {notice ? (
        <div className="alert" role="status">
          {notice}
        </div>
      ) : null}

      {formError ? (
        <div className="alert" role="alert">
          {formError}
        </div>
      ) : null}

      <form
        id="templates-form"
        className="panel form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <p className="muted">
          Pick the services you want and adjust their intervals. Services you
          already track are marked Added.
        </p>

        {fieldError ? (
          <p className="field__error" role="alert">
            {fieldError}
          </p>
        ) : null}

        <div className="starter">
          {TEMPLATE_GROUPS.map((group) => (
            <section className="starter-group" key={group.title}>
              <h2 className="starter-group__title">{group.title}</h2>
              {group.items.map((item) => {
                const row = rows.find((candidate) => candidate.key === item.key)
                if (!row) {
                  return null
                }
                const added = existing.has(row.key)
                return (
                  <div className="starter-row" key={row.key}>
                    <label className="starter-row__toggle">
                      <input
                        type="checkbox"
                        checked={added || row.enabled}
                        disabled={added}
                        onChange={(event) =>
                          updateRow(row.key, { enabled: event.target.checked })
                        }
                      />
                      <ServiceIcon serviceType={row.key} inline />
                      {row.label}
                    </label>
                    {added ? (
                      <span className="badge">Added</span>
                    ) : (
                      <>
                        <label className="starter-row__field">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            aria-label={`${row.label} months`}
                            value={row.months}
                            disabled={!row.enabled}
                            onChange={(event) =>
                              updateRow(row.key, { months: event.target.value })
                            }
                          />
                          months
                        </label>
                        <label className="starter-row__field">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`${row.label} ${odometerLabel}`}
                            value={row.km}
                            disabled={!row.enabled}
                            onChange={(event) =>
                              updateRow(row.key, { km: event.target.value })
                            }
                          />
                          {odometerLabel}
                        </label>
                      </>
                    )}
                  </div>
                )
              })}
            </section>
          ))}

          <section className="starter-group">
            <h2 className="starter-group__title">Custom</h2>
            {customs.map((custom, index) => (
              <div className="starter-row starter-row--custom" key={custom.id}>
                <input
                  className="starter-row__name"
                  aria-label={`Custom service name ${index + 1}`}
                  placeholder="Service name"
                  value={custom.name}
                  onChange={(event) =>
                    updateCustom(custom.id, { name: event.target.value })
                  }
                />
                <label className="starter-row__field">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    aria-label={`Custom service months ${index + 1}`}
                    value={custom.months}
                    onChange={(event) =>
                      updateCustom(custom.id, { months: event.target.value })
                    }
                  />
                  months
                </label>
                <label className="starter-row__field">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    aria-label={`Custom service distance ${index + 1}`}
                    value={custom.km}
                    onChange={(event) =>
                      updateCustom(custom.id, { km: event.target.value })
                    }
                  />
                  {odometerLabel}
                </label>
                <button
                  type="button"
                  className="starter-row__remove"
                  aria-label={`Remove custom service ${index + 1}`}
                  onClick={() =>
                    setCustoms((current) =>
                      current.filter((row) => row.id !== custom.id),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button button--ghost starter-add"
              onClick={addCustom}
            >
              Add custom service
            </button>
          </section>
        </div>

        <div className="form-actions">
          <BackLink className="button button--ghost" to={backTo}>
            Cancel
          </BackLink>
          <button
            type="submit"
            className="button button--primary"
            disabled={submitting}
          >
            {submitting ? 'Adding…' : 'Add selected'}
          </button>
        </div>
      </form>
    </section>
  )
}
