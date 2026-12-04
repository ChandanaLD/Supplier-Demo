export const APP_NAME = 'Gate In / Gate Out'
export const APP_SHORT_NAME = 'Gate In/Out'
export const PORTAL_URL = import.meta.env.VITE_PORTAL_URL || 'http://localhost:5173'

// Mock switch. Runs on src/data/mockData.js by default until VITE_USE_MOCK=false is set.
export const USE_MOCK = String(import.meta.env.VITE_USE_MOCK ?? 'true').toLowerCase() !== 'false'

export function getAsnAppUrl(asnId) {
  const cleanAsn = String(asnId || '').split('/')[0].trim()
  const query = cleanAsn ? `?asn=${encodeURIComponent(cleanAsn)}` : ''

  if (import.meta.env.VITE_ASN_URL) {
    const base = import.meta.env.VITE_ASN_URL.replace(/\/+$/, '')
    return `${base}/${query}`
  }

  if (import.meta.env.PROD) {
    const { origin, hostname } = window.location
    if (hostname.includes('-gig-approuter.')) {
      const asnOrigin = origin.replace('-gig-approuter.', '-asn-approuter.')
      return `${asnOrigin}/asnui/${query}`
    }
    return `/asnui/${query}`
  }

  const { protocol, hostname } = window.location
  if (/^port\d+-/.test(hostname)) {
    return `${protocol}//${hostname.replace(/^port\d+-/, 'port5174-')}/${query}`
  }

  return `http://localhost:5174/${query}`
}
