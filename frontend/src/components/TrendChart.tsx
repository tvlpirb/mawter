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
  /** Unit shown beside the y-axis. */
  yUnit: string
  /** Draw a dashed reference line at the mean of the points. */
  showAverage?: boolean
  /** Label shown beside the average line (defaults to the formatted mean). */
  averageLabel?: string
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
  yUnit,
  showAverage = false,
  averageLabel,
}: Props) {
  const theme = readChartTheme()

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
      strokeOpacity={0.6}
      label={{
        value: averageLabel ?? `Avg ${formatValue(average)}`,
        position: 'insideTopRight',
        fill: theme.text,
        fontSize: 10,
      }}
    />
  ) : null

  const axes = (
    <>
      <CartesianGrid stroke={theme.grid} strokeDasharray="3 3" vertical={false} />
      <XAxis
        dataKey="label"
        tick={{ fill: theme.text, fontSize: 11 }}
        tickLine={false}
        axisLine={{ stroke: theme.grid }}
        minTickGap={24}
      />
      <YAxis
        tick={{ fill: theme.text, fontSize: 11 }}
        tickLine={false}
        axisLine={false}
        tickFormatter={formatTick}
        width={52}
        label={{
          value: yUnit,
          angle: -90,
          position: 'insideLeft',
          style: { fill: theme.text, fontSize: 11, textAnchor: 'middle' },
        }}
      />
      <Tooltip
        content={<ChartTooltip formatValue={formatValue} />}
        cursor={
          variant === 'line'
            ? { stroke: theme.text, strokeDasharray: '3 3', strokeOpacity: 0.4 }
            : { fill: theme.grid, fillOpacity: 0.3 }
        }
      />
    </>
  )

  return (
    <div className="trend-chart">
      <div className="trend-chart__header">
        <h3>{title}</h3>
      </div>
      <div className="trend-chart__plot">
        <ResponsiveContainer width="100%" height="100%">
          {variant === 'line' ? (
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {axes}
              {averageLine}
              <Line
                type="monotone"
                dataKey="value"
                stroke={theme.accent}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: theme.accent }}
              />
            </LineChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {axes}
              {averageLine}
              <Bar dataKey="value" fill={theme.accent} radius={[3, 3, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  )
}
