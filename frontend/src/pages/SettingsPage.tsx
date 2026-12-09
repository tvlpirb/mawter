import { useRef, useState, type ChangeEvent } from 'react'

import { errorMessage } from '../api/client'
import { listFillUps } from '../api/fill-ups'
import { listVehicles } from '../api/vehicles'
import { useAppAuth } from '../auth/useAppAuth'
import { usePwaInstall } from '../pwa/install'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SearchLink } from '../components/SearchLink'
import { SegmentedControl } from '../components/SegmentedControl'
import { CURRENCY_OPTIONS } from '../currency'
import { useCurrency } from '../currency-context'
import {
  applyImport,
  computeImportPreview,
  type ImportPreview,
} from '../import-export/apply'
import { parseCsv, serializeFullCsv, type ParsedVehicle } from '../import-export/csv'
import { downloadTextFile } from '../import-export/download'
import {
  applyDensity,
  applyLanguage,
  applyShape,
  applyTheme,
  DENSITY_OPTIONS,
  LANGUAGE_OPTIONS,
  loadDensity,
  loadLanguage,
  loadShape,
  loadTheme,
  SHAPE_OPTIONS,
  THEME_OPTIONS,
  type DensityId,
  type LanguageId,
  type ShapeId,
  type ThemeId,
} from '../theme'
import { useUnits } from '../units-context'

type PendingImport = {
  parsed: ParsedVehicle[]
  preview: ImportPreview
}

export function SettingsPage() {
  const { units, setUnits } = useUnits()
  const { symbol, setSymbol } = useCurrency()
  const { signOut } = useAppAuth()
  const { installed, canInstall, ios, install } = usePwaInstall()

  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [theme, setTheme] = useState<ThemeId>(loadTheme)
  const [density, setDensity] = useState<DensityId>(loadDensity)
  const [shape, setShape] = useState<ShapeId>(loadShape)
  const [language, setLanguage] = useState<LanguageId>(loadLanguage)

  const chooseTheme = (id: ThemeId) => {
    setTheme(id)
    applyTheme(id)
  }

  const chooseDensity = (id: DensityId) => {
    setDensity(id)
    applyDensity(id)
  }

  const chooseShape = (id: ShapeId) => {
    setShape(id)
    applyShape(id)
  }

  const chooseLanguage = (id: LanguageId) => {
    setLanguage(id)
    applyLanguage(id)
  }

  const exportAll = async () => {
    setBusy(true)
    setStatus('')
    try {
      const vehicles = await listVehicles('all')
      const entries = await Promise.all(
        vehicles.map(async (vehicle) => ({
          vehicle,
          fillUps: await listFillUps(vehicle.id),
        })),
      )
      downloadTextFile('driveiq-export.csv', serializeFullCsv(entries))
      setStatus('Exported.')
    } catch (error) {
      setStatus(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const onImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    setBusy(true)
    setStatus('')
    try {
      const parsed = parseCsv(await file.text())
      if (parsed.vehicles.length === 0) {
        setStatus(parsed.errors.length > 0 ? parsed.errors[0] : 'No vehicles found in that file.')
        return
      }
      const preview = await computeImportPreview(parsed.vehicles)
      setPendingImport({ parsed: parsed.vehicles, preview })
    } catch (error) {
      setStatus(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const confirmImport = async () => {
    if (!pendingImport) {
      return
    }
    setBusy(true)
    try {
      const summary = await applyImport(pendingImport.parsed)
      const failed = summary.errors > 0 ? ` ${summary.errors} failed.` : ''
      setStatus(
        `Imported — ${summary.vehiclesAdded} vehicles added, ${summary.vehiclesUpdated} updated; ` +
          `${summary.fillUpsAdded} fill-ups added, ${summary.fillUpsUpdated} updated.${failed}`,
      )
    } catch (error) {
      setStatus(errorMessage(error))
    } finally {
      setBusy(false)
      setPendingImport(null)
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Settings</h1>
        </div>
        <div className="header-actions">
          <SearchLink />
          {signOut ? (
            <button
              type="button"
              className="button button--ghost"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          ) : null}
        </div>
      </header>

      <div className="panel">
        <fieldset className="fieldset">
          <legend>Theme</legend>
          <p className="muted">Colour palette for the whole app.</p>
          {THEME_OPTIONS.map((option) => (
            <label className="radio" key={option.id}>
              <input
                type="radio"
                name="theme"
                value={option.id}
                checked={theme === option.id}
                onChange={() => chooseTheme(option.id)}
              />
              <span
                className="theme-swatch"
                style={{ background: option.accent }}
                aria-hidden="true"
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        <fieldset className="fieldset">
          <legend>Density</legend>
          <SegmentedControl
            role="group"
            ariaLabel="Density"
            value={density}
            onChange={chooseDensity}
            options={DENSITY_OPTIONS.map((option) => ({
              value: option.id,
              label: option.label,
            }))}
          />
        </fieldset>

        <fieldset className="fieldset">
          <legend>Shape</legend>
          <SegmentedControl
            role="group"
            ariaLabel="Shape"
            value={shape}
            onChange={chooseShape}
            options={SHAPE_OPTIONS.map((option) => ({
              value: option.id,
              label: option.label,
            }))}
          />
        </fieldset>

        <fieldset className="fieldset">
          <legend>Design language</legend>
          <p className="muted">Experimental layout language.</p>
          <select
            aria-label="Design language"
            value={language}
            onChange={(event) =>
              chooseLanguage(event.target.value as LanguageId)
            }
          >
            {LANGUAGE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </fieldset>
      </div>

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

        <fieldset className="fieldset">
          <legend>Data</legend>
          <p className="muted">
            Export or import in the Fuelio-compatible CSV format.
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="button button--ghost"
              onClick={() => void exportAll()}
              disabled={busy}
            >
              Export all
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
            >
              Import CSV
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(event) => void onImportFile(event)}
            />
          </div>
          {status ? (
            <p className="muted" role="status">
              {status}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="fieldset">
          <legend>Install app</legend>
          {installed ? (
            <p className="muted">
              Installed. You're using the standalone app, without a browser bar.
            </p>
          ) : canInstall ? (
            <>
              <p className="muted">
                Install driveIQ to open it full-screen, without the browser bar.
              </p>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void install()}
              >
                Install driveIQ
              </button>
            </>
          ) : (
            <p className="muted">
              {ios
                ? 'In Safari, tap Share, then “Add to Home Screen” to install.'
                : 'Use your browser menu, then “Install app” or “Add to Home screen”.'}
            </p>
          )}
        </fieldset>

        <fieldset className="fieldset">
          <legend>About</legend>
          <p className="muted">driveIQ {__APP_VERSION__}</p>
          <p className="muted">API surface: /api/v1</p>
          <p className="muted">
            3D vehicle model:{' '}
            <a
              href="https://sketchfab.com/3d-models/toyota-landcruiser-200-series-stock-fbx-3020fa24fc0b4f0bbf2b8d79e2a0af8c"
              target="_blank"
              rel="noreferrer"
            >
              “Toyota Landcruiser 200 Series Stock .FBX”
            </a>{' '}
            by{' '}
            <a href="https://sketchfab.com/claveranass" target="_blank" rel="noreferrer">
              claveranass
            </a>
            ,{' '}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY 4.0
            </a>
            . Modified (decimated/compressed).
          </p>
        </fieldset>
      </div>

      <ConfirmDialog
        open={pendingImport !== null}
        title="Import this file?"
        message={
          pendingImport
            ? `Add ${pendingImport.preview.vehiclesAdded} vehicle(s) and ${pendingImport.preview.fillUpsAdded} fill-up(s); ` +
              `overwrite ${pendingImport.preview.vehiclesUpdated} vehicle(s) and ${pendingImport.preview.fillUpsUpdated} fill-up(s).`
            : ''
        }
        confirmLabel="Import"
        busy={busy}
        onConfirm={() => void confirmImport()}
        onCancel={() => setPendingImport(null)}
      />
    </section>
  )
}
