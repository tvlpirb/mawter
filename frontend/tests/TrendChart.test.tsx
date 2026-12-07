import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import { TrendChart } from '../src/components/TrendChart'

const points = [
  { label: 'Jan', value: 10 },
  { label: 'Feb', value: 20 },
  { label: 'Mar', value: 15 },
]

describe('TrendChart', () => {
  it('renders a bar chart with its title and axis labels', () => {
    render(
      <TrendChart
        title="Spend"
        points={points}
        variant="bar"
        formatValue={(value) => `$${value}`}
      />,
    )

    expect(screen.getByText('Spend')).toBeInTheDocument()
    expect(screen.getByTestId('trend-chart')).toBeInTheDocument()
    expect(screen.getByText('Jan')).toBeInTheDocument()
    expect(screen.getByText('Mar')).toBeInTheDocument()
  })

  it('renders a line chart', () => {
    render(
      <TrendChart
        title="Economy"
        points={points}
        variant="line"
        formatValue={(value) => `${value} l/100km`}
      />,
    )

    expect(screen.getByText('Economy')).toBeInTheDocument()
    expect(document.querySelector('.trend-chart__line')).not.toBeNull()
  })

  it('renders nothing when there are no points', () => {
    render(
      <TrendChart title="Empty" points={[]} variant="line" formatValue={String} />,
    )

    expect(screen.queryByText('Empty')).not.toBeInTheDocument()
  })
})
