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
import { ErrorState, LoadingState } from '../components/PageState'
import { todayISO } from '../dates'
import {
  SERVICE_TYPE_PRESETS,
  isPresetServiceType,
} from '../maintenance-types'
import { currentOdometerKm } from '../reminders'
import {
  convertDisplayToKilometers,
  formatOdometer,
  odometerToInput,
  odometerUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

type Mode = 'create' | 'edit'

type FormValues = {
  typeMode: string
  customType: string
  intervalDays: string
  intervalKm: string
  dueOn: string
  baselineAt: string
  baselineOdometer: string
}

const EMPTY: FormValues = {
  typeMode: 'oil_change',
  customType: '',
  intervalDays: '',
  intervalKm: '',
  dueOn: '',
  baselineAt: '',
  baselineOdometer: '',
}

const FIELD_IDS: Record<string, string> = {
  service_type: 'reminder-type',
  interval: 'reminder-days',
  trigger: 'reminder-due-on',
  baseline_at: 'reminder-baseline-date',
  baseline_odometer_km: 'reminder-baseline-odometer',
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
  if (!days && !km && !dueOn) {
    errors.trigger = 'Set a due date, an interval, or both.'
  } else if (days && (!Number.isInteger(Number(days)) || Number(days) <= 0)) {
    errors.interval = 'Days must be a whole number greater than 0.'
  } else if (km && (!Number.isFinite(Number(km)) || Number(km) <= 0)) {
    errors.interval = 'Kilometres must be greater than 0.'
  }

  if (!values.baselineAt.trim()) {
    if (isEdit) {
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
    return vehicle.created_at.slice(0, 10)
  }, [vehicle])

  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (loading || loadError) {
      return
    }
    if (isEdit && editing) {
      const preset = isPresetServiceType(editing.service_type)
      setValues({
        typeMode: preset ? editing.service_type : 'custom',
        customType: preset ? '' : editing.service_type,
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
        delete next[field === 'intervalDays' || field === 'intervalKm' ? 'interval' : field]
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

    const payload = {
      service_type: typeValue(values),
      interval_days: values.intervalDays.trim()
        ? Number(values.intervalDays)
        : null,
      interval_km: values.intervalKm.trim()
        ? Math.round(convertDisplayToKilometers(Number(values.intervalKm), units) * 10) / 10
        : null,
      due_on: values.dueOn.trim() || null,
      baseline_at: values.baselineAt.trim() || null,
      baseline_odometer_km: values.baselineOdometer.trim()
        ? Math.round(convertDisplayToKilometers(Number(values.baselineOdometer), units) * 10) / 10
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
            <select
              id="reminder-type"
              value={values.typeMode}
              onChange={change('typeMode')}
              aria-invalid={Boolean(fieldErrors.service_type)}
            >
              {SERVICE_TYPE_PRESETS.map((preset) => (
                <option key={preset.key} value={preset.key}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">Custom…</option>
            </select>
            {values.typeMode === 'custom' ? (
              <input
                aria-label="Custom service type"
                placeholder="Describe the service"
                value={values.customType}
                onChange={change('customType')}
                autoComplete="off"
              />
            ) : null}
          </Field>

          <Field
            id="reminder-due-on"
            label="Due on a specific date"
            error={fieldErrors.trigger}
            hint="Optional. For one-off deadlines such as an inspection."
          >
            <input
              id="reminder-due-on"
              type="date"
              value={values.dueOn}
              onChange={change('dueOn')}
            />
          </Field>

          <Field
            id="reminder-days"
            label="Every (days)"
            error={fieldErrors.interval}
            hint="Set days, kilometres, a due date, or a combination."
          >
            <input
              id="reminder-days"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={values.intervalDays}
              onChange={change('intervalDays')}
            />
          </Field>

          <Field id="reminder-km" label={`Every (${odometerLabel})`}>
            <input
              id="reminder-km"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={values.intervalKm}
              onChange={change('intervalKm')}
            />
          </Field>

          <Field
            id="reminder-baseline-date"
            label="Baseline date"
            required={isEdit}
            error={fieldErrors.baseline_at}
            hint={
              isEdit
                ? undefined
                : 'Optional. Defaults to when the vehicle was added.'
            }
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
                  )}${isEdit ? '' : '. Defaults to the starting odometer.'}`
                : isEdit
                  ? undefined
                  : 'Optional. Defaults to the vehicle’s starting odometer.'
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
