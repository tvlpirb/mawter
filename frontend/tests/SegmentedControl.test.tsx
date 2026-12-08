import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { SegmentedControl } from '../src/components/SegmentedControl'

const options = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma', disabled: true },
]

describe('SegmentedControl', () => {
  it('renders a sliding indicator and marks the active tab', () => {
    render(
      <SegmentedControl
        ariaLabel="Test"
        value="b"
        onChange={() => {}}
        options={options}
      />,
    )

    expect(screen.getByRole('tab', { name: 'Beta' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(document.querySelector('.segmented__indicator')).not.toBeNull()
  })

  it('calls onChange for enabled options only', () => {
    const onChange = vi.fn()
    render(
      <SegmentedControl
        ariaLabel="Test"
        value="a"
        onChange={onChange}
        options={options}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Beta' }))
    expect(onChange).toHaveBeenCalledWith('b')
    expect(screen.getByRole('tab', { name: 'Gamma' })).toBeDisabled()
  })

  it('uses pressed semantics in group mode', () => {
    render(
      <SegmentedControl
        role="group"
        ariaLabel="Group"
        value="a"
        onChange={() => {}}
        options={options}
      />,
    )

    expect(screen.getByRole('button', { name: 'Alpha' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
