import {
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

export type SwipeAction = {
  label: string
  onSelect: () => void
  tone?: 'default' | 'accent' | 'danger'
  disabled?: boolean
}

type Props = {
  actions: SwipeAction[]
  children: ReactNode
  className?: string
  contentClassName?: string
}

const ACTION_WIDTH = 76
const SWIPE_THRESHOLD = 8
const OPEN_RATIO = 0.45

type Gesture = {
  pointerId: number
  x: number
  y: number
  offset: number
  axis: 'unknown' | 'horizontal' | 'vertical'
}

/**
 * A row that reveals touch actions when swiped left.
 *
 * Swiping is additive: the same actions stay available through the row's
 * existing menu and links, so the revealed layer is hidden from assistive
 * technology and keyboard focus.
 */
export function SwipeRow({
  actions,
  children,
  className = '',
  contentClassName = '',
}: Props) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [open, setOpen] = useState(false)
  const gesture = useRef<Gesture | null>(null)
  const offsetRef = useRef(0)
  const didSwipe = useRef(false)

  const width = actions.length * ACTION_WIDTH
  const enabled = actions.length > 0

  const setCurrentOffset = (value: number) => {
    offsetRef.current = value
    setOffset(value)
  }

  const close = () => {
    setOpen(false)
    setCurrentOffset(0)
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled || (event.pointerType !== 'touch' && event.pointerType !== 'pen')) {
      return
    }
    didSwipe.current = false
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offset: open ? -width : 0,
      axis: 'unknown',
    }
    setDragging(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) {
      return
    }
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (current.axis === 'unknown') {
      if (
        Math.abs(dx) < SWIPE_THRESHOLD &&
        Math.abs(dy) < SWIPE_THRESHOLD
      ) {
        return
      }
      current.axis =
        Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
      if (current.axis === 'vertical') {
        gesture.current = null
        setDragging(false)
        return
      }
    }
    if (current.axis !== 'horizontal') {
      return
    }
    didSwipe.current = true
    setCurrentOffset(
      Math.min(0, Math.max(-width, current.offset + dx)),
    )
  }

  const finishGesture = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) {
      return
    }
    const wasHorizontal = current.axis === 'horizontal'
    gesture.current = null
    setDragging(false)
    if (!wasHorizontal) {
      return
    }
    const shouldOpen = offsetRef.current <= -width * OPEN_RATIO
    setOpen(shouldOpen)
    setCurrentOffset(shouldOpen ? -width : 0)
    // A synthetic click can follow a drag. Ignore it briefly so the swipe
    // does not immediately activate or close the row, then allow taps again.
    window.setTimeout(() => {
      didSwipe.current = false
    }, 300)
  }

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (didSwipe.current) {
      event.preventDefault()
      event.stopPropagation()
      didSwipe.current = false
      return
    }
    if (open) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  if (!enabled) {
    return (
      <div className={className}>
        <div className={contentClassName}>{children}</div>
      </div>
    )
  }

  return (
    <div
      className={`swipe-row${open ? ' swipe-row--open' : ''}${className ? ` ${className}` : ''}`}
      data-open={open}
      style={{ overflow: offset < 0 ? 'hidden' : undefined }}
    >
      <div
        className="swipe-row__actions"
        style={{
          width: `${width}px`,
          pointerEvents: offset < 0 ? 'auto' : 'none',
        }}
        aria-hidden="true"
      >
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            tabIndex={-1}
            className={`swipe-action swipe-action--${action.tone ?? 'default'}`}
            disabled={action.disabled}
            onClick={() => {
              close()
              action.onSelect()
            }}
          >
            {action.label}
          </button>
        ))}
      </div>
      <div
        className={`swipe-row__content${dragging ? ' swipe-row__content--dragging' : ''}${contentClassName ? ` ${contentClassName}` : ''}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
    </div>
  )
}
