import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

import { deleteAllLocalDatabases } from '../src/local/db'

afterEach(async () => {
  cleanup()
  await deleteAllLocalDatabases()
})

// jsdom's scrollTo only logs "Not implemented"; replace it with a real stub.
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo

const docWithViewTransition = document as unknown as {
  startViewTransition?: unknown
}

if (typeof docWithViewTransition.startViewTransition !== 'function') {
  const startViewTransition = (
    update: () => void | Promise<void>,
  ): { finished: Promise<void>; skipTransition: () => void } => {
    const done = Promise.resolve(update()).then(() => undefined)
    return { finished: done, skipTransition: () => {} }
  }
  docWithViewTransition.startViewTransition = startViewTransition
}

// Recharts' ResponsiveContainer measures its size via ResizeObserver. Provide
// a stub that reports a fixed size so charts render in jsdom.
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserver {
    private readonly callback: ResizeObserverCallback
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
    }
    observe(target: Element): void {
      this.callback(
        [
          {
            target,
            contentRect: { width: 300, height: 200 },
          },
        ] as ResizeObserverEntry[],
        this as unknown as ResizeObserver,
      )
    }
    unobserve(): void {}
    disconnect(): void {}
  }
  ;(globalThis as { ResizeObserver: unknown }).ResizeObserver = ResizeObserver
}
