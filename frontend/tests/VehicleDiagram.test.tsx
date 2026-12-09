import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import { VehicleDiagram } from '../src/components/VehicleDiagram'
import { buildDiagramPoints, DIAGRAM_HOTSPOTS } from '../src/vehicle-diagram'

const points = buildDiagramPoints(DIAGRAM_HOTSPOTS, [], [])

describe('VehicleDiagram', () => {
  it('draws the selected model silhouette', () => {
    const { rerender } = render(
      <VehicleDiagram
        points={points}
        selectedId={points[0]!.id}
        onSelect={vi.fn()}
        modelId="lc200"
      />,
    )
    expect(
      screen.getByRole('img', { name: /Land Cruiser 200 SUV/ }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Land Cruiser 200/)).toBeInTheDocument()

    rerender(
      <VehicleDiagram
        points={points}
        selectedId={points[0]!.id}
        onSelect={vi.fn()}
        modelId="civic2000"
      />,
    )
    expect(
      screen.getByRole('img', { name: /2000 Honda Civic sedan/ }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Honda Civic \(2000\)/)).toBeInTheDocument()
  })
})
