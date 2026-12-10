import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { ApiError, errorMessage } from '../api/client'
import type { FillUp } from '../api/fill-ups'
import type { MaintenanceRecord } from '../api/maintenance'
import {
  useCreateMaintenance,
  useCreateReminder,
  useFillUps,
  useMaintenance,
  useReminders,
  useUpdateMaintenance,
  useUpdateReminder,
  useVehicle,
} from '../api/queries'
import { BackLink } from '../components/BackLink'
import { newId } from '../offline/id'
import { ErrorState, LoadingState } from '../components/PageState'
import { ServicePicker } from '../components/ServicePicker'
import { useCurrency } from '../currency-context'
import { todayISO } from '../dates'
import {
  maintenanceTypeLabel,
  recordServiceTypes,
  SERVICE_TYPE_PRESETS,
  isPresetServiceType,
} from '../maintenance-types'
import {
  convertDisplayToKilometers,
  formatOdometer,
  odometerToInput,
  odometerUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

type Mode = 'create' | 'edit'

type ItemRow = { id: string; name: string; cost: string }

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

const EMPTY_RECORDS: MaintenanceRecord[] = []
const EMPTY_FILL_UPS: FillUp[] = []

type FormValues = {
  typeMode: string
  customType: string
  date: string
  odometer: string
  cost: string
  vendor: string
  notes: string
  reminderDays: string
  reminderKm: string
}

const EMPTY: FormValues = {
  typeMode: 'oil_change',
  customType: '',
  date: '',
  odometer: '',
  cost: '',
  vendor: '',
  notes: '',
  reminderDays: '',
  reminderKm: '',
}

const FIELD_IDS: Record<string, string> = {
  service_type: 'maintenance-type',
  performed_at: 'maintenance-date',
  odometer_km: 'maintenance-odometer',
  cost: 'maintenance-cost',
  vendor: 'maintenance-vendor',
  notes: 'maintenance-notes',
  reminder: 'maintenance-reminder-days',
  items: 'maintenance-items',
}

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

function validate(values: FormValues, items: ItemRow[]): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!typeValue(values)) {
    errors.service_type = 'Service type is required.'
  } else if (typeValue(values).length > 80) {
    errors.service_type = 'Service type must be 80 characters or fewer.'
  }
  if (!values.date) {
    errors.performed_at = 'Date is required.'
  } else if (values.date > todayISO()) {
    errors.performed_at = 'Date cannot be in the future.'
  }
  const odometer = Number(values.odometer)
  if (!values.odometer.trim()) {
    errors.odometer_km = 'Odometer is required.'
  } else if (!Number.isFinite(odometer) || odometer < 0) {
    errors.odometer_km = 'Enter an odometer of 0 or greater.'
  }
  if (values.cost.trim()) {
    const cost = Number(values.cost)
    if (!Number.isFinite(cost) || cost < 0) {
      errors.cost = 'Enter a cost of 0 or greater.'
    }
  }
  if (values.vendor.trim().length > 80) {
    errors.vendor = 'Vendor must be 80 characters or fewer.'
  }
  if (values.notes.trim().length > 2000) {
    errors.notes = 'Notes must be 2000 characters or fewer.'
  }

  if (items.length > 0) {
    for (const item of items) {
      if (!item.name.trim()) {
        errors.items = 'Each item needs a name.'
        break
      }
      if (item.name.trim().length > 120) {
        errors.items = 'Item names must be 120 characters or fewer.'
        break
      }
      if (
        !item.cost.trim() ||
        !Number.isFinite(Number(item.cost)) ||
        Number(item.cost) < 0
      ) {
        errors.items = 'Each item needs a cost of 0 or greater.'
        break
      }
    }
    if (!errors.items) {
      const total = round2(
        items.reduce((sum, item) => sum + Number(item.cost), 0),
      )
      const cost = values.cost.trim() ? Number(values.cost) : null
      if (cost === null || Math.abs(cost - total) > 0.011) {
        errors.items = 'Total cost must equal the sum of the items.'
      }
    }
  }

  const days = values.reminderDays.trim()
  const km = values.reminderKm.trim()
  if (days && (!Number.isInteger(Number(days)) || Number(days) <= 0)) {
    errors.reminder = 'Reminder days must be a whole number greater than 0.'
  } else if (km && (!Number.isFinite(Number(km)) || Number(km) <= 0)) {
    errors.reminder = 'Reminder kilometres must be greater than 0.'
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

export function MaintenanceFormPage({ mode }: { mode: Mode }) {
  const isEdit = mode === 'edit'
  const { vehicleId, recordId } = useParams()
  const [searchParams] = useSearchParams()
  const requestedType = searchParams.get('service_type')
  const navigate = useNavigate()
  const { units } = useUnits()
  const { symbol } = useCurrency()

  const vehicleQuery = useVehicle(vehicleId)
  const maintenanceQuery = useMaintenance(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)
  const vehicle = vehicleQuery.data ?? null
  const records = maintenanceQuery.data ?? EMPTY_RECORDS
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS
  const editing = isEdit
    ? (records.find((record) => record.id === recordId) ?? null)
    : null

  const [values, setValues] = useState<FormValues>(EMPTY)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [items, setItems] = useState<ItemRow[]>([])
  const [alsoTypes, setAlsoTypes] = useState<string[]>([])

  const createMutation = useCreateMaintenance(vehicleId ?? '')
  const updateMutation = useUpdateMaintenance(vehicleId ?? '')
  const remindersQuery = useReminders(vehicleId)
  const createReminder = useCreateReminder(vehicleId ?? '')
  const updateReminder = useUpdateReminder(vehicleId ?? '')

  const loading =
    vehicleQuery.isPending || maintenanceQuery.isPending || fillUpsQuery.isPending
  const loadError = vehicleQuery.isError
    ? errorMessage(vehicleQuery.error)
    : maintenanceQuery.isError
      ? errorMessage(maintenanceQuery.error)
      : isEdit && !loading && !editing
        ? 'Maintenance record not found.'
        : ''

  const suggestedOdometerKm = useMemo(() => {
    const candidates = [
      vehicle?.starting_odometer_km ?? null,
      ...fillUps.map((fillUp) => fillUp.odometer_km),
      ...records.map((record) => record.odometer_km),
    ].filter((value): value is number => value !== null)
    return candidates.length > 0 ? Math.max(...candidates) : null
  }, [vehicle, fillUps, records])

  // Seed the form once the data is ready.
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
        date: editing.performed_at,
        odometer: odometerToInput(editing.odometer_km, units),
        cost: editing.cost === null ? '' : String(editing.cost),
        vendor: editing.vendor ?? '',
        notes: editing.notes ?? '',
        reminderDays: '',
        reminderKm: '',
      })
      setItems(
        editing.items.map((item) => ({
          id: item.id,
          name: item.name,
          cost: String(item.cost),
        })),
      )
      setAlsoTypes(
        recordServiceTypes(editing).filter(
          (type) => type !== editing.service_type,
        ),
      )
    } else if (!isEdit) {
      setItems([])
      setAlsoTypes([])
      const preset = requestedType ? isPresetServiceType(requestedType) : false
      setValues({
        ...EMPTY,
        typeMode: requestedType
          ? preset
            ? requestedType
            : 'custom'
          : EMPTY.typeMode,
        customType: requestedType && !preset ? requestedType : '',
        date: todayISO(),
        odometer: odometerToInput(suggestedOdometerKm, units),
      })
    }
  }, [
    loading,
    loadError,
    isEdit,
    editing,
    units,
    suggestedOdometerKm,
    requestedType,
  ])
  // oxlint-enable react/set-state-in-effect

  const change =
    (field: keyof FormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setValues((current) => ({ ...current, [field]: event.target.value }))
      setFieldErrors((current) => {
        if (!(field in current)) {
          return current
        }
        const next = { ...current }
        delete next[field]
        return next
      })
    }

  const chooseService = (key: string, custom: string) => {
    setValues((current) => ({
      ...current,
      typeMode: key,
      customType: custom,
    }))
    setFieldErrors((current) => {
      if (!('service_type' in current)) {
        return current
      }
      const next = { ...current }
      delete next.service_type
      return next
    })
    if (key !== 'custom') {
      setAlsoTypes((current) => current.filter((type) => type !== key))
    }
  }

  const addAlso = (key: string, custom: string) => {
    const type = key === 'custom' ? custom : key
    if (!type) {
      return
    }
    setAlsoTypes((current) =>
      current.includes(type) ? current : [...current, type],
    )
  }

  const removeAlso = (value: string) => {
    setAlsoTypes((current) => current.filter((type) => type !== value))
  }

  const addItem = () => {
    const id = newId()
    updateItems([...items, { id, name: '', cost: '' }])
    // Put the cursor in the new row instead of the Add item button.
    window.setTimeout(() => {
      document.getElementById(`item-${id}-name`)?.focus()
    }, 0)
  }

  const onItemKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    itemId: string,
    field: 'name' | 'cost',
  ) => {
    if (event.key !== 'Enter') {
      return
    }
    // Enter moves through the item row; it must never submit the form.
    event.preventDefault()
    if (field === 'name') {
      document.getElementById(`item-${itemId}-cost`)?.focus()
    } else {
      event.currentTarget.blur()
    }
  }

  const updateItems = (next: ItemRow[]) => {
    setItems(next)
    if (next.length > 0) {
      const total = round2(
        next.reduce((sum, item) => sum + (Number(item.cost) || 0), 0),
      )
      setValues((current) => ({ ...current, cost: String(total) }))
    }
    setFieldErrors((current) => {
      if (!('items' in current)) {
        return current
      }
      const copy = { ...current }
      delete copy.items
      return copy
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const errors = validate(values, items)
    setFieldErrors(errors)
    setFormError('')
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors)
      return
    }
    if (!vehicleId) {
      return
    }

    const itemPayload = items.map((item) => ({
      name: item.name.trim(),
      cost: round2(Number(item.cost)),
    }))
    const primaryService = typeValue(values)
    const payload = {
      service_type: primaryService,
      service_types: [
        primaryService,
        ...alsoTypes.filter((type) => type !== primaryService),
      ],
      performed_at: values.date,
      odometer_km: Math.round(convertDisplayToKilometers(Number(values.odometer), units) * 10) / 10,
      cost:
        itemPayload.length > 0
          ? round2(itemPayload.reduce((sum, item) => sum + item.cost, 0))
          : values.cost.trim()
            ? Number(values.cost)
            : null,
      vendor: values.vendor.trim() || null,
      notes: values.notes.trim() || null,
      items: itemPayload,
    }

    setSubmitting(true)
    try {
      if (isEdit && recordId) {
        await updateMutation.mutateAsync({
          recordId: recordId ?? '',
          input: payload,
        })
      } else {
        await createMutation.mutateAsync(payload)
      }

      const reminderDays = values.reminderDays.trim()
      const reminderKm = values.reminderKm.trim()
      if (reminderDays || reminderKm) {
        const interval = {
          interval_days: reminderDays ? Number(reminderDays) : null,
          interval_km: reminderKm
            ? Math.round(
                convertDisplayToKilometers(Number(reminderKm), units) * 10,
              ) / 10
            : null,
        }
        const existing = (remindersQuery.data ?? []).find(
          (reminder) => reminder.service_type === payload.service_type,
        )
        if (existing) {
          await updateReminder.mutateAsync({
            reminderId: existing.id,
            input: { ...interval, due_on: null },
          })
        } else {
          await createReminder.mutateAsync({
            service_type: payload.service_type,
            ...interval,
          })
        }
      }

      navigate(`/vehicles/${vehicleId}`, { replace: true, viewTransition: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setFieldErrors(error.fieldErrors)
        setFormError(error.detail)
        focusFirstError(error.fieldErrors)
      } else {
        setFormError(errorMessage(error))
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <LoadingState label="Loading maintenance…" />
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

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to={backTo}>← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Maintenance</p>
          <h1>{isEdit ? 'Edit maintenance' : 'Add maintenance'}</h1>
        </div>
        <button
          type="submit"
          form="maintenance-form"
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
        id="maintenance-form"
        className="panel form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="field-grid">
          <Field
            id="maintenance-type"
            label="Service"
            required
            error={fieldErrors.service_type}
            hint={[
              suggestedOdometerKm !== null && !isEdit
                ? `Last known odometer: ${formatOdometer(suggestedOdometerKm, units)}.`
                : '',
              'Logging several services? Add them under Also done.',
            ]
              .filter(Boolean)
              .join(' ')}
            full
          >
            <ServicePicker
              id="maintenance-type"
              value={values.typeMode}
              customValue={values.customType}
              options={SERVICE_TYPE_PRESETS}
              invalid={Boolean(fieldErrors.service_type)}
              onChange={({ key, custom }) => chooseService(key, custom)}
            />
          </Field>

          <Field
            id="maintenance-also"
            label="Also done in this visit"
            hint="Optional. Add as many as you need — the list stays open until Done. Reminders for these services reset with this record too."
            full
          >
            {alsoTypes.length > 0 ? (
              <ul className="also-services">
                {alsoTypes.map((type) => (
                  <li key={type}>
                    <span>{maintenanceTypeLabel(type)}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${maintenanceTypeLabel(type)}`}
                      onClick={() => removeAlso(type)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <ServicePicker
              id="maintenance-also"
              value=""
              options={SERVICE_TYPE_PRESETS}
              exclude={[typeValue(values), ...alsoTypes]}
              placeholder="Add another service…"
              ariaLabel="Add another service"
              resetAfterSelect
              keepOpenOnSelect
              onChange={({ key, custom }) => addAlso(key, custom)}
            />
          </Field>

          <Field
            id="maintenance-date"
            label="Date"
            required
            error={fieldErrors.performed_at}
          >
            <input
              id="maintenance-date"
              type="date"
              max={todayISO()}
              value={values.date}
              onChange={change('date')}
              aria-invalid={Boolean(fieldErrors.performed_at)}
            />
          </Field>

          <Field
            id="maintenance-odometer"
            label={`Odometer (${odometerLabel})`}
            required
            error={fieldErrors.odometer_km}
          >
            <input
              id="maintenance-odometer"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={values.odometer}
              onChange={change('odometer')}
              aria-invalid={Boolean(fieldErrors.odometer_km)}
            />
          </Field>

          <Field
            id="maintenance-cost"
            label={`Cost (${symbol})`}
            error={fieldErrors.cost}
            hint={
              items.length > 0
                ? 'Total is the sum of the items below.'
                : undefined
            }
          >
            <input
              id="maintenance-cost"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              placeholder={`${symbol}0.00`}
              value={values.cost}
              disabled={items.length > 0}
              onChange={change('cost')}
              aria-invalid={Boolean(fieldErrors.cost)}
            />
          </Field>

          <div className="field field--full" id="maintenance-items">
            <label>Items (optional)</label>
            <p className="field__hint">
              Break the cost into parts; the total follows the items.
            </p>
            {items.map((item, index) => (
              <div className="item-row" key={item.id}>
                <input
                  id={`item-${item.id}-name`}
                  aria-label={`Item ${index + 1} name`}
                  placeholder="Name"
                  value={item.name}
                  onKeyDown={(event) => onItemKeyDown(event, item.id, 'name')}
                  onChange={(event) =>
                    updateItems(
                      items.map((row) =>
                        row.id === item.id
                          ? { ...row, name: event.target.value }
                          : row,
                      ),
                    )
                  }
                />
                <input
                  id={`item-${item.id}-cost`}
                  aria-label={`Item ${index + 1} cost`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder={`${symbol}0.00`}
                  value={item.cost}
                  onKeyDown={(event) => onItemKeyDown(event, item.id, 'cost')}
                  onChange={(event) =>
                    updateItems(
                      items.map((row) =>
                        row.id === item.id
                          ? { ...row, cost: event.target.value }
                          : row,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  aria-label={`Remove item ${index + 1}`}
                  onClick={() =>
                    updateItems(items.filter((row) => row.id !== item.id))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={addItem}
            >
              Add item
            </button>
            {fieldErrors.items ? (
              <p className="field__error" role="alert">
                {fieldErrors.items}
              </p>
            ) : null}
          </div>

          <Field id="maintenance-vendor" label="Vendor" error={fieldErrors.vendor}>
            <input
              id="maintenance-vendor"
              value={values.vendor}
              onChange={change('vendor')}
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors.vendor)}
            />
          </Field>

          <Field
            id="maintenance-reminder-days"
            label="Remind me every (days)"
            error={fieldErrors.reminder}
            hint="Optional. Creates or updates a reminder for the primary service."
          >
            <input
              id="maintenance-reminder-days"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={values.reminderDays}
              onChange={change('reminderDays')}
            />
          </Field>

          <Field
            id="maintenance-reminder-km"
            label={`Remind me every (${odometerUnitLabel(units)})`}
          >
            <input
              id="maintenance-reminder-km"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={values.reminderKm}
              onChange={change('reminderKm')}
            />
          </Field>

          <Field id="maintenance-notes" label="Notes" error={fieldErrors.notes} full>
            <textarea
              id="maintenance-notes"
              rows={3}
              value={values.notes}
              onChange={change('notes')}
              aria-invalid={Boolean(fieldErrors.notes)}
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
            {submitting ? 'Saving…' : 'Save maintenance'}
          </button>
        </div>
      </form>
    </section>
  )
}
