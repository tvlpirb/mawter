import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import {
  applyDensity,
  applyLanguage,
  applyShape,
  applyTheme,
  loadDensity,
  loadLanguage,
  loadShape,
  loadTheme,
} from './theme'

// Register the generated service worker in production builds only. Dev-server
// HMR and the service worker must not share a cache.
if (import.meta.env.PROD) {
  registerSW({ immediate: true })
}

applyTheme(loadTheme())
applyDensity(loadDensity())
applyShape(loadShape())
applyLanguage(loadLanguage())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
