import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { SwipeRow } from '../src/components/SwipeRow'

function content(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>('.swipe-row__content')
  if (!element) {
    throw new Error('Swipe content not rendered')
  }
  return element
}

function swipe(
  element: HTMLElement,
  fromX: number,
  toX: number,
  toY: number,
) {
  fireEvent.pointerDown(element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: fromX,
    clientY: 100,
  })
  fireEvent.pointerMove(element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: toX,
    clientY: toY,
  })
  fireEvent.pointerUp(element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: toX,
    clientY: toY,
  })
}

function renderRow(onSelect = vi.fn()) {
  const onLink = vi.fn()
  const result = render(
    <SwipeRow
      actions={[{ label: 'Delete', tone: 'danger', onSelect }]}
    >
      <a href="#row" onClick={onLink}>
        Row
      </a>
    </SwipeRow>,
  )
  return { ...result, onSelect, onLink }
}

describe('SwipeRow', () => {
  it('reveals actions after a horizontal left swipe', () => {
    const { container } = renderRow()

    swipe(content(container), 220, 80, 100)

    expect(container.querySelector('.swipe-row')).toHaveAttribute(
      'data-open',
      'true',
    )
    expect(screen.getByText('Delete')).toHaveAttribute('tabindex', '-1')
  })

  it('slides the row content over the revealed actions', () => {
    const { container } = renderRow()

    swipe(content(container), 220, 80, 100)

    expect(content(container).style.transform).toBe('translateX(-76px)')
  })

  it('does not open when the gesture is mostly vertical', () => {
    const { container } = renderRow()

    swipe(content(container), 220, 210, 190)

    expect(container.querySelector('.swipe-row')).toHaveAttribute(
      'data-open',
      'false',
    )
  })

  it('runs the action only when its button is pressed', () => {
    const { container, onSelect } = renderRow()

    swipe(content(container), 220, 80, 100)
    expect(onSelect).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('Delete'))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.swipe-row')).toHaveAttribute(
      'data-open',
      'false',
    )
  })

  it('closes instead of following a link when open', () => {
    const { container, onLink } = renderRow()

    swipe(content(container), 220, 80, 100)
    const element = content(container)
    fireEvent.pointerDown(element, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 100,
      clientY: 100,
    })
    fireEvent.pointerUp(element, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 100,
      clientY: 100,
    })
    fireEvent.click(screen.getByText('Row'))

    expect(onLink).not.toHaveBeenCalled()
    expect(container.querySelector('.swipe-row')).toHaveAttribute(
      'data-open',
      'false',
    )
  })

  it('ignores mouse drags', () => {
    const { container } = renderRow()

    fireEvent.pointerDown(content(container), {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 220,
      clientY: 100,
    })
    fireEvent.pointerMove(content(container), {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 80,
      clientY: 100,
    })
    fireEvent.pointerUp(content(container), {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 80,
      clientY: 100,
    })

    expect(container.querySelector('.swipe-row')).toHaveAttribute(
      'data-open',
      'false',
    )
  })
})
