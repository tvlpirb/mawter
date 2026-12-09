type PopStateWithTransition = PopStateEvent & {
  hasUAVisualTransition?: boolean
}

/**
 * Native iOS 18.4+ back swipes (and iOS 26 content swipes) animate the page
 * themselves. React Router also starts an author View Transition after a POP
 * when either route was seen under a transition, which would animate twice.
 *
 * Popstate exposes `hasUAVisualTransition` when the user agent already
 * animated the navigation. Set a one-shot flag from a capture listener, then
 * run the router's update callback without starting our own transition. The
 * flag expires shortly after in case no transition is requested.
 */
const SKIP_FLAG_MS = 1000

export function installNativeTransitionGuard(
  win: Window = window,
): () => void {
  const doc = win.document
  if (typeof doc.startViewTransition !== 'function') {
    return () => undefined
  }

  const original = doc.startViewTransition.bind(doc)
  let skipNext = false
  let expiry: ReturnType<typeof setTimeout> | undefined

  const onPopState = (event: PopStateEvent) => {
    if (!(event as PopStateWithTransition).hasUAVisualTransition) {
      return
    }
    skipNext = true
    if (expiry !== undefined) {
      clearTimeout(expiry)
    }
    expiry = setTimeout(() => {
      skipNext = false
      expiry = undefined
    }, SKIP_FLAG_MS)
  }

  doc.startViewTransition = ((callback: () => void | Promise<void>) => {
    if (skipNext) {
      skipNext = false
      if (expiry !== undefined) {
        clearTimeout(expiry)
        expiry = undefined
      }
      const finished = Promise.resolve()
        .then(callback)
        .then(() => undefined)
      return {
        finished,
        ready: Promise.resolve(),
        updateCallbackDone: finished,
        skipTransition() {
          // The UA owns the animation; there is nothing to skip.
        },
        types: new Set<string>(),
      } as unknown as ViewTransition
    }
    return original(callback)
  }) as Document['startViewTransition']

  win.addEventListener('popstate', onPopState, { capture: true })

  return () => {
    win.removeEventListener('popstate', onPopState, { capture: true })
    doc.startViewTransition = original
    if (expiry !== undefined) {
      clearTimeout(expiry)
    }
  }
}
