import { createRoot } from 'react-dom/client'
import './styles/theme.css'
import './styles/tailwind.css'
import 'leaflet/dist/leaflet.css'
import App, { type EagerPages } from './App'

const root = document.getElementById('root')!

/**
 * A prerendered church or parish page already shows its content (see
 * scripts/prerender.tsx). Load that page's module before mounting, so React's
 * first paint is the finished page rather than the "Loading…" fallback
 * replacing visible text for a frame. Any failure falls back to lazy loading.
 */
async function eagerPages(): Promise<EagerPages> {
  try {
    switch (root.dataset.prerender) {
      case 'church': return { church: (await import('./pages/ChurchDetailPage')).default }
      case 'parish': return { parish: (await import('./pages/ParishPage')).default }
    }
  } catch {
    // fall through to lazy loading
  }
  return {}
}

eagerPages().then(eager => {
  createRoot(root).render(<App eager={eager} />)
})

// Offline support (production only). Registers the service worker that caches
// the app shell, data, narratives, images and map tiles for field use.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
