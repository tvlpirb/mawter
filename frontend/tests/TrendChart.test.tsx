import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import { TrendChart } from '../src/components/TrendChart'

const points = [
  { label: 'Jan', value: 10 },
  { label: 'Feb', value: 20 },
  { label: 'Mar', value: 15 },
]

describe('TrendChart', () => {
  it('renders a bar chart with its title', () => {
    render(
      <TrendChart
        title="Spend"
        points={points}
        variant="bar"
        formatTick={(value) => `$${value}`}
        formatValue={(value) => `$${value}`}
      />,
    )

    expect(screen.getByText('Spend')).toBeInTheDocument()
  })

  it('renders a line chart with its title', () => {
    render(
      <TrendChart
        title="Economy"
        points={points}
        variant="line"
        formatTick={(value) => `${value}`}
        formatValue={(value) => `${value} l/100km`}
      />,
    )

    expect(screen.getByText('Economy')).toBeInTheDocument()
  })

  it('shows the average beside the title', () => {
    render(
      <TrendChart
        title="Economy"
        points={points}
        variant="line"
        formatTick={(value) => `${value}`}
        formatValue={(value) => `${value} l/100km`}
        showAverage
      />,
    )

    expect(screen.getByText('Avg 15 l/100km')).toBeInTheDocument()
  })

  it('renders nothing when there are no points', () => {
    render(
      <TrendChart
        title="Empty"
        points={[]}
        variant="line"
        formatTick={(value) => `${value}`}
        formatValue={(value) => `${value}`}
      />,
    )

    expect(screen.queryByText('Empty')).not.toBeInTheDocument()
  })
})
