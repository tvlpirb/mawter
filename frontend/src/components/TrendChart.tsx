import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { readChartTheme } from '../chart-theme'
import { prefersReducedMotion } from '../hooks/usePresence'
import type { TrendPoint } from '../stats'

export type TrendPointType = TrendPoint

type Props = {
  title: string
  points: TrendPoint[]
  variant: 'line' | 'bar'
  /** Axis tick formatter, e.g. a compact number. */
  formatTick: (value: number) => string
  /** Tooltip value formatter, including the unit. */
  formatValue: (value: number) => string
  /** Draw a dotted reference line at the mean of the points. */
  showAverage?: boolean
}

type TooltipProps = {
  active?: boolean
  payload?: Array<{ value?: number | string }>
  label?: string | number
  formatValue: (value: number) => string
}

function ChartTooltip({ active, payload, label, formatValue }: TooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null
  }
  const value = payload[0]?.value
  const numeric = typeof value === 'number' ? value : Number(value)
  return (
    <div className="chart-tooltip">
      <span className="chart-tooltip__label">{label}</span>
      <strong className="chart-tooltip__value">
        {formatValue(Number.isFinite(numeric) ? numeric : 0)}
      </strong>
    </div>
  )
}

/** A theme-aware single-series line or bar chart with labelled axes. */
export function TrendChart({
  title,
  points,
  variant,
  formatTick,
  formatValue,
  showAverage = false,
}: Props) {
  const theme = readChartTheme()
  const reduceMotion = prefersReducedMotion()

  if (points.length === 0) {
    return null
  }

  const data = points.map((point) => ({ label: point.label, value: point.value }))
  const average =
    points.reduce((sum, point) => sum + point.value, 0) / points.length

  const averageLine = showAverage ? (
    <ReferenceLine
      y={average}
      stroke={theme.text}
      strokeDasharray="4 4"
      strokeOpacity={0.55}
    />
  ) : null

  const tickText = {
    fill: theme.text,
    fontSize: 10,
    fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
  }

  const axes = (
    <>
      <CartesianGrid stroke={theme.grid} vertical={false} strokeOpacity={0.35} />
      <XAxis
        dataKey="label"
        tick={tickText}
        tickLine={false}
        axisLine={{ stroke: theme.grid }}
        minTickGap={24}
      />
      <YAxis
        tick={tickText}
        tickLine={false}
        axisLine={false}
        tickFormatter={formatTick}
        width={52}
      />
      <Tooltip
        content={<ChartTooltip formatValue={formatValue} />}
        cursor={
          variant === 'line'
            ? { stroke: theme.text, strokeDasharray: '2 2', strokeOpacity: 0.35 }
            : { fill: theme.grid, fillOpacity: 0.25 }
        }
      />
    </>
  )

  return (
    <div className="trend-chart">
      <div className="trend-chart__header">
        <h3>{title}</h3>
        {showAverage ? (
          <span className="trend-chart__average">
            Avg {formatValue(average)}
          </span>
        ) : null}
      </div>
      <div className="trend-chart__plot">
        <ResponsiveContainer width="100%" height="100%">
          {variant === 'line' ? (
            <LineChart data={data} margin={{ top: 8, right: 26, bottom: 0, left: 0 }}>
              {axes}
              {averageLine}
              <Line
                type="linear"
                dataKey="value"
                stroke={theme.accent}
                strokeWidth={2}
                dot={{
                  r: 2.6,
                  fill: theme.surface,
                  stroke: theme.accent,
                  strokeWidth: 1.6,
                }}
                activeDot={{ r: 4.5, fill: theme.accent, strokeWidth: 0 }}
                isAnimationActive={!reduceMotion}
                animationDuration={reduceMotion ? 0 : 550}
                animationEasing="ease-out"
              />
            </LineChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 26, bottom: 0, left: 0 }}>
              {axes}
              <Bar
                dataKey="value"
                fill={theme.accent}
                radius={0}
                maxBarSize={40}
                isAnimationActive={!reduceMotion}
                animationDuration={reduceMotion ? 0 : 500}
                animationEasing="ease-out"
              />
              {averageLine}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  )
}
