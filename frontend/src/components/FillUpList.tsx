import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { deleteFillUp, listFillUps, type FillUp } from '../api/fill-ups'
import type { Vehicle } from '../api/vehicles'
import { ConfirmDialog } from './ConfirmDialog'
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

type Props = {
  vehicle: Vehicle
}

export function FillUpList({ vehicle }: Props) {
  const { units } = useUnits()
  const { symbol } = useCurrency()

  const [fillUps, setFillUps] = useState<FillUp[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [economyUnit, setEconomyUnit] = useState<EconomyUnit>(() =>
    loadEconomyUnit(units),
  )
  const [menuId, setMenuId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<FillUp | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    listFillUps(vehicle.id)
      .then((data) => {
        if (!active) {
          return
        }
        setFillUps(data)
        setStatus('ready')
      })
      .catch((loadError) => {
        if (!active) {
          return
        }
        setError(errorMessage(loadError))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [vehicle.id, reloadKey])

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

  const confirmDelete = async () => {
    if (!pendingDelete) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await deleteFillUp(vehicle.id, pendingDelete.id)
      setPendingDelete(null)
      setStatus('loading')
      setReloadKey((key) => key + 1)
    } catch (deleteError) {
      setError(errorMessage(deleteError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fillups">
      <div className="fillups__header">
        <h2>Mileage log</h2>
        <div className="fillups__header-actions">
          <div className="segmented" role="group" aria-label="Economy unit">
            {ECONOMY_UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                className={`segmented__item${economyUnit === unit ? ' segmented__item--active' : ''}`}
                aria-pressed={economyUnit === unit}
                onClick={() => selectEconomyUnit(unit)}
              >
                {economyUnitLabel(unit)}
              </button>
            ))}
          </div>
          {!vehicle.archived_at ? (
            <Link
              className="button button--primary"
              to={`/vehicles/${vehicle.id}/fill-ups/new`}
            >
              Add fill-up
            </Link>
          ) : null}
        </div>
      </div>

      {status === 'ready' && fillUps.length > 0 ? (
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

      {status === 'loading' ? <LoadingState label="Loading fill-ups…" /> : null}

      {status === 'error' ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setStatus('loading')
            setReloadKey((key) => key + 1)
          }}
        />
      ) : null}

      {status === 'ready' && fillUps.length === 0 ? (
        <div className="empty-state">
          <h3>No fill-ups yet</h3>
          <p>
            {vehicle.archived_at
              ? 'This vehicle has no recorded fill-ups.'
              : 'Log your first fill-up to start tracking mileage and economy.'}
          </p>
        </div>
      ) : null}

      {months.map((month) => (
        <section className="log-month" key={month.key}>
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

              return (
                <li className="log-card" key={fillUp.id}>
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

                    <div className="log-menu">
                      <button
                        type="button"
                        className="log-menu__toggle"
                        aria-label={`Actions for ${fillUp.filled_at}`}
                        aria-haspopup="menu"
                        aria-expanded={menuId === fillUp.id}
                        onClick={() =>
                          setMenuId(menuId === fillUp.id ? null : fillUp.id)
                        }
                      >
                        ⋯
                      </button>
                      {menuId === fillUp.id ? (
                        <>
                          <button
                            type="button"
                            className="menu-backdrop"
                            aria-label="Close actions"
                            onClick={() => setMenuId(null)}
                          />
                          <div className="fillup-menu" role="menu">
                            <Link
                              className="fillup-menu__item"
                              role="menuitem"
                              to={`/vehicles/${vehicle.id}/fill-ups/${fillUp.id}/edit`}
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
        busy={busy}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
