// Single source of truth for the tiles on the landing page.
//
// Where does each tile link to?
//   1. Deployed build (npm run build): the URL comes from the base approuter's
//        /appconfig.json, which is built at runtime from CF environment variables
//        (ASN_URL, SCHEDULE_RELEASE_URL, PURCHASE_ORDER_URL, GOODS_MOVEMENT_URL).
//        main.jsx calls loadAppConfig() before the page renders. Nothing about
//        deployed URLs is baked into the bundle. A variable that is not set →
//        '' (tile shows "Not deployed yet").
//   2. Local dev (npm run dev) with a URL in base-app/.env → that URL.
//   3. Local dev with no URL → worked out from where the portal itself is running:
//        • laptop  → http://localhost:5174 …
//        • SAP BAS → https://port5174-workspaces-ws-xxxx.<region>.applicationstudio.cloud.sap
//          (BAS gives every port its own address, so "localhost" would open on YOUR
//           computer instead of BAS)

// Dev-only overrides from .env. Read only in `npm run dev`, so a stray
// .env.production can never end up in the deployed bundle.
const DEV_URLS = import.meta.env.DEV
  ? {
      asn: import.meta.env.VITE_ASN_URL,
      sr: import.meta.env.VITE_SCHEDULE_RELEASE_URL,
      po: import.meta.env.VITE_PURCHASE_ORDER_URL,
      gm: import.meta.env.VITE_GOODS_MOVEMENT_URL,
      gigo:import.meta.env.VITE_GATE_IN_GATE_OUT_URL,
      gr:import.meta.env.VITE_GOODS_RECEIPT_URL,
    }
  : {}

export function appUrl(envUrl, port, path = '/') {
  if (envUrl) return envUrl
  if (import.meta.env.PROD) return '' // deployed: filled in later by loadAppConfig()

  const { protocol, hostname } = window.location

  // SAP Business Application Studio: port5173-workspaces-… → port5174-workspaces-…
  if (/^port\d+-/.test(hostname)) {
    return `${protocol}//${hostname.replace(/^port\d+-/, `port${port}-`)}${path}`
  }

  // Laptop (localhost or a LAN IP)
  return `${protocol}//${hostname}:${port}${path}`
}

export const APPS = [
  {
    id: 'advance-shipment-notes',
    name: 'Advance Shipment Notes',
    short: 'ASN',
    icon: 'truck',
    description: 'Create, print and track advance shipment notifications sent to Daikin plants.',
    color: '#0a6ed1',
    tint: '#e8f2fc',
    stat: { value: 12, label: 'in transit' },
    url: appUrl(DEV_URLS.asn, 5174),
  },
  {
    id: 'schedule-release',
    name: 'Schedule Release',
    short: 'SR',
    icon: 'calendar',
    description: 'View delivery schedules released against your purchase orders and plan dispatch.',
    color: '#12a36d',
    tint: '#e7f6f0',
    stat: { value: 8, label: 'due this week' },
    url: appUrl(DEV_URLS.sr, 5175),
  },
  {
    id: 'purchase-order',
    name: 'Purchase Order',
    short: 'PO',
    icon: 'document',
    description: 'Browse, acknowledge and track purchase orders issued by Daikin.',
    color: '#e08a1e',
    tint: '#fdf3e6',
    stat: { value: 5, label: 'awaiting ack' },
    url: appUrl(DEV_URLS.po, 5176),
  },
  {
    id: 'goods-movement',
    name: 'Goods Movement',
    short: 'GM',
    icon: 'package',
    description: 'Track and create inward and outward goods movements, gate passes, and delivery notes.',
    color: '#6366f1',
    tint: '#eef2ff',
    stat: { value: 6, label: 'in transit' },
    url: appUrl(DEV_URLS.gm, 5177),
  },
    {
    id: 'gate-in-gate-out',
    name: 'Gate In / Gate Out',
    short: 'GIGO',
    icon: 'gate',
    description: 'Record vehicle gate reporting, gate entry (103), and gate out movements at plant gates.',
    color: '#0891b2',
    tint: '#ecfeff',
    stat: { value: 4, label: 'at gate' },
    url: appUrl(DEV_URLS.gigo, 5178),
  },
  {
    id: 'goods-receipt',
    name: 'Goods Receipt',
    short: 'GR',
    icon: 'receipt',
    description: 'Post goods receipts against gate-entered ASNs, verify quantities, and record short supplies.',
    color: '#059669',
    tint: '#ecfdf5',
    stat: { value: 3, label: 'pending GR' },
    url: appUrl(DEV_URLS.gr, 5179),
  },

]

// Deployed build only: fill the tile URLs from the approuter's CF env vars.
const CONFIG_KEYS = {
  'advance-shipment-notes': 'ASN_URL',
  'schedule-release': 'SCHEDULE_RELEASE_URL',
  'purchase-order': 'PURCHASE_ORDER_URL',
  'goods-movement': 'GOODS_MOVEMENT_URL',
  'gate-in-gate-out': 'GATE_IN_GATE_OUT_URL',
  'goods-receipt' : 'GOODS_RECEIPT_URL',
}

export async function loadAppConfig() {
  if (!import.meta.env.PROD) return
  try {
    const res = await fetch('/appconfig.json', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const cfg = await res.json()
    for (const app of APPS) app.url = cfg[CONFIG_KEYS[app.id]] || ''
  } catch (err) {
    console.error('Could not load /appconfig.json — tiles will show "Not deployed yet"', err)
  }
}
