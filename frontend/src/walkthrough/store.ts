import { currentDatabaseName } from '../local/db'
import { beginDraftSession, cleanupAbandonedDrafts } from './drafts'

export type WalkthroughRuntime = {
  active: boolean
  step: number
  replay: boolean
  returnTo: string
}

const IDLE: WalkthroughRuntime = {
  active: false,
  step: 0,
  replay: false,
  returnTo: '/',
}

let runtime: WalkthroughRuntime = IDLE
const listeners = new Set<() => void>()

function update(next: WalkthroughRuntime): void {
  runtime = next
  listeners.forEach((listener) => listener())
}

export function subscribeWalkthrough(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getWalkthroughRuntime(): WalkthroughRuntime {
  return runtime
}

export async function startWalkthrough(options: {
  replay: boolean
  returnTo: string
}): Promise<void> {
  if (runtime.active) {
    return
  }
  // A previous tour may have been abandoned in this tab; clear its drafts
  // before opening a fresh session.
  await cleanupAbandonedDrafts()
  beginDraftSession(currentDatabaseName())
  update({
    active: true,
    step: 0,
    replay: options.replay,
    returnTo: options.returnTo,
  })
}

export function setWalkthroughStep(step: number): void {
  if (!runtime.active) {
    return
  }
  update({ ...runtime, step })
}

export function endWalkthrough(): void {
  if (!runtime.active) {
    return
  }
  update({ ...IDLE })
}
