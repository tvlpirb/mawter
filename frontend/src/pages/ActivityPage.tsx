import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFleetData } from '../api/queries'
import { buildActivity } from '../activity'
import { ErrorState, LoadingState } from '../components/PageState'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort } from '../dates'
import { formatEconomy, loadEconomyUnit, type EconomyUnit } from '../economy'
import { formatOdometer } from '../units'
import { useUnits } from '../units-context'

export function ActivityPage() {
  const { units } = useUnits()
  const { symbol } = useCurrency()
  const [economyUnit] = useState<EconomyUnit>(() => loadEconomyUnit(units))

  const { entries, pending, error } = useFleetData()
  const months = useMemo(() => buildActivity(entries), [entries])

  if (pending) {
    return <LoadingState label="Loading activity…" />
  }

  if (error) {
    return <ErrorState message={errorMessage(error)} />
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Logbook</p>
          <h1>Activity</h1>
        </div>
      </header>

      {months.length === 0 ? (
        <div className="empty-state">
          <h3>No activity yet</h3>
          <p>Fill-ups will appear here across all your vehicles.</p>
        </div>
      ) : (
        months.map((month) => (
          <section className="activity-month" key={month.key}>
            <h2 className="activity-month__title">{month.label}</h2>
            <ul className="activity-list">
              {month.entries.map(({ vehicle, entry }) => {
                const cost = entry.fillUp.volume_l * entry.fillUp.price_per_liter
                return (
                  <li key={entry.fillUp.id}>
                    <Link
                      className="activity-row"
                      to={`/vehicles/${vehicle.id}`}
                      viewTransition
                    >
                      <span className="activity-row__date">
                        {formatDateShort(entry.fillUp.filled_at)}
                      </span>
                      <span className="activity-row__meta">
                        <strong>{vehicle.name}</strong>
                        <span>
                          {formatOdometer(entry.fillUp.odometer_km, units)} ·{' '}
                          {formatMoney(cost, symbol)}
                        </span>
                      </span>
                      <span className="activity-row__economy">
                        {formatEconomy(entry.economyKmPerL, economyUnit)}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}
    </section>
  )
}
