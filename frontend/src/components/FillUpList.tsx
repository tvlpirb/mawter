import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { deleteFillUp, listFillUps, type FillUp } from '../api/fill-ups'
import type { Vehicle } from '../api/vehicles'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorState, LoadingState } from './PageState'
import { formatDateShort } from '../dates'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import {
  economyUnitLabel,
  formatEconomyValue,
  loadEconomyUnit,
  saveEconomyUnit,
  type EconomyUnit,
} from '../economy'
import { buildFillUpLog } from '../fillup-log'
import {
  convertKilometersToDisplay,
  convertLitersToDisplay,
  formatNumber,
  formatOdometer,
  formatVolume,
  odometerUnitLabel,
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

      {status === 'ready' && fillUps.length > 0 ? (
        <div className="log-columns" aria-hidden="true">
          <span>Date</span>
          <span>Odo {odometerUnitLabel(units)}</span>
          <span>Dist {odometerUnitLabel(units)}</span>
          <span>Vol {volumeUnitLabel(units)}</span>
          <span>Cost</span>
          <span>{economyUnitLabel(economyUnit)}</span>
          <span />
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
            </span>
          </header>

          <ul className="log-list">
            {month.entries.map(({ fillUp, distanceKm, economyKmPerL }) => (
              <li className="log-row" key={fillUp.id}>
                <span className="log-cell log-cell--date">
                  {formatDateShort(fillUp.filled_at)}
                  {fillUp.is_partial ? (
                    <span className="log-partial" title="Partial fill">
                      P
                    </span>
                  ) : null}
                </span>
                <span className="log-cell">
                  {formatNumber(
                    convertKilometersToDisplay(fillUp.odometer_km, units),
                  )}
                </span>
                <span className="log-cell log-cell--muted">
                  {distanceKm === null
                    ? '—'
                    : `+${formatNumber(convertKilometersToDisplay(distanceKm, units))}`}
                </span>
                <span className="log-cell log-cell--muted">
                  {formatNumber(convertLitersToDisplay(fillUp.volume_l, units), 2)}
                </span>
                <span className="log-cell log-cell--muted">
                  {formatMoney(fillUp.volume_l * fillUp.price_per_liter, symbol)}
                </span>
                <span className="log-cell log-cell--economy">
                  {economyKmPerL === null
                    ? '—'
                    : formatEconomyValue(economyKmPerL, economyUnit)}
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
              </li>
            ))}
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
