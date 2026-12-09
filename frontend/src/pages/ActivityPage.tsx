import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { errorMessage } from '../api/client'
import { useFleetData } from '../api/queries'
import { buildActivity } from '../activity'
import { ErrorState, LoadingState } from '../components/PageState'
import { SearchLink } from '../components/SearchLink'
import { ServiceIcon } from '../components/ServiceIcon'
import { formatMoney } from '../currency'
import { useCurrency } from '../currency-context'
import { formatDateShort } from '../dates'
import { formatEconomy, loadEconomyUnit, type EconomyUnit } from '../economy'
import { recordServiceLabel } from '../maintenance-types'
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
        <SearchLink />
      </header>

      {months.length === 0 ? (
        <div className="empty-state">
          <h3>No activity yet</h3>
          <p>Fill-ups and maintenance will appear here across all your vehicles.</p>
        </div>
      ) : (
        months.map((month) => (
          <section className="activity-month" key={month.key}>
            <h2 className="activity-month__title">{month.label}</h2>
            <ul className="activity-list">
              {month.items.map((item) => {
                if (item.kind === 'fill-up') {
                  const cost =
                    item.fillUp.volume_l * item.fillUp.price_per_liter
                  return (
                    <li key={`fill-${item.fillUp.id}`}>
                      <Link
                        className="activity-row"
                        to={`/vehicles/${item.vehicle.id}`}
                        viewTransition
                      >
                        <span className="activity-row__date">
                          {formatDateShort(item.fillUp.filled_at)}
                        </span>
                        <span className="activity-row__meta">
                          <strong>{item.vehicle.name}</strong>
                          <span>
                            Fuel · {formatOdometer(item.fillUp.odometer_km, units)} ·{' '}
                            {formatMoney(cost, symbol)}
                          </span>
                        </span>
                        <span className="activity-row__economy">
                          {formatEconomy(item.entry.economyKmPerL, economyUnit)}
                        </span>
                      </Link>
                    </li>
                  )
                }

                const { record } = item
                return (
                  <li key={`maintenance-${record.id}`}>
                    <Link
                      className="activity-row"
                      to={`/vehicles/${item.vehicle.id}`}
                      viewTransition
                    >
                      <span className="activity-row__date">
                        {formatDateShort(record.performed_at)}
                      </span>
                      <span className="activity-row__meta">
                        <strong>{item.vehicle.name}</strong>
                        <span className="activity-row__detail">
                          <ServiceIcon serviceType={record.service_type} inline />
                          {recordServiceLabel(record)} ·{' '}
                          {formatOdometer(record.odometer_km, units)}
                        </span>
                      </span>
                      <span className="activity-row__economy">
                        {record.cost === null ? '—' : formatMoney(record.cost, symbol)}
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
