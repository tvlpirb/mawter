import { useEffect, useRef, useState } from 'react'

export type TrendPoint = {
  label: string
  value: number
}

type Props = {
  title: string
  points: TrendPoint[]
  variant: 'line' | 'bar'
  formatValue: (value: number) => string
}

const HEIGHT = 140
const PAD = 6

/** A minimal single-series line or bar chart that follows the app theme. */
export function TrendChart({ title, points, variant, formatValue }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(300)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const element = containerRef.current
    if (!element) {
      return
    }
    if (typeof ResizeObserver === 'undefined') {
      setWidth(element.clientWidth || 300)
      return
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) {
        setWidth(entry.contentRect.width || 300)
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  if (points.length === 0) {
    return null
  }

  const plotWidth = width - 2 * PAD
  const plotHeight = HEIGHT - 2 * PAD
  const values = points.map((point) => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const n = points.length

  const x = (index: number) =>
    n <= 1 ? width / 2 : PAD + (index * plotWidth) / (n - 1)
  const y = (value: number) =>
    PAD + plotHeight - ((value - min) / range) * plotHeight

  const gridValues = [min, min + range / 2, max]

  const handleMove = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) {
      return
    }
    const ratio = (clientX - rect.left) / rect.width
    const index = Math.round(ratio * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, index)))
  }

  return (
    <div className="trend-chart">
      <div className="trend-chart__header">
        <h3>{title}</h3>
        {hover !== null ? (
          <span className="trend-chart__value">
            {formatValue(points[hover].value)}
          </span>
        ) : null}
      </div>
      <div
        ref={containerRef}
        className="trend-chart__plot"
        onMouseMove={(event) => handleMove(event.clientX)}
        onMouseLeave={() => setHover(null)}
      >
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={title}
          data-testid="trend-chart"
        >
          {gridValues.map((value, index) => (
            <line
              key={index}
              x1={PAD}
              x2={width - PAD}
              y1={y(value)}
              y2={y(value)}
              className="trend-chart__grid"
            />
          ))}

          {variant === 'bar' ? (
            points.map((point, index) => {
              const barWidth = Math.max(4, plotWidth / n - 4)
              return (
                <rect
                  key={index}
                  x={x(index) - barWidth / 2}
                  y={y(point.value)}
                  width={barWidth}
                  height={HEIGHT - PAD - y(point.value)}
                  rx={2}
                  className="trend-chart__bar"
                />
              )
            })
          ) : (
            <polyline
              points={points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ')}
              fill="none"
              className="trend-chart__line"
            />
          )}

          {hover !== null ? (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD}
              y2={HEIGHT - PAD}
              className="trend-chart__crosshair"
            />
          ) : null}
        </svg>
        {hover !== null ? (
          <div
            className="trend-chart__tooltip"
            style={{ left: `${(x(hover) / width) * 100}%` }}
          >
            <span>{points[hover].label}</span>
            <strong>{formatValue(points[hover].value)}</strong>
          </div>
        ) : null}
      </div>
      <div className="trend-chart__footer">
        <span>{points[0].label}</span>
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  )
}
