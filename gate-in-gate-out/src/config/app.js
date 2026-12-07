export const APP_NAME = 'Gate In / Gate Out'
export const APP_SHORT_NAME = 'Gate In/Out'
// Portal URL ("Back to Portal") and ASN app URL. Deployed: read from the approuter's
// /appconfig.json (CF env vars PORTAL_URL, ASN_URL), loaded by loadAppConfig() in main.jsx
// before the first render. Local dev: VITE_PORTAL_URL / VITE_ASN_URL from .env, else
// localhost. Dev-only, so nothing deployment-specific is baked into the production bundle.
const DEV_PORTAL_URL = import.meta.env.DEV ? import.meta.env.VITE_PORTAL_URL : ''
const DEV_ASN_URL = import.meta.env.DEV ? import.meta.env.VITE_ASN_URL : ''
export let PORTAL_URL = DEV_PORTAL_URL || 'http://localhost:5173'
let ASN_URL = DEV_ASN_URL || ''

export async function loadAppConfig() {
  if (!import.meta.env.PROD) return
  try {
    const res = await fetch('/appconfig.json', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const cfg = await res.json()
    if (cfg.PORTAL_URL) PORTAL_URL = cfg.PORTAL_URL
    if (cfg.ASN_URL) ASN_URL = cfg.ASN_URL
  } catch (err) {
    console.error('Could not load /appconfig.json', err)
  }
}

export function getAsnAppUrl(asnId) {
  const cleanAsn = String(asnId || '').split('/')[0].trim()
  const query = cleanAsn ? `?asn=${encodeURIComponent(cleanAsn)}` : ''

  // Deployed: link straight to index.html. A link to the folder (/asnui/?asn=…) is
  // redirected by BTP to /asnui/index.html and the ?asn= is lost on the way.
  if (ASN_URL) {
    const base = ASN_URL.replace(/\/+$/, '')
    return /\.html$/i.test(base) ? `${base}${query}` : `${base}/index.html${query}`
  }

  if (import.meta.env.PROD) {
    const { origin, hostname } = window.location
    if (hostname.includes('-gig-approuter.')) {
      const asnOrigin = origin.replace('-gig-approuter.', '-asn-approuter.')
      return `${asnOrigin}/asnui/index.html${query}`
    }
    return `/asnui/index.html${query}`
  }

  const { protocol, hostname } = window.location
  if (/^port\d+-/.test(hostname)) {
    return `${protocol}//${hostname.replace(/^port\d+-/, 'port5174-')}/${query}`
  }

  return `http://localhost:5174/${query}`
}
