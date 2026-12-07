import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

import { ConfirmDialog } from '../src/components/ConfirmDialog'

const baseProps = {
  title: 'Archive vehicle?',
  message: 'It will be hidden.',
  confirmLabel: 'Archive',
  onConfirm: () => {},
  onCancel: () => {},
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ConfirmDialog', () => {
  it('stays mounted during the exit animation, then unmounts', () => {
    vi.useFakeTimers()
    const { rerender } = render(<ConfirmDialog open {...baseProps} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    rerender(<ConfirmDialog open={false} {...baseProps} />)
    // Still present so it can animate out.
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders nothing when initially closed', () => {
    render(<ConfirmDialog open={false} {...baseProps} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
