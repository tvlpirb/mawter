import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { errorMessage } from '../api/client'
import {
  useDeleteFillUp,
  useFillUps,
  useVehicleAttachments,
} from '../api/queries'
import { AttachmentsDialog } from '../attachments/AttachmentsDialog'
import { AttachmentIcon } from '../attachments/AttachmentIcon'
import { usePresence } from '../hooks/usePresence'
import type { FillUp } from '../api/fill-ups'
import type { Vehicle } from '../api/vehicles'
import { ConfirmDialog } from './ConfirmDialog'
import { SegmentedControl } from './SegmentedControl'
import { SwipeRow } from './SwipeRow'
import { ErrorState, LoadingState } from './PageState'
import { formatDateShort } from '../dates'
import { formatMoney, formatPricePerUnit } from '../currency'
import { useCurrency } from '../currency-context'
import {
  economyUnitLabel,
  formatEconomy,
  formatEconomyValue,
  loadEconomyUnit,
  saveEconomyUnit,
  type EconomyUnit,
} from '../economy'
import {
  buildFillUpLog,
  buildFillUpSummary,
  economySignal,
} from '../fillup-log'
import {
  convertPricePerLiterToDisplay,
  formatCostPerDistance,
  formatOdometer,
  formatVolume,
  volumeUnitLabel,
} from '../units'
import { useUnits } from '../units-context'

const ECONOMY_UNITS: EconomyUnit[] = ['l_per_100km', 'km_per_l', 'mpg']

const EMPTY_FILL_UPS: FillUp[] = []

type Props = {
  vehicle: Vehicle
}

export function FillUpList({ vehicle }: Props) {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const navigate = useNavigate()

  const [economyUnit, setEconomyUnit] = useState<EconomyUnit>(() =>
    loadEconomyUnit(units),
  )
  const [menuId, setMenuId] = useState<string | null>(null)
  const [lastMenuId, setLastMenuId] = useState<string | null>(null)
  const { mounted: menuMounted, closing: menuClosing } = usePresence(menuId !== null, 120)
  const retainedMenuId = menuId ?? lastMenuId
  const [pendingDelete, setPendingDelete] = useState<FillUp | null>(null)
  const [attachmentTarget, setAttachmentTarget] = useState<FillUp | null>(null)

  const query = useFillUps(vehicle.id)
  const fillUps = query.data ?? EMPTY_FILL_UPS
  const deleteMutation = useDeleteFillUp(vehicle.id)
  const attachmentsQuery = useVehicleAttachments(vehicle.id)
  const attachmentCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const attachment of attachmentsQuery.data ?? []) {
      const key = `${attachment.entity_type}:${attachment.entity_id}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [attachmentsQuery.data])

  const months = useMemo(() => buildFillUpLog(fillUps), [fillUps])
  const summary = useMemo(() => buildFillUpSummary(fillUps), [fillUps])

  const bestWorst = useMemo(() => {
    const values = months
      .flatMap((month) => month.entries)
      .map((entry) => entry.economyKmPerL)
      .filter((value): value is number => value !== null)
    if (values.length < 2) {
      return { best: null, worst: null }
    }
    const best = Math.max(...values)
    const worst = Math.min(...values)
    return best > worst ? { best, worst } : { best: null, worst: null }
  }, [months])

  const selectEconomyUnit = (unit: EconomyUnit) => {
    setEconomyUnit(unit)
    saveEconomyUnit(unit)
  }

  const confirmDelete = () => {
    if (!pendingDelete) {
      return
    }
    deleteMutation.mutate(pendingDelete.id, {
      onSuccess: () => setPendingDelete(null),
    })
  }

  const ready = !query.isPending && !query.isError

  return (
    <div className="fillups">
      <div className="fillups__header">
        <h2>Fill-ups</h2>
        <div className="fillups__header-actions">
          <SegmentedControl
            role="group"
            ariaLabel="Economy unit"
            value={economyUnit}
            onChange={selectEconomyUnit}
            options={ECONOMY_UNITS.map((unit) => ({
              value: unit,
              label: economyUnitLabel(unit),
            }))}
          />
          {!vehicle.archived_at ? (
            <Link
              className="button button--primary"
              to={`/vehicles/${vehicle.id}/fill-ups/new`}
              viewTransition
            >
              Add fill-up
            </Link>
          ) : null}
        </div>
      </div>

      {deleteMutation.error ? (
        <div className="alert" role="alert">
          {errorMessage(deleteMutation.error)}
        </div>
      ) : null}

      {ready && fillUps.length > 0 ? (
        <div className="log-summary">
          <div className="log-summary__grid">
            <div className="log-summary__stat">
              <span className="log-summary__label">Odometer</span>
              <span className="log-summary__value">
                {formatOdometer(
                  summary.currentOdometerKm ?? vehicle.starting_odometer_km,
                  units,
                )}
              </span>
            </div>
            <div className="log-summary__stat">
              <span className="log-summary__label">Distance</span>
              <span className="log-summary__value">
                {formatOdometer(summary.totalDistanceKm, units)}
              </span>
            </div>
            <div className="log-summary__stat">
              <span className="log-summary__label">Spent</span>
              <span className="log-summary__value">
                {formatMoney(summary.totalCost, symbol)}
              </span>
            </div>
            <div className="log-summary__stat">
              <span className="log-summary__label">Avg economy</span>
              <span className="log-summary__value">
                {formatEconomy(summary.averageEconomyKmPerL, economyUnit)}
              </span>
            </div>
          </div>
          {summary.lastFilledAt ? (
            <div className="log-summary__footer">
              Last fill {formatDateShort(summary.lastFilledAt)}
              {summary.totalDistanceKm > 0
                ? ` · ${formatCostPerDistance(
                    summary.totalCost,
                    summary.totalDistanceKm,
                    units,
                    symbol,
                  )}`
                : ''}
            </div>
          ) : null}
        </div>
      ) : null}

      {query.isPending ? <LoadingState label="Loading fill-ups…" /> : null}

      {query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {ready && fillUps.length === 0 ? (
        <div className="empty-state">
          <h3>No fill-ups yet</h3>
          <p>
            {vehicle.archived_at
              ? 'This vehicle has no recorded fill-ups.'
              : 'Log your first fill-up to start tracking mileage and economy.'}
          </p>
        </div>
      ) : null}

      {months.map((month, index) => (
        <section
          className="log-month"
          key={month.key}
          id={index === 0 ? 'mileage-entries' : undefined}
        >
          <header className="log-month__header">
            <h3>{month.label}</h3>
            <span className="log-month__summary">
              {month.totalDistanceKm > 0
                ? `${formatOdometer(month.totalDistanceKm, units)} · `
                : ''}
              {formatVolume(month.totalVolumeL, units)} ·{' '}
              {formatMoney(month.totalCost, symbol)}
              {month.averageEconomyKmPerL !== null
                ? ` · ${formatEconomy(month.averageEconomyKmPerL, economyUnit)}`
                : ''}
            </span>
          </header>

          <ul className="log-list">
            {month.entries.map(({ fillUp, distanceKm, economyKmPerL }) => {
              const total = fillUp.volume_l * fillUp.price_per_liter
              const pricePerUnit = convertPricePerLiterToDisplay(
                fillUp.price_per_liter,
                units,
              )
              const signal =
                economyKmPerL === null
                  ? 'neutral'
                  : economySignal(economyKmPerL, summary.averageEconomyKmPerL)
              const isBest =
                economyKmPerL !== null && economyKmPerL === bestWorst.best
              const isWorst =
                economyKmPerL !== null && economyKmPerL === bestWorst.worst
              const attachmentCount =
                attachmentCounts.get(`fill_up:${fillUp.id}`) ?? 0

              return (
                <li className="log-card log-card--swipe" key={fillUp.id}>
                  <SwipeRow
                    contentClassName="log-card__body"
                    actions={
                      vehicle.archived_at
                        ? []
                        : [
                            {
                              label: 'Edit',
                              tone: 'accent',
                              onSelect: () =>
                                navigate(
                                  `/vehicles/${vehicle.id}/fill-ups/${fillUp.id}/edit`,
                                  { viewTransition: true },
                                ),
                            },
                            {
                              label: 'Delete',
                              tone: 'danger',
                              onSelect: () => setPendingDelete(fillUp),
                            },
                          ]
                    }
                  >
                  <div className="log-card__head">
                    <span className="log-card__date">
                      {formatDateShort(fillUp.filled_at)}
                      {fillUp.is_partial ? (
                        <span className="log-partial" title="Partial fill">
                          P
                        </span>
                      ) : null}
                      {isBest ? (
                        <span className="log-badge log-badge--best">Best</span>
                      ) : null}
                      {isWorst ? (
                        <span className="log-badge log-badge--worst">
                          Worst
                        </span>
                      ) : null}
                    </span>
                    <span className="log-card__odometer">
                      {formatOdometer(fillUp.odometer_km, units)}
                    </span>

                    <button
                      type="button"
                      className="log-card__files"
                      aria-label={`Files for ${formatDateShort(fillUp.filled_at)}${
                        attachmentCount > 0
                          ? `, ${attachmentCount} attached`
                          : ''
                      }`}
                      onClick={() => setAttachmentTarget(fillUp)}
                    >
                      <AttachmentIcon />
                      {attachmentCount > 0 ? (
                        <span>{attachmentCount}</span>
                      ) : null}
                    </button>

                    <div className="log-menu">
                      <button
                        type="button"
                        className="log-menu__toggle"
                        aria-label={`Actions for ${fillUp.filled_at}`}
                        aria-haspopup="menu"
                        aria-expanded={menuId === fillUp.id}
                        onClick={() => {
                          if (menuId === fillUp.id) {
                            setMenuId(null)
                          } else {
                            setLastMenuId(fillUp.id)
                            setMenuId(fillUp.id)
                          }
                        }}
                      >
                        ⋯
                      </button>
                      {menuMounted && retainedMenuId === fillUp.id ? (
                        <>
                          <button
                            type="button"
                            className={`menu-backdrop${menuClosing ? ' menu-backdrop--closing' : ''}`}
                            aria-label="Close actions"
                            onClick={() => setMenuId(null)}
                          />
                          <div
                            className={`fillup-menu${menuClosing ? ' fillup-menu--closing' : ''}`}
                            role="menu"
                          >
                            <Link
                              className="fillup-menu__item"
                              role="menuitem"
                              to={`/vehicles/${vehicle.id}/fill-ups/${fillUp.id}/edit`}
                              viewTransition
                              onClick={() => setMenuId(null)}
                            >
                              Edit
                            </Link>
                            <button
                              type="button"
                              className="fillup-menu__item"
                              role="menuitem"
                              onClick={() => {
                                setMenuId(null)
                                setPendingDelete(fillUp)
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="log-card__grid">
                    <span className="log-card__cost">
                      {formatMoney(total, symbol)}
                    </span>
                    <span className="log-card__cell log-card__cell--right">
                      {distanceKm === null
                        ? '—'
                        : `+${formatOdometer(distanceKm, units)}`}
                    </span>

                    <span className="log-card__cell">
                      {formatVolume(fillUp.volume_l, units)}
                    </span>
                    <span className="log-card__cell log-card__cell--right">
                      {`${formatPricePerUnit(pricePerUnit, symbol)}/${volumeUnitLabel(units)}`}
                    </span>

                    <span
                      className={`log-card__cell log-card__cell--economy log-card__economy--${signal}`}
                    >
                      {economyKmPerL === null
                        ? '—'
                        : `${economyUnitLabel(economyUnit)}: ${formatEconomyValue(
                            economyKmPerL,
                            economyUnit,
                          )}${
                            signal === 'good'
                              ? ' ▲'
                              : signal === 'bad'
                                ? ' ▼'
                                : ''
                          }`}
                    </span>
                    <span className="log-card__cell log-card__cell--right">
                      {distanceKm === null
                        ? '—'
                        : formatCostPerDistance(
                            total,
                            distanceKm,
                            units,
                            symbol,
                          )}
                    </span>
                  </div>

                  {fillUp.station ? (
                    <div className="log-card__station">{fillUp.station}</div>
                  ) : null}
                  </SwipeRow>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this fill-up?"
        message="This entry will be removed. Its volume and odometer will no longer count toward economy."
        confirmLabel="Delete"
        busy={deleteMutation.isPending}
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <AttachmentsDialog
        open={attachmentTarget !== null}
        onClose={() => setAttachmentTarget(null)}
        vehicleId={vehicle.id}
        entityType="fill_up"
        entityId={attachmentTarget?.id ?? ''}
        entityLabel={
          attachmentTarget
            ? `Fill-up ${formatDateShort(attachmentTarget.filled_at)}`
            : 'Fill-up'
        }
        defaultKind="receipt"
        readOnly={Boolean(vehicle.archived_at)}
      />
    </div>
  )
}
