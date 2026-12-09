import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { errorMessage } from '../api/client'
import type { FillUp } from '../api/fill-ups'
import type { MaintenanceRecord } from '../api/maintenance'
import type { MaintenanceReminder } from '../api/reminders'
import {
  useFillUps,
  useMaintenance,
  useReminders,
  useVehicle,
} from '../api/queries'
import { BackLink } from '../components/BackLink'
import { ErrorState, LoadingState } from '../components/PageState'
import { SegmentedControl } from '../components/SegmentedControl'
import { ServiceIcon } from '../components/ServiceIcon'
import { VehicleDiagram } from '../components/VehicleDiagram'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateOnly } from '../dates'
import {
  buildMaintenanceSchedule,
  nextServiceText,
  type ScheduleStatus,
} from '../maintenance-schedule'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'
import {
  buildDiagramPoints,
  defaultDiagramPoint,
  DIAGRAM_HOTSPOTS,
} from '../vehicle-diagram'
import {
  inferServiceMapModel,
  isServiceMapModelId,
  loadServiceMapModel,
  saveServiceMapModel,
  SERVICE_MAP_MODELS,
} from '../service-map-models'
import { supportsWebGL } from '../webgl'

const VehicleScene = lazy(() => import('../components/VehicleScene'))

const STATUS_LABEL: Record<ScheduleStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  upcoming: 'Upcoming',
  not_started: 'Not started',
  completed: 'Completed',
  untracked: 'Not tracked',
}

const EMPTY_RECORDS: MaintenanceRecord[] = []
const EMPTY_REMINDERS: MaintenanceReminder[] = []
const EMPTY_FILL_UPS: FillUp[] = []

/** A prototype visual map of services on the vehicle. */
export function ServiceMapPage() {
  const { vehicleId } = useParams()
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const canUse3d = useMemo(() => supportsWebGL(), [])
  const [view, setView] = useState<'3d' | 'flat'>(
    canUse3d ? '3d' : 'flat',
  )

  const vehicleQuery = useVehicle(vehicleId)
  const recordsQuery = useMaintenance(vehicleId)
  const remindersQuery = useReminders(vehicleId)
  const fillUpsQuery = useFillUps(vehicleId)

  const vehicle = vehicleQuery.data ?? null
  const inferredModel = inferServiceMapModel(vehicle)
  const requestedModel = searchParams.get('map')
  const storedModel = vehicleId ? loadServiceMapModel(vehicleId) : null
  const modelId = isServiceMapModelId(requestedModel)
    ? requestedModel
    : (storedModel ?? inferredModel)
  const records = recordsQuery.data ?? EMPTY_RECORDS
  const reminders = remindersQuery.data ?? EMPTY_REMINDERS
  const fillUps = fillUpsQuery.data ?? EMPTY_FILL_UPS

  const rows = useMemo(
    () =>
      vehicle
        ? buildMaintenanceSchedule(records, reminders, fillUps, vehicle)
        : [],
    [vehicle, records, reminders, fillUps],
  )
  const points = useMemo(
    () => buildDiagramPoints(DIAGRAM_HOTSPOTS, rows, records),
    [rows, records],
  )
  const selected =
    points.find((point) => point.id === selectedId) ??
    defaultDiagramPoint(points)
  const reminder = selected
    ? (reminders.find(
        (entry) => entry.service_type === selected.serviceType,
      ) ?? null)
    : null
  const lastRecord = selected?.row?.lastRecord ?? null
  const nextText = selected?.row
    ? nextServiceText(
        selected.row,
        formatDateOnly,
        (km) => formatOdometer(km, units),
      )
    : 'No reminder set'

  if (!vehicleId) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to="/vehicles">← Back</BackLink>
        </p>
        <ErrorState message="Vehicle not found." />
      </section>
    )
  }

  const loading =
    vehicleQuery.isPending ||
    recordsQuery.isPending ||
    remindersQuery.isPending ||
    fillUpsQuery.isPending

  if (loading) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to={`/vehicles/${vehicleId}`}>← Back</BackLink>
        </p>
        <LoadingState label="Loading service map…" />
      </section>
    )
  }

  const error =
    vehicleQuery.error ??
    recordsQuery.error ??
    remindersQuery.error ??
    fillUpsQuery.error

  if (error || !vehicle || !selected) {
    return (
      <section className="page">
        <p className="breadcrumb">
          <BackLink to={`/vehicles/${vehicleId}`}>← Back</BackLink>
        </p>
        <ErrorState
          message={errorMessage(error)}
          onRetry={() => {
            void vehicleQuery.refetch()
            void recordsQuery.refetch()
            void remindersQuery.refetch()
            void fillUpsQuery.refetch()
          }}
        />
      </section>
    )
  }

  return (
    <section className="page service-map-page">
      <p className="breadcrumb">
        <BackLink to={`/vehicles/${vehicle.id}`}>← Back</BackLink>
      </p>

      <header className="page-header">
        <div>
          <p className="eyebrow">Service map · Prototype</p>
          <h1>{vehicle.name}</h1>
          <p className="subtitle">
            {vehicle.make} {vehicle.model} · tap a point or choose a service
            below
          </p>
        </div>
      </header>

      <div className="service-map">
        <div className="service-map__visual">
          {canUse3d ? (
            <div className="service-map__toolbar">
              <label className="service-map__model" htmlFor="service-map-model">
                3D model
                <select
                  id="service-map-model"
                  value={modelId}
                  onChange={(event) => {
                    const next = event.target.value
                    if (!isServiceMapModelId(next) || !vehicleId) {
                      return
                    }
                    saveServiceMapModel(vehicleId, next)
                    const params = new URLSearchParams(searchParams)
                    if (next === inferredModel) {
                      params.delete('map')
                    } else {
                      params.set('map', next)
                    }
                    setSearchParams(params, { replace: true })
                  }}
                >
                  {SERVICE_MAP_MODELS.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label}
                    </option>
                  ))}
                </select>
              </label>
              <SegmentedControl
                className="service-map__view"
                role="group"
                ariaLabel="Map view"
                value={view}
                onChange={(value) => setView(value === 'flat' ? 'flat' : '3d')}
                options={[
                  { value: '3d', label: '3D' },
                  { value: 'flat', label: 'Flat' },
                ]}
              />
            </div>
          ) : null}
          {view === '3d' ? (
            <Suspense
              fallback={
                <div className="vehicle-scene vehicle-scene--loading">
                  Preparing 3D map…
                </div>
              }
            >
              <VehicleScene
                points={points}
                selectedId={selected.id}
                onSelect={setSelectedId}
                modelId={modelId}
              />
            </Suspense>
          ) : (
            <VehicleDiagram
              points={points}
              selectedId={selected.id}
              onSelect={setSelectedId}
              modelId={modelId}
            />
          )}
        </div>

        <aside className="service-map__detail" aria-live="polite">
          <div className="service-map__detail-head">
            <ServiceIcon serviceType={selected.serviceType} />
            <div>
              <h2>{selected.label}</h2>
              <span
                className={`reminder-badge reminder-badge--${selected.status}`}
              >
                {STATUS_LABEL[selected.status]}
              </span>
            </div>
          </div>

          <dl className="service-map__facts">
            <div>
              <dt>Last service</dt>
              <dd>
                {lastRecord
                  ? `${formatDateOnly(lastRecord.performed_at)} · ${formatOdometer(
                      lastRecord.odometer_km,
                      units,
                    )}`
                  : 'Never logged'}
              </dd>
            </div>
            <div>
              <dt>Next due</dt>
              <dd>{nextText}</dd>
            </div>
            <div>
              <dt>Recorded</dt>
              <dd>
                {selected.count === 0
                  ? 'No records yet'
                  : `${selected.count} service${selected.count === 1 ? '' : 's'}${
                      selected.hasCost
                        ? ` · ${formatMoney(selected.totalCost, symbol)}`
                        : ''
                    }`}
              </dd>
            </div>
          </dl>

          {selected.status === 'untracked' ? (
            <p className="muted">
              No record or reminder for this service yet. Log it or add a
              reminder to start tracking it.
            </p>
          ) : null}

          <div className="service-map__actions">
            <Link
              className="button button--ghost button--sm"
              to={`/vehicles/${vehicle.id}/maintenance/service/${encodeURIComponent(selected.serviceType)}`}
              viewTransition
            >
              View history
            </Link>
            {!vehicle.archived_at ? (
              <>
                <Link
                  className="button button--primary button--sm"
                  to={`/vehicles/${vehicle.id}/maintenance/new?service_type=${encodeURIComponent(selected.serviceType)}`}
                  viewTransition
                >
                  Log service
                </Link>
                <Link
                  className="button button--ghost button--sm"
                  to={
                    reminder
                      ? `/vehicles/${vehicle.id}/reminders/${reminder.id}/edit`
                      : `/vehicles/${vehicle.id}/reminders/new?service_type=${encodeURIComponent(selected.serviceType)}`
                  }
                  viewTransition
                >
                  {reminder ? 'Edit reminder' : 'Add reminder'}
                </Link>
              </>
            ) : null}
          </div>
        </aside>
      </div>

      <section className="service-map__list">
        <h2>Services</h2>
        <ul className="diagram-services">
          {points.map((point, index) => (
            <li key={point.id}>
              <button
                type="button"
                className={`diagram-service${point.id === selected.id ? ' is-selected' : ''}`}
                aria-label={`Select ${point.label}`}
                aria-pressed={point.id === selected.id}
                onClick={() => setSelectedId(point.id)}
              >
                <span className="diagram-service__number">{index + 1}</span>
                <ServiceIcon serviceType={point.serviceType} inline />
                <span className="diagram-service__name">{point.label}</span>
                <span
                  className={`diagram-service__status diagram-service__status--${point.status}`}
                >
                  {STATUS_LABEL[point.status]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}
