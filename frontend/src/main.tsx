import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { UpdatePrompt } from './components/UpdatePrompt'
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
  // Browsers only re-check sw.js on their own schedule, which can be many
  // hours. Ask for an update when the app is resumed or focused, throttled so
  // a long-lived tab does not poll constantly. With skipWaiting enabled in
  // vite.config.ts, a discovered update activates and the auto-update client
  // reloads this page; installed PWAs pick it up on their next resume.
  const UPDATE_CHECK_INTERVAL_MS = 5 * 60_000
  let lastUpdateCheck = 0
  const checkForUpdate = (registration: ServiceWorkerRegistration): void => {
    const now = Date.now()
    if (now - lastUpdateCheck < UPDATE_CHECK_INTERVAL_MS) {
      return
    }
    lastUpdateCheck = now
    void registration.update().catch(() => {
      // An offline or failed check leaves the current worker in place.
    })
  }

  registerSW({
    immediate: true,
    onRegisteredSW(swUrl, registration) {
      if (!registration) {
        return
      }
      // Re-register with updateViaCache so future sw.js checks bypass the
      // browser HTTP cache. A CDN must still bypass its edge cache for
      // /sw.js; see deploy/Caddyfile and the deployment notes.
      void navigator.serviceWorker
        .register(swUrl, { updateViaCache: 'none' })
        .catch(() => {
          // The plugin's registration remains usable without this.
        })
      const checkWhenVisible = (): void => {
        if (document.visibilityState === 'visible') {
          checkForUpdate(registration)
        }
      }
      document.addEventListener('visibilitychange', checkWhenVisible)
      window.addEventListener('focus', checkWhenVisible)
      window.addEventListener('online', checkWhenVisible)
      window.setInterval(checkWhenVisible, UPDATE_CHECK_INTERVAL_MS)
    },
  })
}

applyTheme(loadTheme())
applyDensity(loadDensity())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UpdatePrompt />
    <App />
  </StrictMode>,
)
