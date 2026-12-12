import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { ApiError, errorMessage } from '../api/client'
import {
  useCreateReminder,
  useFillUps,
  useMaintenance,
  useReminders,
  useUpdateReminder,
  useVehicle,
} from '../api/queries'
import type { FillUp } from '../api/fill-ups'
import type { MaintenanceRecord } from '../api/maintenance'
import type { MaintenanceReminder } from '../api/reminders'
import { BackLink } from '../components/BackLink'
import { SegmentedControl } from '../components/SegmentedControl'
import { ServicePicker } from '../components/ServicePicker'
import { ErrorState, LoadingState } from '../components/PageState'
import {
  formatDateOnly,
  localDateFromInstant,
  todayISO,
} from '../dates'
import {
  SERVICE_TYPE_PRESETS,
  isPresetServiceType,
  maintenanceTypeLabel,
} from '../maintenance-types'
import {
  currentOdometerKm,
  describeReminder,
  type ReminderStatus,
} from '../reminders'
import {
  reminderDateCountdown,
  reminderDistanceCountdown,
} from '../reminder-view'
import {
  convertDisplayToKilometers,
  formatOdometer,
  odometerToInput,
  odometerUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

type Mode = 'create' | 'edit'
type TriggerMode = 'date' | 'days' | 'km' | 'both'

type FormValues = {
  typeMode: string
  customType: string
  triggerMode: TriggerMode
  intervalDays: string
  intervalKm: string
  dueOn: string
  baselineAt: string
  baselineOdometer: string
}

const EMPTY: FormValues = {
  typeMode: 'oil_change',
  customType: '',
  triggerMode: 'days',
  intervalDays: '',
  intervalKm: '',
  dueOn: '',
  baselineAt: '',
  baselineOdometer: '',
}

const FIELD_IDS: Record<string, string> = {
  service_type: 'reminder-type',
  interval_days: 'reminder-days',
  interval_km: 'reminder-km',
  due_on: 'reminder-due-on',
  baseline_at: 'reminder-baseline-date',
  baseline_odometer_km: 'reminder-baseline-odometer',
}

const PREVIEW_STATUS: Record<ReminderStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  not_started: 'Not started',
  completed: 'Completed',
}

const EMPTY_REMINDERS: MaintenanceReminder[] = []
const EMPTY_FILL_UPS: FillUp[] = []
const EMPTY_RECORDS: MaintenanceRecord[] = []

function focusFirstError(errors: Record<string, string>): void {
  const first = Object.keys(errors)[0]
  if (!first) {
    return
  }
  const id = FIELD_IDS[first]
  if (id) {
    setTimeout(() => document.getElementById(id)?.focus(), 0)
  }
}

function typeValue(values: FormValues): string {
  return values.typeMode === 'custom' ? values.customType.trim() : values.typeMode
}

function validate(values: FormValues, isEdit: boolean): Record<string, string> {
  const errors: Record<string, string> = {}
  const type = typeValue(values)
  if (!type) {
    errors.service_type = 'Service type is required.'
  } else if (type.length > 80) {
    errors.service_type = 'Service type must be 80 characters or fewer.'
  }

  const days = values.intervalDays.trim()
  const km = values.intervalKm.trim()
  const dueOn = values.dueOn.trim()

  if (values.triggerMode === 'date') {
    if (!dueOn) {
      errors.due_on = 'Choose a due date.'
    }
  } else {
    if (values.triggerMode !== 'km') {
      if (!days) {
        errors.interval_days = 'Enter an interval in days.'
      } else if (!Number.isInteger(Number(days)) || Number(days) <= 0) {
        errors.interval_days = 'Days must be a whole number greater than 0.'
      }
    }
    if (values.triggerMode !== 'days') {
      if (!km) {
        errors.interval_km = 'Enter a distance interval.'
      } else if (!Number.isFinite(Number(km)) || Number(km) <= 0) {
        errors.interval_km = 'Distance must be greater than 0.'
      }
    }
  }

  if (!values.baselineAt.trim()) {
    if (isEdit && values.triggerMode !== 'date') {
      errors.baseline_at = 'Baseline date is required.'
    }
  } else if (values.baselineAt > todayISO()) {
    errors.baseline_at = 'Baseline date cannot be in the future.'
  }

  if (values.baselineOdometer.trim()) {
    const odometer = Number(values.baselineOdometer)
    if (!Number.isFinite(odometer) || odometer < 0) {
      errors.baseline_odometer_km = 'Enter an odometer of 0 or greater.'
    }
  }

  return errors
}

type FieldProps = {
  id: string
  label: string
  required?: boolean
  error?: string
  hint?: string
  full?: boolean
  children: ReactNode
}

function Field({ id, label, required, error, hint, full, children }: FieldProps) {
  return (
    <div
      className={`field${full ? ' field--full' : ''}${error ? ' field--invalid' : ''}`}
    >
      <label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children}
      {hint ? <p className="field__hint">{hint}</p> : null}
      {error ? (
        <p className="field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function ReminderFormPage({ mode }: { mode: Mode }) {
  const isEdit = mode === 'edit'
  const { vehicleId, reminderId } = useParams()
  const [searchParams] = useSearchParams()
  const requestedType = searchParams.get('service_type')
  const navigate = useNavigate()
  const { units } = useUnits()

  const vehicleQuery = useVehicle(vehicleId)
  const remindersQuery = useReminders(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)
  const recordsQuery = useMaintenance(vehicleId)
  const vehicle = vehicleQuery.data ?? null
  const reminders = remindersQuery.data ?? EMPTY_REMINDERS
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS
  const records = recordsQuery.data ?? EMPTY_RECORDS
  const editing = isEdit
    ? (reminders.find((reminder) => reminder.id === reminderId) ?? null)
    : null

  const [values, setValues] = useState<FormValues>(EMPTY)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const createMutation = useCreateReminder(vehicleId ?? '')
  const updateMutation = useUpdateReminder(vehicleId ?? '')

  const loading =
    vehicleQuery.isPending ||
    remindersQuery.isPending ||
    fillUpsQuery.isPending ||
    recordsQuery.isPending
  const loadError = vehicleQuery.isError
    ? errorMessage(vehicleQuery.error)
    : remindersQuery.isError
      ? errorMessage(remindersQuery.error)
      : isEdit && !loading && !editing
        ? 'Reminder not found.'
        : ''

  const defaultBaseline = useMemo(() => {
    if (!vehicle) {
      return ''
    }
    return localDateFromInstant(vehicle.created_at)
  }, [vehicle])

  const preview = useMemo(() => {
    if (!vehicle) {
      return null
    }
    const days = values.intervalDays.trim()
    const km = values.intervalKm.trim()
    const dueOn = values.dueOn.trim()
    const usesDays = values.triggerMode === 'days' || values.triggerMode === 'both'
    const usesKm = values.triggerMode === 'km' || values.triggerMode === 'both'
    if (
      (values.triggerMode === 'date' && !dueOn) ||
      (usesDays && (!days || !Number.isInteger(Number(days)) || Number(days) <= 0)) ||
      (usesKm && (!km || !Number.isFinite(Number(km)) || Number(km) <= 0))
    ) {
      return null
    }
    const baselineAt =
      values.baselineAt.trim() || defaultBaseline || todayISO()
    const baselineOdometer = values.baselineOdometer.trim()
      ? Math.round(
          convertDisplayToKilometers(Number(values.baselineOdometer), units) * 10,
        ) / 10
      : vehicle.starting_odometer_km
    const previewReminder: MaintenanceReminder = {
      id: editing?.id ?? 'preview',
      vehicle_id: vehicle.id,
      service_type: typeValue(values) || 'service',
      interval_days: usesDays ? Number(days) : null,
      interval_km: usesKm
        ? Math.round(convertDisplayToKilometers(Number(km), units) * 10) / 10
        : null,
      due_on: values.triggerMode === 'date' ? dueOn : null,
      baseline_at: baselineAt,
      baseline_odometer_km: baselineOdometer,
      created_at: editing?.created_at ?? `${todayISO()}T00:00:00`,
      updated_at: editing?.updated_at ?? `${todayISO()}T00:00:00`,
    }
    return {
      reminder: previewReminder,
      due: describeReminder(previewReminder, records, fillUps, vehicle),
    }
  }, [
    vehicle,
    values,
    editing,
    records,
    fillUps,
    units,
    defaultBaseline,
  ])

  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (loading || loadError) {
      return
    }
    if (isEdit && editing) {
      const preset = isPresetServiceType(editing.service_type)
      const triggerMode: TriggerMode =
        editing.due_on !== null
          ? 'date'
          : editing.interval_days !== null && editing.interval_km !== null
            ? 'both'
            : editing.interval_km !== null
              ? 'km'
              : 'days'
      setValues({
        typeMode: preset ? editing.service_type : 'custom',
        customType: preset ? '' : editing.service_type,
        triggerMode,
        intervalDays: editing.interval_days === null ? '' : String(editing.interval_days),
        intervalKm:
          editing.interval_km === null
            ? ''
            : odometerToInput(editing.interval_km, units),
        dueOn: editing.due_on ?? '',
        baselineAt: editing.baseline_at,
        baselineOdometer:
          editing.baseline_odometer_km === null
            ? ''
            : odometerToInput(editing.baseline_odometer_km, units),
      })
    } else if (!isEdit) {
      const preset = requestedType ? isPresetServiceType(requestedType) : false
      setValues({
        ...EMPTY,
        typeMode: requestedType ? (preset ? requestedType : 'custom') : EMPTY.typeMode,
        customType: requestedType && !preset ? requestedType : '',
        baselineAt: defaultBaseline,
      })
    }
  }, [loading, loadError, isEdit, editing, units, defaultBaseline, requestedType])
  // oxlint-enable react/set-state-in-effect

  const change =
    (field: keyof FormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setValues((current) => ({ ...current, [field]: event.target.value }))
      setFieldErrors((current) => {
        const next = { ...current }
        delete next[field]
        return next
      })
    }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const errors = validate(values, isEdit)
    setFieldErrors(errors)
    setFormError('')
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors)
      return
    }
    if (!vehicleId) {
      return
    }

    const usesDays = values.triggerMode === 'days' || values.triggerMode === 'both'
    const usesKm = values.triggerMode === 'km' || values.triggerMode === 'both'
    const payload = {
      service_type: typeValue(values),
      interval_days: usesDays
        ? Number(values.intervalDays)
        : null,
      interval_km: usesKm
        ? Math.round(convertDisplayToKilometers(Number(values.intervalKm), units) * 10) / 10
        : null,
      due_on: values.triggerMode === 'date' ? values.dueOn.trim() || null : null,
      baseline_at: values.baselineAt.trim() || null,
      baseline_odometer_km: values.baselineOdometer.trim()
        ? Math.round(convertDisplayToKilometers(Number(values.baselineOdometer), units) * 10) / 10
        : usesKm
          ? (vehicle?.starting_odometer_km ?? null)
          : null,
    }

    setSubmitting(true)
    try {
      if (isEdit && reminderId) {
        await updateMutation.mutateAsync({ reminderId, input: payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      navigate(`/vehicles/${vehicleId}`, { replace: true, viewTransition: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setFieldErrors(error.fieldErrors)
        setFormError(error.detail)
      } else {
        setFormError(errorMessage(error))
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <LoadingState label="Loading reminder…" />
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

  const backTo = `/vehicles/${vehicle.id}`
  const odometerLabel = odometerUnitLabel(units)
  const currentOdometer = currentOdometerKm(vehicle, fillUps, records)

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to={backTo}>← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Reminder</p>
          <h1>{isEdit ? 'Edit reminder' : 'Add reminder'}</h1>
        </div>
        <button
          type="submit"
          form="reminder-form"
          className="button button--primary"
          disabled={submitting}
        >
          ✓ Save
        </button>
      </header>

      {formError ? (
        <div className="alert" role="alert">
          {formError}
        </div>
      ) : null}

      <form
        id="reminder-form"
        className="panel form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="field-grid">
          <Field
            id="reminder-type"
            label="Service"
            required
            error={fieldErrors.service_type}
            full
          >
            <ServicePicker
              id="reminder-type"
              value={values.typeMode}
              customValue={values.customType}
              options={SERVICE_TYPE_PRESETS}
              placeholder="Search services"
              invalid={Boolean(fieldErrors.service_type)}
              onChange={({ key, custom }) => {
                setValues((current) => ({
                  ...current,
                  typeMode: key,
                  customType: custom,
                }))
                setFieldErrors((current) => {
                  const next = { ...current }
                  delete next.service_type
                  return next
                })
              }}
            />
          </Field>

          <Field id="reminder-mode" label="When is it due?" full>
            <SegmentedControl
              role="group"
              ariaLabel="Reminder trigger"
              className="reminder-trigger"
              value={values.triggerMode}
              onChange={(mode) => {
                setValues((current) => ({ ...current, triggerMode: mode }))
                setFieldErrors((current) => {
                  const next = { ...current }
                  delete next.due_on
                  delete next.interval_days
                  delete next.interval_km
                  return next
                })
              }}
              options={[
                { value: 'date', label: 'Date' },
                { value: 'days', label: 'Days' },
                { value: 'km', label: 'Distance' },
                { value: 'both', label: 'Both' },
              ]}
            />
          </Field>

          {values.triggerMode === 'date' ? (
            <Field
              id="reminder-due-on"
              label="Due date"
              required
              error={fieldErrors.due_on}
              hint="A one-off deadline, such as an inspection or registration."
              full
            >
              <input
                id="reminder-due-on"
                type="date"
                value={values.dueOn}
                onChange={change('dueOn')}
                aria-invalid={Boolean(fieldErrors.due_on)}
              />
            </Field>
          ) : null}

          {values.triggerMode === 'days' || values.triggerMode === 'both' ? (
            <Field
              id="reminder-days"
              label="Every (days)"
              required
              error={fieldErrors.interval_days}
              hint="Based on the last service or the baseline below."
            >
              <input
                id="reminder-days"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={values.intervalDays}
                onChange={change('intervalDays')}
                aria-invalid={Boolean(fieldErrors.interval_days)}
              />
              <span className="reminder-presets">
                {[90, 180, 365].map((days) => (
                  <button
                    key={days}
                    type="button"
                    className="reminder-preset"
                    onClick={() =>
                      setValues((current) => ({
                        ...current,
                        intervalDays: String(days),
                      }))
                    }
                  >
                    {days === 365 ? '12 months' : `${days / 30} months`}
                  </button>
                ))}
              </span>
            </Field>
          ) : null}

          {values.triggerMode === 'km' || values.triggerMode === 'both' ? (
            <Field
              id="reminder-km"
              label={`Every (${odometerLabel})`}
              required
              error={fieldErrors.interval_km}
              hint="Based on the current odometer once a service is logged."
            >
              <input
                id="reminder-km"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={values.intervalKm}
                onChange={change('intervalKm')}
                aria-invalid={Boolean(fieldErrors.interval_km)}
              />
              <span className="reminder-presets">
                {[5000, 10000, 15000].map((distance) => (
                  <button
                    key={distance}
                    type="button"
                    className="reminder-preset"
                    onClick={() =>
                      setValues((current) => ({
                        ...current,
                        intervalKm: String(distance),
                      }))
                    }
                  >
                    {distance.toLocaleString()} {odometerLabel}
                  </button>
                ))}
              </span>
            </Field>
          ) : null}
        </div>

        <div className="reminder-preview" aria-live="polite">
          <p className="eyebrow">Preview</p>
          {preview ? (
            <>
              <p className="reminder-preview__next">
                <span
                  className={`reminder-badge reminder-badge--${preview.due.status}`}
                >
                  {PREVIEW_STATUS[preview.due.status]}
                </span>
                <span>
                  <strong>Next due:</strong>{' '}
                  {preview.due.dueDate
                    ? `${formatDateOnly(preview.due.dueDate)}${
                        reminderDateCountdown(preview.due.daysRemaining)
                          ? ` · ${reminderDateCountdown(preview.due.daysRemaining)}`
                          : ''
                      }`
                    : null}
                  {preview.due.dueDate && preview.due.dueOdometerKm !== null
                    ? ' · '
                    : ''}
                  {preview.due.dueOdometerKm !== null
                    ? `${formatOdometer(preview.due.dueOdometerKm, units)}${
                        reminderDistanceCountdown(
                          preview.due.kmRemaining,
                          (km) => formatOdometer(km, units),
                        )
                          ? ` · ${reminderDistanceCountdown(
                              preview.due.kmRemaining,
                              (km) => formatOdometer(km, units),
                            )}`
                          : ''
                      }`
                    : null}
                </span>
              </p>
              <p className="reminder-preview__source">
                {values.triggerMode === 'date'
                  ? 'A one-off deadline; a matching service logged after this reminder was created completes it.'
                  : preview.due.fromService
                    ? `Based on your last ${maintenanceTypeLabel(
                        preview.reminder.service_type,
                      )} service.`
                    : `Based on the baseline from ${formatDateOnly(
                        preview.reminder.baseline_at,
                      )}.`}
              </p>
            </>
          ) : (
            <p className="muted">
              Choose a complete trigger above to preview the next due.
            </p>
          )}
        </div>

        {values.triggerMode !== 'date' ? (
          <details className="form-advanced">
            <summary>Baseline (advanced)</summary>
            <p className="field__hint">
              Only used until the first matching service is logged. Defaults
              to when the vehicle was added and its starting odometer.
            </p>
            <div className="field-grid">
              <Field
                id="reminder-baseline-date"
                label="Baseline date"
                required={isEdit}
                error={fieldErrors.baseline_at}
              >
                <input
                  id="reminder-baseline-date"
                  type="date"
                  max={todayISO()}
                  value={values.baselineAt}
                  onChange={change('baselineAt')}
                />
              </Field>

              <Field
                id="reminder-baseline-odometer"
                label={`Baseline odometer (${odometerLabel})`}
                error={fieldErrors.baseline_odometer_km}
                hint={
                  currentOdometer !== null
                    ? `Current odometer: ${formatOdometer(
                        currentOdometer,
                        units,
                      )}`
                    : undefined
                }
              >
                <input
                  id="reminder-baseline-odometer"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={values.baselineOdometer}
                  onChange={change('baselineOdometer')}
                />
              </Field>
            </div>
          </details>
        ) : null}

        <div className="form-actions">
          <BackLink className="button button--ghost" to={backTo}>
            Cancel
          </BackLink>
          <button
            type="submit"
            className="button button--primary"
            disabled={submitting}
          >
            {submitting ? 'Saving…' : 'Save reminder'}
          </button>
        </div>
      </form>
    </section>
  )
}
