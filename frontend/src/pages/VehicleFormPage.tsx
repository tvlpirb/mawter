import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { ApiError, errorMessage } from '../api/client'
import { useCreateVehicle, useUpdateVehicle, useVehicle } from '../api/queries'
import {
  type Vehicle,
  type VehicleInput,
  type VehicleUpdate,
} from '../api/vehicles'
import { ErrorState, LoadingState } from '../components/PageState'
import { BackLink } from '../components/BackLink'
import { completeOnboarding } from '../onboarding/state'
import {
  convertDisplayToKilometers,
  odometerToInput,
  odometerUnitLabel,
  type UnitSystem,
} from '../units'
import { useUnits } from '../units-context'

type Mode = 'create' | 'edit'

type FormValues = {
  name: string
  make: string
  model: string
  year: string
  license_plate: string
  starting_odometer_km: string
  notes: string
}

const EMPTY: FormValues = {
  name: '',
  make: '',
  model: '',
  year: '',
  license_plate: '',
  starting_odometer_km: '',
  notes: '',
}

const FIELD_IDS: Record<keyof FormValues, string> = {
  name: 'vehicle-name',
  make: 'vehicle-make',
  model: 'vehicle-model',
  year: 'vehicle-year',
  license_plate: 'vehicle-license-plate',
  starting_odometer_km: 'vehicle-odometer',
  notes: 'vehicle-notes',
}

function focusFirstError(errors: Record<string, string>): void {
  const first = Object.keys(errors)[0]
  if (!first) {
    return
  }
  const id = FIELD_IDS[first as keyof FormValues]
  if (id) {
    setTimeout(() => document.getElementById(id)?.focus(), 0)
  }
}

function toValues(vehicle: Vehicle, units: UnitSystem): FormValues {
  return {
    name: vehicle.name,
    make: vehicle.make,
    model: vehicle.model,
    year: String(vehicle.year),
    license_plate: vehicle.license_plate ?? '',
    starting_odometer_km: odometerToInput(vehicle.starting_odometer_km, units),
    notes: vehicle.notes ?? '',
  }
}

function toPayload(values: FormValues, units: UnitSystem): VehicleInput {
  const odometer =
    values.starting_odometer_km.trim() === ''
      ? null
      : Math.round(
          convertDisplayToKilometers(
            Number(values.starting_odometer_km),
            units,
          ) * 10,
        ) / 10

  return {
    name: values.name.trim(),
    make: values.make.trim(),
    model: values.model.trim(),
    year: Number(values.year),
    license_plate: values.license_plate.trim() || null,
    starting_odometer_km: odometer,
    notes: values.notes.trim() || null,
  }
}

function validate(values: FormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  const required: Array<[keyof FormValues, string]> = [
    ['name', 'Name'],
    ['make', 'Make'],
    ['model', 'Model'],
  ]

  for (const [field, label] of required) {
    if (!values[field].trim()) {
      errors[field] = `${label} is required.`
    }
  }

  for (const [field, label] of required) {
    if (values[field].trim().length > 80) {
      errors[field] = `${label} must be 80 characters or fewer.`
    }
  }

  const maximumYear = new Date().getFullYear() + 1
  const year = Number(values.year)
  if (!values.year.trim()) {
    errors.year = 'Year is required.'
  } else if (!Number.isInteger(year)) {
    errors.year = 'Enter a whole year.'
  } else if (year < 1886 || year > maximumYear) {
    errors.year = `Enter a year between 1886 and ${maximumYear}.`
  }

  if (values.license_plate.trim().length > 32) {
    errors.license_plate = 'License plate must be 32 characters or fewer.'
  }

  if (values.starting_odometer_km.trim()) {
    const odometer = Number(values.starting_odometer_km)
    if (!Number.isFinite(odometer) || odometer < 0) {
      errors.starting_odometer_km = 'Enter a number of 0 or greater.'
    }
  }

  if (values.notes.trim().length > 2000) {
    errors.notes = 'Notes must be 2000 characters or fewer.'
  }

  return errors
}

function diffPayload(
  initial: VehicleInput,
  next: VehicleInput,
): VehicleUpdate {
  const changes: VehicleUpdate = {}
  if (next.name !== initial.name) changes.name = next.name
  if (next.make !== initial.make) changes.make = next.make
  if (next.model !== initial.model) changes.model = next.model
  if (next.year !== initial.year) changes.year = next.year
  if (next.license_plate !== initial.license_plate)
    changes.license_plate = next.license_plate
  if (next.starting_odometer_km !== initial.starting_odometer_km)
    changes.starting_odometer_km = next.starting_odometer_km
  if (next.notes !== initial.notes) changes.notes = next.notes
  return changes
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
      className={`field${full ? ' field--full' : ''}${error ? ' field--error' : ''}`}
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

export function VehicleFormPage({ mode }: { mode: Mode }) {
  const isEdit = mode === 'edit'
  const { vehicleId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const firstVehicle =
    !isEdit && searchParams.get('onboarding') === '1'
  const { units } = useUnits()

  const createMutation = useCreateVehicle()
  const updateMutation = useUpdateVehicle(vehicleId ?? '')

  const vehicleQuery = useVehicle(isEdit ? vehicleId : undefined)
  const vehicle = vehicleQuery.data ?? null

  const [values, setValues] = useState<FormValues>(EMPTY)
  const [initial, setInitial] = useState<VehicleInput | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loading = isEdit && vehicleQuery.isPending
  const loadError =
    isEdit && vehicleQuery.isError
      ? errorMessage(vehicleQuery.error)
      : isEdit && !loading && !vehicle
        ? 'Vehicle not found.'
        : ''

  // Sync freshly-loaded data into the editable form state once it is ready.
  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    if (!isEdit || !vehicle) {
      return
    }
    const next = toValues(vehicle, units)
    setValues(next)
    setInitial(toPayload(next, units))
  }, [isEdit, vehicle, units])
  // oxlint-enable react/set-state-in-effect

  const handleChange =
    (field: keyof FormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const errors = validate(values)
    setFieldErrors(errors)
    setFormError('')
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors)
      return
    }

    setSubmitting(true)
    try {
      const payload = toPayload(values, units)
      if (isEdit) {
        if (!vehicleId) {
          return
        }
        const changes = initial ? diffPayload(initial, payload) : payload
        if (Object.keys(changes).length > 0) {
          await updateMutation.mutateAsync(changes)
        }
        navigate(`/vehicles/${vehicleId}`, { replace: true, viewTransition: true })
      } else {
        const created = await createMutation.mutateAsync(payload)
        completeOnboarding()
        navigate(`/vehicles/${created.id}/templates`, {
          replace: true,
          viewTransition: true,
          state: { notice: 'Vehicle added. Choose starter maintenance.' },
        })
      }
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

  if (isEdit && !vehicleId) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/vehicles">← Back</BackLink>
        </p>
        <ErrorState message="Vehicle not found." />
      </section>
    )
  }

  if (loading) {
    return <LoadingState label="Loading vehicle…" />
  }

  if (loadError) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/vehicles">← Back</BackLink>
        </p>
        <ErrorState message={loadError} />
      </section>
    )
  }

  const backTo =
    isEdit && vehicleId
      ? `/vehicles/${vehicleId}`
      : firstVehicle
        ? '/'
        : '/vehicles'
  const unitLabel = odometerUnitLabel(units)

  return (
    <section className="page">
      <p className="breadcrumb">
        <BackLink to={backTo}>← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">
            {firstVehicle ? 'Getting started' : 'Vehicles'}
          </p>
          <h1>
            {isEdit
              ? 'Edit vehicle'
              : firstVehicle
                ? 'Add your first vehicle'
                : 'Add vehicle'}
          </h1>
          {firstVehicle ? (
            <p className="subtitle">
              Add the basics now; fill-ups and maintenance can follow.
            </p>
          ) : null}
        </div>
      </header>

      {formError ? (
        <div className="alert" role="alert">
          {formError}
        </div>
      ) : null}

      <form
        className="panel form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="field-grid">
          <Field
            id="vehicle-name"
            label="Name"
            required
            error={fieldErrors.name}
            full
            hint="A label such as “Daily driver”."
          >
            <input
              id="vehicle-name"
              value={values.name}
              onChange={handleChange('name')}
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'vehicle-name-error' : undefined}
            />
          </Field>

          <Field
            id="vehicle-make"
            label="Make"
            required
            error={fieldErrors.make}
          >
            <input
              id="vehicle-make"
              value={values.make}
              onChange={handleChange('make')}
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors.make)}
              aria-describedby={fieldErrors.make ? 'vehicle-make-error' : undefined}
            />
          </Field>

          <Field
            id="vehicle-model"
            label="Model"
            required
            error={fieldErrors.model}
          >
            <input
              id="vehicle-model"
              value={values.model}
              onChange={handleChange('model')}
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors.model)}
              aria-describedby={
                fieldErrors.model ? 'vehicle-model-error' : undefined
              }
            />
          </Field>

          <Field
            id="vehicle-year"
            label="Year"
            required
            error={fieldErrors.year}
          >
            <input
              id="vehicle-year"
              type="number"
              inputMode="numeric"
              value={values.year}
              onChange={handleChange('year')}
              aria-invalid={Boolean(fieldErrors.year)}
              aria-describedby={fieldErrors.year ? 'vehicle-year-error' : undefined}
            />
          </Field>

          <Field
            id="vehicle-license-plate"
            label="License plate"
            error={fieldErrors.license_plate}
          >
            <input
              id="vehicle-license-plate"
              value={values.license_plate}
              onChange={handleChange('license_plate')}
              autoComplete="off"
              aria-invalid={Boolean(fieldErrors.license_plate)}
              aria-describedby={
                fieldErrors.license_plate
                  ? 'vehicle-license-plate-error'
                  : undefined
              }
            />
          </Field>

          <Field
            id="vehicle-odometer"
            label={`Starting odometer (${unitLabel})`}
            error={fieldErrors.starting_odometer_km}
            hint="Optional. Stored canonically and shown in your preferred units."
          >
            <input
              id="vehicle-odometer"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={values.starting_odometer_km}
              onChange={handleChange('starting_odometer_km')}
              aria-invalid={Boolean(fieldErrors.starting_odometer_km)}
              aria-describedby={
                fieldErrors.starting_odometer_km
                  ? 'vehicle-odometer-error'
                  : undefined
              }
            />
          </Field>

          <Field
            id="vehicle-notes"
            label="Notes"
            error={fieldErrors.notes}
            full
          >
            <textarea
              id="vehicle-notes"
              rows={4}
              value={values.notes}
              onChange={handleChange('notes')}
              aria-invalid={Boolean(fieldErrors.notes)}
              aria-describedby={
                fieldErrors.notes ? 'vehicle-notes-error' : undefined
              }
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
            {submitting ? 'Saving…' : 'Save vehicle'}
          </button>
        </div>
      </form>
    </section>
  )
}
