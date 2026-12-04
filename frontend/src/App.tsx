import { useEffect, useState } from 'react'

import { checkHealth, type HealthStatus } from './health'
import './App.css'

type ConnectivityState = 'checking' | HealthStatus

const LABELS: Record<ConnectivityState, string> = {
  checking: 'Checking backend…',
  connected: 'Connected',
  disconnected: 'Disconnected',
}

function App() {
  const [state, setState] = useState<ConnectivityState>('checking')

  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const result = await checkHealth()
        if (active) {
          setState(result)
        }
      } catch {
        if (active) {
          setState('disconnected')
        }
      }
    }

    void run()

    return () => {
      active = false
    }
  }, [])

  return (
    <main className="app-shell">
      <h1>drive-IQ</h1>
      <p className="subtitle">Car logger</p>
      <p
        className={`connectivity connectivity--${state}`}
        data-testid="connectivity"
        role="status"
        aria-live="polite"
      >
        <span className="dot" aria-hidden="true" />
        {LABELS[state]}
      </p>
    </main>
  )
}

export default App
