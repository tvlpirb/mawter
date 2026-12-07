import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { BackLink } from '../src/components/BackLink'

function renderAt(entries: string[], initialIndex: number) {
  return render(
    <MemoryRouter initialEntries={entries} initialIndex={initialIndex}>
      <Routes>
        <Route path="/a" element={<div>A screen</div>} />
        <Route
          path="/b"
          element={<BackLink to="/fallback">← Back</BackLink>}
        />
        <Route path="/fallback" element={<div>Fallback screen</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('BackLink', () => {
  it('returns to the previous history entry', () => {
    renderAt(['/a', '/b'], 1)

    fireEvent.click(screen.getByRole('link', { name: '← Back' }))
    expect(screen.getByText('A screen')).toBeInTheDocument()
  })

  it('falls back to the parent when there is no history', () => {
    renderAt(['/b'], 0)

    fireEvent.click(screen.getByRole('link', { name: '← Back' }))
    expect(screen.getByText('Fallback screen')).toBeInTheDocument()
  })
})
