import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { installNativeTransitionGuard } from './native-transitions'
import { applyDensity, loadDensity } from './density'
import {
  deleteLegacyRuntimeCaches,
  migrateLegacyQueryCache,
} from './local/legacy-migration'
import { applyTheme, loadTheme } from './theme'

// Move caches written under the app's former name. The entity stores migrate
// when they are first opened; the query cache is a secondary cache.
void migrateLegacyQueryCache()
deleteLegacyRuntimeCaches()

// Native iOS back swipes already animate. Do not start a second author
// transition for those POP navigations (see spec 0017).
installNativeTransitionGuard()

// Register the generated service worker in production builds only. Dev-server
// HMR and the service worker must not share a cache.
if (import.meta.env.PROD) {
  registerSW({ immediate: true })
}

applyTheme(loadTheme())
applyDensity(loadDensity())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
