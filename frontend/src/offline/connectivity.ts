import { useEffect, useState } from 'react'

type Listener = () => void

const listeners = new Set<Listener>()

function readOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

let online = readOnline()

function setOnline(value: boolean): void {
  if (online === value) {
    return
  }
  online = value
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => setOnline(true))
  window.addEventListener('offline', () => setOnline(false))
}

/** Whether the device currently reports a network connection. */
export function isOnline(): boolean {
  return online
}

export function subscribeConnectivity(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOnline(): boolean {
  const [value, setValue] = useState(online)
  useEffect(() => subscribeConnectivity(() => setValue(online)), [])
  return value
}
