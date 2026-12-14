import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { listVehicles } from '../data/repository'
import { Modal } from './Modal'
import {
  clearDraftSession,
  cleanupAbandonedDrafts,
  hasTutorialDrafts,
  keepTutorialDrafts,
  readTutorialDrafts,
  removeTutorialDrafts,
  summarizeTutorialDrafts,
  type DraftCounts,
} from '../walkthrough/drafts'
import {
  completeWalkthrough,
  getWalkthroughStatus,
} from '../walkthrough/state'
import {
  endWalkthrough,
  getWalkthroughRuntime,
  setWalkthroughStep,
  startWalkthrough,
  subscribeWalkthrough,
} from '../walkthrough/store'

type WalkthroughStep = {
  key: string
  title: string
  body: string
  anchor: string
  path: (vehicleId: string | null) => string
}

const STEPS: WalkthroughStep[] = [
  {
    key: 'home',
    title: 'Your garage at a glance',
    body: 'Home shows the active vehicle, recent fill-ups, and anything that needs attention.',
    anchor: 'home-overview',
    path: () => '/',
  },
  {
    key: 'add',
    title: 'Add fuel or a service',
    body: 'Tap + to open the add chooser. Refuel logs a fill-up; Log service opens the maintenance form.',
    anchor: 'home-add',
    path: () => '/',
  },
  {
    key: 'service',
    title: 'Log service on the vehicle',
    body: 'Open the vehicle and use Log service. Services reset matching reminders and appear in the history.',
    anchor: 'vehicle-log-service',
    path: (vehicleId) => (vehicleId ? `/vehicles/${vehicleId}` : '/'),
  },
  {
    key: 'reminders',
    title: 'See what is due next',
    body: 'Reminders ranks overdue and upcoming services across vehicles. Home and the vehicle screen summarise the next one.',
    anchor: 'service-header',
    path: () => '/service',
  },
  {
    key: 'stats',
    title: 'Watch the numbers',
    body: 'Stats shows spend, distance, and fuel economy. Change the period or compare all vehicles.',
    anchor: 'stats-header',
    path: () => '/stats',
  },
  {
    key: 'records',
    title: 'Records and sync',
    body: 'Photos and documents stay on this device. Sync status lives in the shell; Settings has backups and the Sync review screen.',
    anchor: 'records-header',
    path: () => '/records',
  },
]

function pathMatches(pathname: string, target: string): boolean {
  return pathname === target || pathname.replace(/\/$/, '') === target
}

function countLabel(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

function describeDrafts(counts: DraftCounts): string {
  const parts: string[] = []
  if (counts.fillUps > 0) parts.push(countLabel(counts.fillUps, 'fill-up'))
  if (counts.maintenance > 0) {
    parts.push(countLabel(counts.maintenance, 'service'))
  }
  if (counts.reminders > 0) parts.push(countLabel(counts.reminders, 'reminder'))
  if (counts.vehicles > 0) parts.push(countLabel(counts.vehicles, 'vehicle'))
  if (parts.length === 0) return 'a few entries'
  if (parts.length === 1) return parts[0]
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * The post-first-vehicle guided walkthrough. It is informational, keeps the
 * highlighted control usable, and does not let tutorial creates reach the
 * outbox until the user chooses Keep at the end.
 */
export function Walkthrough() {
  const location = useLocation()
  const navigate = useNavigate()
  const runtime = useSyncExternalStore(
    subscribeWalkthrough,
    getWalkthroughRuntime,
    getWalkthroughRuntime,
  )
  const [vehicleId, setVehicleId] = useState<string | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [mobile, setMobile] = useState(false)
  const [endAction, setEndAction] = useState<'finish' | 'skip' | null>(null)
  const [draftCounts, setDraftCounts] = useState<DraftCounts | null>(null)
  const [busy, setBusy] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const startingRef = useRef(false)
  const lastNavigationRef = useRef<string | null>(null)
  const requestEndRef = useRef<(action: 'finish' | 'skip') => void>(() => {})

  const step = STEPS[runtime.step]
  const target = step ? step.path(vehicleId) : null
  const onStepPath =
    runtime.active && step !== undefined && target !== null
      ? pathMatches(location.pathname, target)
      : false

  // Clear drafts left by an abandoned tour from a previous page load.
  useEffect(() => {
    void cleanupAbandonedDrafts().catch(() => undefined)
  }, [])

  // Load the first vehicle for the Log service step, and for the Home data.
  useEffect(() => {
    if (!runtime.active) {
      setVehicleId(null)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const active = await listVehicles('active')
        const vehicles = active.length > 0 ? active : await listVehicles('all')
        if (!cancelled) {
          setVehicleId(vehicles[0]?.id ?? null)
        }
      } catch {
        if (!cancelled) {
          setVehicleId(null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [runtime.active])

  // Start the first-run tour once the workspace has a vehicle and the
  // onboarding setup screens are behind us (not the vehicle form or starter
  // template chooser, which would be yanked away mid-flow).
  useEffect(() => {
    if (runtime.active || getWalkthroughStatus() !== 'pending') {
      return
    }
    const pathname = location.pathname
    const setupComplete =
      pathname === '/' ||
      (/^\/vehicles\/[^/]+$/.test(pathname) &&
        pathname !== '/vehicles/new')
    if (!setupComplete) {
      return
    }
    let cancelled = false
    const attempt = async () => {
      if (
        cancelled ||
        startingRef.current ||
        getWalkthroughRuntime().active
      ) {
        return
      }
      startingRef.current = true
      try {
        const vehicles = await listVehicles('all')
        if (
          !cancelled &&
          vehicles.length > 0 &&
          getWalkthroughStatus() === 'pending'
        ) {
          await startWalkthrough({ replay: false, returnTo: '/' })
        }
      } catch {
        // Retry on the next write or interval.
      } finally {
        startingRef.current = false
      }
    }
    void attempt()
    const onWrite = () => void attempt()
    window.addEventListener('odojournal:local-write', onWrite)
    const timer = window.setInterval(() => void attempt(), 5_000)
    return () => {
      cancelled = true
      window.removeEventListener('odojournal:local-write', onWrite)
      window.clearInterval(timer)
    }
  }, [runtime.active, location.pathname])

  // Move to the screen that owns the current step (once per step/target).
  useEffect(() => {
    if (!runtime.active) {
      lastNavigationRef.current = null
      return
    }
    if (!step || target === null) {
      return
    }
    const key = `${runtime.step}:${target}`
    if (lastNavigationRef.current === key) {
      return
    }
    lastNavigationRef.current = key
    if (location.pathname !== target) {
      navigate(target)
    }
  }, [runtime.active, runtime.step, step, target, location.pathname, navigate])

  // Measure and follow the anchor.
  useLayoutEffect(() => {
    if (!onStepPath || !step) {
      setRect(null)
      return
    }
    let frame = 0
    let attempts = 0
    let cancelled = false
    const find = () =>
      document.querySelector<HTMLElement>(
        `[data-walkthrough="${step.anchor}"]`,
      )
    const measure = () => {
      if (cancelled) {
        return
      }
      const element = find()
      if (!element) {
        attempts += 1
        if (attempts <= 60) {
          frame = requestAnimationFrame(measure)
        } else {
          setRect(null)
        }
        return
      }
      setRect(element.getBoundingClientRect())
    }
    frame = requestAnimationFrame(() => {
      find()?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      measure()
    })
    const update = () => {
      const element = find()
      if (element) {
        setRect(element.getBoundingClientRect())
      }
    }
    window.addEventListener('resize', update)
    document.addEventListener('scroll', update, true)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      document.removeEventListener('scroll', update, true)
    }
  }, [onStepPath, step, runtime.step, location.pathname])

  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 767px)')
    if (!query) {
      return
    }
    const update = () => setMobile(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  useEffect(() => {
    if (onStepPath) {
      headingRef.current?.focus()
    }
  }, [runtime.step, onStepPath])

  const finishEnd = useCallback(
    async (action: 'finish' | 'skip', removeDrafts: boolean) => {
      setBusy(true)
      try {
        if (readTutorialDrafts().length > 0) {
          if (removeDrafts) {
            await removeTutorialDrafts()
          } else {
            await keepTutorialDrafts()
          }
        } else {
          clearDraftSession()
        }
      } catch {
        // Leave the drafts for the next-start cleanup rather than blocking
        // the end of the tour.
      }
      if (!runtime.replay) {
        completeWalkthrough()
      }
      endWalkthrough()
      setBusy(false)
      setEndAction(null)
      setDraftCounts(null)
      navigate(runtime.returnTo, { replace: true })
      void action
    },
    [navigate, runtime.replay, runtime.returnTo],
  )

  const requestEnd = useCallback(
    (action: 'finish' | 'skip') => {
      if (hasTutorialDrafts()) {
        setDraftCounts(summarizeTutorialDrafts())
        setEndAction(action)
        return
      }
      void finishEnd(action, true)
    },
    [finishEnd],
  )
  requestEndRef.current = requestEnd

  useEffect(() => {
    if (!onStepPath) {
      return
    }
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && endAction === null) {
        event.preventDefault()
        requestEndRef.current('skip')
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onStepPath, endAction])

  const cardStyle = useMemo<CSSProperties | undefined>(() => {
    if (mobile || !rect) {
      return undefined
    }
    const width = 340
    const margin = 16
    const estimatedHeight = 250
    const preferredLeft = rect.right + margin
    const left =
      preferredLeft + width <= window.innerWidth - margin
        ? preferredLeft
        : Math.max(margin, rect.left - width - margin)
    const top = Math.max(
      margin,
      Math.min(rect.top, window.innerHeight - estimatedHeight - margin),
    )
    return { left, top, width }
  }, [mobile, rect])

  if (!runtime.active || !step || !onStepPath) {
    return null
  }

  const last = runtime.step === STEPS.length - 1
  const progress = `${runtime.step + 1} of ${STEPS.length}`
  // A bottom sheet would cover a bottom-anchored target such as the add
  // button; flip it to the top when the target is in the lower half.
  const mobileTop =
    mobile && rect !== null && rect.top > window.innerHeight / 2

  return (
    <>
      {rect ? (
        <div
          className="walkthrough__spotlight"
          aria-hidden="true"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      ) : null}
      <section
        className={`walkthrough__card${
          rect ? '' : ' walkthrough__card--centered'
        }${mobileTop ? ' walkthrough__card--top' : ''}`}
        style={cardStyle}
        role="region"
        aria-label={`Walkthrough, step ${progress}`}
      >
        <p className="walkthrough__eyebrow">Walkthrough · Step {progress}</p>
        <h2 ref={headingRef} tabIndex={-1}>
          {step.title}
        </h2>
        <p className="walkthrough__body">{step.body}</p>
        <div className="walkthrough__dots" aria-hidden="true">
          {STEPS.map((entry, index) => (
            <span
              key={entry.key}
              className={`walkthrough__dot${
                index === runtime.step ? ' walkthrough__dot--active' : ''
              }${index < runtime.step ? ' walkthrough__dot--done' : ''}`}
            />
          ))}
        </div>
        <div className="walkthrough__actions">
          {runtime.step > 0 ? (
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={() => setWalkthroughStep(runtime.step - 1)}
              disabled={busy}
            >
              Back
            </button>
          ) : (
            <span aria-hidden="true" />
          )}
          <span className="walkthrough__actions-end">
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={() => requestEnd('skip')}
              disabled={busy}
            >
              Skip
            </button>
            <button
              type="button"
              className="button button--primary button--sm"
              onClick={() =>
                last ? requestEnd('finish') : setWalkthroughStep(runtime.step + 1)
              }
              disabled={busy}
            >
              {last ? 'Finish' : 'Next'}
            </button>
          </span>
        </div>
      </section>

      <Modal
        open={endAction !== null && draftCounts !== null}
        title="Remove tutorial entries?"
        onClose={() => {
          if (!busy) {
            setEndAction(null)
            setDraftCounts(null)
          }
        }}
      >
        <p>
          You added {draftCounts ? describeDrafts(draftCounts) : 'entries'}{' '}
          while touring. They have not been synced. Remove them, or keep them
          as real records.
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="button button--ghost"
            onClick={() => {
              setEndAction(null)
              setDraftCounts(null)
            }}
            disabled={busy}
          >
            Keep touring
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={() =>
              endAction ? void finishEnd(endAction, false) : undefined
            }
            disabled={busy}
          >
            Keep entries
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() =>
              endAction ? void finishEnd(endAction, true) : undefined
            }
            disabled={busy}
          >
            {busy ? 'Working…' : 'Remove entries'}
          </button>
        </div>
      </Modal>
    </>
  )
}
