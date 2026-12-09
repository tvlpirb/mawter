import { afterEach, describe, expect, it, vi } from 'vitest'

import { installNativeTransitionGuard } from '../src/native-transitions'

const doc = document
const originalStart = doc.startViewTransition

function fakeTransition(): ViewTransition {
  return {
    finished: Promise.resolve(),
    ready: Promise.resolve(),
    updateCallbackDone: Promise.resolve(),
    skipTransition: vi.fn(),
    types: new Set<string>(),
  } as unknown as ViewTransition
}

function popStateWithUA(animated: boolean): PopStateEvent {
  const event = new PopStateEvent('popstate')
  Object.defineProperty(event, 'hasUAVisualTransition', {
    value: animated,
  })
  return event
}

afterEach(() => {
  doc.startViewTransition = originalStart
  vi.restoreAllMocks()
})

describe('installNativeTransitionGuard', () => {
  it('runs the update without a second transition after a native swipe', async () => {
    const start = vi.fn(() => fakeTransition())
    doc.startViewTransition = start as unknown as Document['startViewTransition']
    const cleanup = installNativeTransitionGuard()

    window.dispatchEvent(popStateWithUA(true))
    const update = vi.fn()
    const transition = doc.startViewTransition(update)

    await transition.finished
    expect(update).toHaveBeenCalledTimes(1)
    expect(start).not.toHaveBeenCalled()
    cleanup()
  })

  it('uses the normal view transition when the UA did not animate', () => {
    const start = vi.fn(() => fakeTransition())
    doc.startViewTransition = start as unknown as Document['startViewTransition']
    const cleanup = installNativeTransitionGuard()

    window.dispatchEvent(popStateWithUA(false))
    doc.startViewTransition(() => undefined)

    expect(start).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('does not skip the next transition after the flag has been consumed', async () => {
    const start = vi.fn(() => fakeTransition())
    doc.startViewTransition = start as unknown as Document['startViewTransition']
    const cleanup = installNativeTransitionGuard()

    window.dispatchEvent(popStateWithUA(true))
    const skipped = doc.startViewTransition(() => undefined)
    await skipped.finished
    doc.startViewTransition(() => undefined)

    expect(start).toHaveBeenCalledTimes(1)
    cleanup()
  })
})
