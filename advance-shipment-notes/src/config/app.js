export const APP_NAME = 'Advance Shipment Notes'
// Portal URL ("Back to Portal"). Deployed: read from the approuter's /appconfig.json
// (CF env var PORTAL_URL), loaded by loadAppConfig() in main.jsx before the first render.
// Local dev: VITE_PORTAL_URL from .env, else localhost. Dev-only, so nothing deployment-
// specific is baked into the production bundle.
const DEV_PORTAL_URL = import.meta.env.DEV ? import.meta.env.VITE_PORTAL_URL : ''
export let PORTAL_URL = DEV_PORTAL_URL || 'http://localhost:5173'
// Goods Movement app URL (tracking number in the Shipment tab opens it). Deployed: CF env var
// GOODS_MOVEMENT_URL via /appconfig.json; local dev: VITE_GOODS_MOVEMENT_URL, else port 5177.
const DEV_GM_URL = import.meta.env.DEV ? import.meta.env.VITE_GOODS_MOVEMENT_URL : ''
let GOODS_MOVEMENT_URL = DEV_GM_URL || ''

export async function loadAppConfig() {
  if (!import.meta.env.PROD) return
  try {
    const res = await fetch('/appconfig.json', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const cfg = await res.json()
    if (cfg.PORTAL_URL) PORTAL_URL = cfg.PORTAL_URL
    if (cfg.GOODS_MOVEMENT_URL) GOODS_MOVEMENT_URL = cfg.GOODS_MOVEMENT_URL
  } catch (err) {
    console.error('Could not load /appconfig.json', err)
  }
}

// Link that opens Goods Movement on one tracking: ?tracking=0000000047&year=2026.
// Deployed it points straight at index.html: a link to the folder (/goodsmovementui/?…)
// is redirected by BTP to /goodsmovementui/index.html and the query is lost on the way.
export function getGoodsMovementUrl(trackingNo, year) {
  const cleanNo = String(trackingNo || '').split('/')[0].trim()
  const cleanYear = String(year || '').trim()
  const params = new URLSearchParams()
  if (cleanNo) params.set('tracking', cleanNo)
  if (cleanNo && cleanYear) params.set('year', cleanYear)
  const query = cleanNo ? `?${params.toString()}` : ''

  if (GOODS_MOVEMENT_URL) {
    const base = GOODS_MOVEMENT_URL.replace(/\/+$/, '')
    return /\.html$/i.test(base) ? `${base}${query}` : `${base}/index.html${query}`
  }

  if (import.meta.env.PROD) {
    const { origin, hostname } = window.location
    if (hostname.includes('-asn-approuter.')) {
      const gmOrigin = origin.replace('-asn-approuter.', '-gm-approuter.')
      return `${gmOrigin}/goodsmovementui/index.html${query}`
    }
    return `/goodsmovementui/index.html${query}`
  }

  const { protocol, hostname } = window.location
  if (/^port\d+-/.test(hostname)) {
    return `${protocol}//${hostname.replace(/^port\d+-/, 'port5177-')}/${query}`
  }

  return `http://localhost:5177/${query}`
}
