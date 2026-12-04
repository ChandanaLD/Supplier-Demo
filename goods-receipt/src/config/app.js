export const APP_NAME = 'Goods Receipt'
export const APP_SHORT_NAME = 'Goods Receipt'
// Portal URL ("Back to Portal"). Deployed: read from the approuter's /appconfig.json
// (CF env var PORTAL_URL), loaded by loadAppConfig() in main.jsx before the first render.
// Local dev: VITE_PORTAL_URL from .env, else localhost. Dev-only, so nothing deployment-
// specific is baked into the production bundle.
const DEV_PORTAL_URL = import.meta.env.DEV ? import.meta.env.VITE_PORTAL_URL : ''
export let PORTAL_URL = DEV_PORTAL_URL || 'http://localhost:5173'

export async function loadAppConfig() {
  if (!import.meta.env.PROD) return
  try {
    const res = await fetch('/appconfig.json', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const cfg = await res.json()
    if (cfg.PORTAL_URL) PORTAL_URL = cfg.PORTAL_URL
  } catch (err) {
    console.error('Could not load /appconfig.json', err)
  }
}
