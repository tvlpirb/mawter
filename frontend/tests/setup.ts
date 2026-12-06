import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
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
