import { CURRENCY_OPTIONS } from '../currency'
import { useCurrency } from '../currency-context'
import { useUnits } from '../units-context'

export function SettingsPage() {
  const { units, setUnits } = useUnits()
  const { symbol, setSymbol } = useCurrency()

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Settings</h1>
        </div>
      </header>

      <div className="panel">
        <fieldset className="fieldset">
          <legend>Units</legend>
          <p className="muted">
            Used across every vehicle for distances, volumes, and prices.
          </p>
          <label className="radio">
            <input
              type="radio"
              name="units"
              value="metric"
              checked={units === 'metric'}
              onChange={() => setUnits('metric')}
            />
            Metric (km, L)
          </label>
          <label className="radio">
            <input
              type="radio"
              name="units"
              value="imperial"
              checked={units === 'imperial'}
              onChange={() => setUnits('imperial')}
            />
            Imperial (mi, gal)
          </label>
        </fieldset>

        <fieldset className="fieldset">
          <legend>Currency</legend>
          <p className="muted">Shown before prices; amounts are stored as numbers.</p>
          {CURRENCY_OPTIONS.map((option) => (
            <label className="radio" key={option.symbol}>
              <input
                type="radio"
                name="currency"
                value={option.symbol}
                checked={symbol === option.symbol}
                onChange={() => setSymbol(option.symbol)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        <p className="muted">
          Theme, data export, and install help are coming later.
        </p>
      </div>
    </section>
  )
}
