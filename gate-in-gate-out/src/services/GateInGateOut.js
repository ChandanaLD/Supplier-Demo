import { USE_MOCK } from '../config/app.js'
import {
  TRACKING_HEAD as MOCK_TRACKING_HEAD,
  TRACKING_ASN as MOCK_TRACKING_ASN,
  ASN_HEAD as MOCK_ASN_HEAD,
  ASN_ITEM as MOCK_ASN_ITEM,
  NUMBER_RANGES as MOCK_NUMBER_RANGES,
} from '../data/mockData.js'

// ═══════════════════════════════════════════════════════════════
// SERVICE MAP
// ───────────────────────────────────────────────────────────────
// Gate In / Gate Out works on the TRACKING NUMBER (Goods Receipt works on the ASN number).
//
//   Load tracking   GET  ZSB_TRACKING / ZP_TRACKING_HEAD?$filter=TrackingId eq 'N'
//                   GET  ZSB_TRACKING / ZP_TRACKING_ASN?$filter=TrackingId eq 'N'
//                   GET  ZSB_PURCAHSE / ZP_PUR_ASN_HEAD?$filter=Asnnumber eq 'A' or …
//                   GET  ZSB_PURCAHSE / ZP_PUR_ASN_ITEM?$filter=Asnnumber eq 'A' or …
//   Gate Reporting  MERGE ZP_TRACKING_HEAD('N')  { Status: 'Gate Reported', GateReportedOn/At }
//                   → status change only, no SAP document
//   Gate In         POST ZHTTP_GATE_ENTRY  { Type: 'GI', head, asn[] }
//                   → returns gate entry number + material document (movement type 103)
//                   MERGE ZP_TRACKING_HEAD('N')  { Status: 'Gate Entry', GateEntryNo, MatDoc103, … }
//                   MERGE ZP_PUR_ASN_HEAD(…)     { Trackingflag: 'X', Ibdnumber, Gateentryno, Matdoc103 }
//   (Goods Receipt, movement type 105, is done in the separate Goods Receipt app.)
//   Gate Out        MERGE ZP_TRACKING_HEAD('N')  { Status: 'Completed', GateOutFlag: 'X', GateOutOn/At }
//                   → status change only (allowed after full or partial GRN)
//
// The Gate Entry services are NOT available yet. Until then the app runs on
// src/data/mockData.js (USE_MOCK / VITE_USE_MOCK). The entity, handler and field
// names of the gate fields below are placeholders: once the services arrive,
// adjust the constants + the raw field names in mapTrackingHead / mapAsnHead /
// mapAsnItem and the payloads in liveApi. The page does not need to change.
// ═══════════════════════════════════════════════════════════════

const TRACKING_SRV = '/sap/opu/odata/sap/ZSB_TRACKING'
const ASN_SRV = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const HTTP_GATE_ENTRY_SRV = '/sap/bc/http/sap/ZHTTP_GATE_ENTRY?sap-client=080'

export const authConfig = { loginId: '', loginType: '' }

// Status texts written to ZP_TRACKING_HEAD-Status
export const STATUS = {
  YET_TO_SHIP: 'Yet to Ship',
  IN_TRANSIT: 'In Transit',
  GATE_REPORTED: 'Gate Reported',
  GATE_ENTRY: 'Gate Entry',
  PARTIALLY_RECEIVED: 'Partially Received',
  GOODS_RECEIVED: 'Goods Received',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

export const MOVEMENT_TYPE_GATE_IN = '103'

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════
const str = (v) => String(v ?? '').trim()
const num = (v) => parseFloat(String(v ?? '0').replace(/,/g, '').trim()) || 0
const isFlag = (v) => ['X', 'Y', 'YES', 'TRUE', '1'].includes(str(v).toUpperCase())
const pad = (n, l = 2) => String(n).padStart(l, '0')
const hasDate = (d) => !!str(d) && str(d) !== '00000000'

const getHeaders = () => ({
  Accept: 'application/json',
  Loginid: authConfig.loginId,
  Logintype: authConfig.loginType,
})

export const nowSap = () => {
  const d = new Date()
  return {
    date: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`,
    time: `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`,
  }
}

const toYmd = (sapDate) => {
  const s = str(sapDate)
  if (!s || s === '00000000') return ''
  const m = s.match(/\/Date\((\d+)\)\//)
  if (m) {
    const d = new Date(parseInt(m[1], 10))
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  }
  return s.replace(/-/g, '').slice(0, 8)
}

export const fromSapDateDisplay = (sapDate) => {
  const clean = toYmd(sapDate)
  if (clean.length !== 8) return str(sapDate)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const y = clean.slice(0, 4)
  const m = parseInt(clean.slice(4, 6), 10) - 1
  const d = parseInt(clean.slice(6, 8), 10)
  return `${months[m]} ${pad(d)}, ${y}`
}

const formatTimestamp = (sapDate, sapTime) => {
  if (!hasDate(sapDate)) return null
  const date = fromSapDateDisplay(sapDate)
  const t = str(sapTime).replace(/:/g, '')
  if (!t || t === '000000' || t.length < 4) return date
  return `${date} · ${t.slice(0, 2)}:${t.slice(2, 4)}`
}

// Accepts "1000001293/2026", "1000001293 / 2026" or just "1000001293" (current year)
export const parseTrackingInput = (input) => {
  const raw = str(input)
  if (!raw) return { error: 'Please enter a tracking number.' }
  const [noPart, yearPart] = raw.split('/').map((p) => str(p))
  const trackingNo = noPart.replace(/\s+/g, '')
  const year = yearPart || String(new Date().getFullYear())
  if (!/^\d{1,10}$/.test(trackingNo)) {
    return { error: 'Tracking number must be numeric (max 10 digits). Format: Number/Year, e.g. 1000001293/2026' }
  }
  if (!/^\d{4}$/.test(year)) {
    return { error: 'Year must have 4 digits. Format: Number/Year, e.g. 1000001293/2026' }
  }
  return { trackingNo: trackingNo.padStart(10, '0'), year }
}

const sameNo = (a, b) => str(a).replace(/^0+/, '') === str(b).replace(/^0+/, '')

// ═══════════════════════════════════════════════════════════════
// STATUS → BADGE STYLE (same palette as Goods Movement)
// ═══════════════════════════════════════════════════════════════
export const getStatusBadgeStyle = (status) => {
  const s = String(status || '').toLowerCase().trim()

  if (s.includes('cancel')) {
    return { classes: 'bg-[#fef2f2] text-[#cc1c14] border border-[#fecaca]', text: 'text-[#cc1c14]', color: 'red' }
  }
  if (s.includes('yet to ship') || s.includes('created') || s.includes('draft')) {
    return { classes: 'bg-[#fffbeb] text-[#b45309] border border-[#fde68a]', text: 'text-[#b45309]', color: 'amber' }
  }
  if (s.includes('transit') || s.includes('shipped')) {
    return { classes: 'bg-[#eff6ff] text-[#0a6ed1] border border-[#bfdbfe]', text: 'text-[#0a6ed1]', color: 'blue' }
  }
  if (s.includes('reported')) {
    return { classes: 'bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa]', text: 'text-[#c2410c]', color: 'orange' }
  }
  if (s.includes('received') || s.includes('completed') || s.includes('gate out')) {
    return { classes: 'bg-[#ecfdf5] text-[#107e3e] border border-[#a7f3d0]', text: 'text-[#107e3e]', color: 'green' }
  }
  if (s.includes('gate') || s.includes('entry')) {
    return { classes: 'bg-[#faf5ff] text-[#7e22ce] border border-[#e9d5ff]', text: 'text-[#7e22ce]', color: 'purple' }
  }
  return { classes: 'bg-[#f1f5f9] text-[#475569] border border-[#cbd5e1]', text: 'text-[#475569]', color: 'gray' }
}

// ═══════════════════════════════════════════════════════════════
// WORKFLOW RULES (single source of truth for the action buttons)
// ═══════════════════════════════════════════════════════════════
const statusIs = (t, ...list) => list.map((x) => x.toLowerCase()).includes(String(t?.status || '').toLowerCase())

export const canGateReport = (t) => !!t && statusIs(t, STATUS.IN_TRANSIT)
export const canGateIn = (t) => !!t && statusIs(t, STATUS.GATE_REPORTED)
export const isAwaitingGr = (t) => !!t && statusIs(t, STATUS.GATE_ENTRY)
export const canGateOut = (t) => !!t && statusIs(t, STATUS.GOODS_RECEIVED, STATUS.PARTIALLY_RECEIVED)
export const isGateCompleted = (t) => !!t && (statusIs(t, STATUS.COMPLETED) || t.gateOutFlag)

// ═══════════════════════════════════════════════════════════════
// MAPPERS (raw SAP → UI). Used for mock and live data alike.
// ═══════════════════════════════════════════════════════════════
const buildTimeline = (h) => {
  const status = str(h.Status).toLowerCase()
  const after = (...keys) => keys.some((k) => status.includes(k))

  const shipped = hasDate(h.ShippedOn) || after('transit', 'reported', 'gate', 'received', 'completed')
  const reported = hasDate(h.GateReportedOn) || after('reported', 'gate entry', 'received', 'completed')
  const gateIn = hasDate(h.GateInOn) || !!str(h.GateEntryNo) || after('gate entry', 'received', 'completed')
  const received = hasDate(h.GrOn) || after('received', 'completed')
  const gateOut = hasDate(h.GateOutOn) || isFlag(h.GateOutFlag) || after('completed')

  return [
    { key: 'created', label: 'Created', completed: true, timestamp: formatTimestamp(h.CreatedAt, h.CreatedTime) },
    { key: 'shipped', label: 'Shipped', completed: shipped, timestamp: formatTimestamp(h.ShippedOn, h.ShippedAt) },
    { key: 'gate_reporting', label: 'Gate Reporting', completed: reported, timestamp: formatTimestamp(h.GateReportedOn, h.GateReportedAt) },
    { key: 'gate_entry_in', label: 'Gate Entry (IN)', completed: gateIn, timestamp: formatTimestamp(h.GateInOn, h.GateInAt) },
    {
      key: 'goods_received',
      label: status.includes('partially') ? 'Goods Received (Partial)' : 'Goods Received',
      completed: received,
      timestamp: formatTimestamp(h.GrOn, h.GrAt),
    },
    { key: 'gate_entry_out', label: 'Gate Entry (Out)', completed: gateOut, timestamp: formatTimestamp(h.GateOutOn, h.GateOutAt) },
  ]
}

const mapAsnItem = (raw) => ({
  asnNum: str(raw.Asnnumber),
  item: str(raw.Asnitem),
  material: str(raw.Material),
  materialDesc: str(raw.Materialname),
  quantity: num(raw.Asnavlqty),
  unit: str(raw.Unit) || 'NOS',
  netPrice: num(raw.Netprice),
  currency: str(raw.Currency) || 'INR',
  hsnCode: str(raw.Hsncode || raw.CommodityCode),
  value: num(raw.Asnavlqty) * num(raw.Netprice),
})

const mapAsnHead = (raw, items, trackingHead) => ({
  asnId: `${str(raw.Asnnumber)}/${str(raw.Asnyear) || str(trackingHead.Year)}`,
  asnNum: str(raw.Asnnumber),
  asnYear: str(raw.Asnyear) || str(trackingHead.Year),
  purchaseOrder: str(raw.Purchaseorder),
  totalLineItems: items.length,
  ibdNumber: str(raw.Ibdnumber) || str(trackingHead.IBDnumber),
  gateEntryNo: str(raw.Gateentryno),
  doc103Number: str(raw.Matdoc103),
  doc103Year: str(raw.Matdocyear),
  trackingFlag: isFlag(raw.Trackingflag),
  plant: str(raw.Plant) || str(trackingHead.Plant),
  invoiceNumber: str(raw.Invoice),
  invoiceAmount: num(raw.Invoiceamount),
  invoiceDate: fromSapDateDisplay(raw.Invoicedate),
  shift: str(raw.Shift),
  items,
})

// ASN details summary: material, total quantity, net price per unit, HSN code
const buildSummary = (asns) => {
  const map = new Map()
  for (const asn of asns) {
    for (const it of asn.items) {
      const key = `${it.material}|${it.netPrice}|${it.unit}|${it.hsnCode}`
      const row = map.get(key) || { ...it, quantity: 0, value: 0, asnNums: [] }
      row.quantity += it.quantity
      row.value += it.value
      if (!row.asnNums.includes(asn.asnNum)) row.asnNums.push(asn.asnNum)
      map.set(key, row)
    }
  }
  return [...map.values()]
}

const mapTrackingHead = (h, asns) => {
  const trackingNo = str(h.TrackingId)
  const year = str(h.Year) || String(new Date().getFullYear())
  const status = str(h.Status) || STATUS.IN_TRANSIT
  return {
    id: `${trackingNo}/${year}`,
    trackingNo,
    year,
    status,
    statusColor: getStatusBadgeStyle(status).color,
    companyCode: str(h.CompanyCode),
    supplier: str(h.Supplier),
    supplierName: str(h.SupplierName),
    supplierLocation: str(h.SupplierLocation),
    vendor: [str(h.Supplier), str(h.SupplierName)].filter(Boolean).join(', '),
    plant: str(h.Plant),
    transporter: str(h.TransporterName),
    driverName: str(h.DriverName),
    contact: str(h.ContactNumber),
    transportMode: str(h.TransportMode) || 'By Road',
    vehicleRegNo: str(h.VehicleRegNo),
    date: fromSapDateDisplay(h.CreatedAt),
    ewayBillNo: str(h.EwayBillNo),
    ewayBillDate: fromSapDateDisplay(h.EwayBillDate),
    pollutionCertApplicable: isFlag(h.PollutionCertFlag) ? 'Yes' : 'No',
    safetyEquipments: isFlag(h.SafetyEquipmentFlag) ? 'Yes' : 'No',
    safetyGuardForMaterial: isFlag(h.SafetyGuardFlag) ? 'Yes' : 'No',
    consignmentWarehouse: str(h.ConsignmentWarehouse),
    totalAsnAmount: num(h.TotalAsnAmount) || asns.reduce((s, a) => s + a.invoiceAmount, 0),
    ibdNumber: str(h.IBDnumber),
    gateEntryNo: str(h.GateEntryNo),
    doc103Number: str(h.MatDoc103),
    doc103Year: str(h.MatDocYear),
    gateOutFlag: isFlag(h.GateOutFlag),
    timeline: buildTimeline(h),
    asns,
    summaryItems: buildSummary(asns),
  }
}

// Business checks before a tracking can be worked on at the gate
const assertUsableAtGate = (t) => {
  const s = t.status.toLowerCase()
  if (s.includes('cancel')) {
    throw new Error(`Tracking number ${t.id} is cancelled. Gate entry is not possible.`)
  }
  if (s.includes('yet to ship') || !t.timeline.find((x) => x.key === 'shipped')?.completed) {
    throw new Error(`Shipment for tracking number ${t.id} has not been started yet. Gate entry is possible only after the supplier starts the shipment.`)
  }
  if (!t.asns.length) {
    throw new Error(`No ASN is linked to tracking number ${t.id}.`)
  }
}

// ═══════════════════════════════════════════════════════════════
// MOCK BACKEND (in-memory, kept in sessionStorage so a page refresh
// does not lose the demo state)
// ═══════════════════════════════════════════════════════════════
const MOCK_STORE_KEY = 'gig.mockStore.v1'
const mockDelay = (ms = 600) => new Promise((r) => setTimeout(r, ms))

const freshMockStore = () => JSON.parse(JSON.stringify({
  head: MOCK_TRACKING_HEAD,
  trackingAsn: MOCK_TRACKING_ASN,
  asnHead: MOCK_ASN_HEAD,
  asnItem: MOCK_ASN_ITEM,
  numbers: MOCK_NUMBER_RANGES,
}))

let mockStore = null
const getMockStore = () => {
  if (mockStore) return mockStore
  try {
    const saved = sessionStorage.getItem(MOCK_STORE_KEY)
    if (saved) mockStore = JSON.parse(saved)
  } catch {
    /* storage unavailable */
  }
  if (!mockStore) mockStore = freshMockStore()
  return mockStore
}
const saveMockStore = () => {
  try {
    sessionStorage.setItem(MOCK_STORE_KEY, JSON.stringify(mockStore))
  } catch {
    /* ignore */
  }
}

export const resetMockData = () => {
  mockStore = freshMockStore()
  saveMockStore()
}

// Quick picks for the lookup dialog in mock mode (current demo status of each tracking)
export const getSampleTrackings = () =>
  USE_MOCK
    ? getMockStore().head
      .filter((h) => ![STATUS.YET_TO_SHIP, STATUS.CANCELLED].includes(h.Status))
      .map((h) => ({ id: `${h.TrackingId}/${h.Year}`, status: h.Status }))
    : []

const mockFindHead = (trackingNo, year) =>
  getMockStore().head.find((h) => sameNo(h.TrackingId, trackingNo) && str(h.Year) === str(year))

const mockLoad = (trackingNo, year) => {
  const store = getMockStore()
  const h = mockFindHead(trackingNo, year)
  if (!h) return null
  const asnNos = store.trackingAsn.filter((a) => sameNo(a.TrackingId, h.TrackingId)).map((a) => a.AsnNo)
  const asns = asnNos
    .map((no) => store.asnHead.find((a) => sameNo(a.Asnnumber, no)))
    .filter(Boolean)
    .map((a) => mapAsnHead(a, store.asnItem.filter((i) => sameNo(i.Asnnumber, a.Asnnumber)).map(mapAsnItem), h))
  return mapTrackingHead(h, asns)
}

const mockApi = {
  async getTracking(trackingNo, year) {
    await mockDelay(500)
    return mockLoad(trackingNo, year)
  },

  async getAsnItems(asnNum) {
    await mockDelay(250)
    return getMockStore().asnItem.filter((i) => sameNo(i.Asnnumber, asnNum)).map(mapAsnItem)
  },

  async gateReporting(t) {
    await mockDelay(700)
    const h = mockFindHead(t.trackingNo, t.year)
    if (!h) throw new Error('Tracking not found.')
    if (h.Status !== STATUS.IN_TRANSIT) throw new Error(`Gate reporting is not possible in status "${h.Status}".`)
    const now = nowSap()
    Object.assign(h, { Status: STATUS.GATE_REPORTED, GateReportedOn: now.date, GateReportedAt: now.time })
    saveMockStore()
    return { message: 'Gate reporting processed successfully' }
  },

  async gateIn(t) {
    await mockDelay(1100)
    const store = getMockStore()
    const h = mockFindHead(t.trackingNo, t.year)
    if (!h) throw new Error('Tracking not found.')
    if (h.Status !== STATUS.GATE_REPORTED) throw new Error(`Gate In is not possible in status "${h.Status}". Do gate reporting first.`)

    const gateEntryNo = String(store.numbers.gateEntryNo++)
    const matDoc103 = String(store.numbers.matDoc103++)
    const now = nowSap()
    const matDocYear = now.date.slice(0, 4)

    Object.assign(h, {
      Status: STATUS.GATE_ENTRY,
      GateInOn: now.date,
      GateInAt: now.time,
      GateEntryNo: gateEntryNo,
      MatDoc103: matDoc103,
      MatDocYear: matDocYear,
    })
    // Update the ASN header table: tracking flag, IBD, gate entry number, 103 document
    for (const asn of t.asns) {
      const a = store.asnHead.find((x) => sameNo(x.Asnnumber, asn.asnNum))
      if (a) {
        Object.assign(a, {
          Trackingflag: 'X',
          Trackingid: h.TrackingId,
          Ibdnumber: a.Ibdnumber || h.IBDnumber,
          Gateentryno: gateEntryNo,
          Matdoc103: matDoc103,
          Matdocyear: matDocYear,
        })
      }
    }
    saveMockStore()
    return {
      gateEntryNo,
      matDoc103,
      matDocYear,
      message: `Gate In processed and gate entry number ${gateEntryNo} generated successfully for Reference document Number: ${matDoc103}.`,
    }
  },

  async gateOut(t) {
    await mockDelay(700)
    const h = mockFindHead(t.trackingNo, t.year)
    if (!h) throw new Error('Tracking not found.')
    if (![STATUS.GOODS_RECEIVED, STATUS.PARTIALLY_RECEIVED].includes(h.Status)) {
      throw new Error(`Gate Out is possible only after goods receipt. Current status: "${h.Status}".`)
    }
    const now = nowSap()
    Object.assign(h, { Status: STATUS.COMPLETED, GateOutFlag: 'X', GateOutOn: now.date, GateOutAt: now.time })
    saveMockStore()
    return { message: 'Gate Out was processed successfully.' }
  },

  // DEMO ONLY: stands in for the separate Goods Receipt app (movement type 105)
  // so the full gate flow can be shown on mock data.
  async simulateGoodsReceipt(t, partial = false) {
    await mockDelay(500)
    const h = mockFindHead(t.trackingNo, t.year)
    if (!h || h.Status !== STATUS.GATE_ENTRY) throw new Error('Goods receipt can be simulated only after Gate In.')
    const now = nowSap()
    Object.assign(h, { Status: partial ? STATUS.PARTIALLY_RECEIVED : STATUS.GOODS_RECEIVED, GrOn: now.date, GrAt: now.time })
    saveMockStore()
    return { message: partial ? 'Partial goods receipt simulated (demo).' : 'Goods receipt simulated (demo).' }
  },
}

// ═══════════════════════════════════════════════════════════════
// LIVE BACKEND (SAP via approuter → destination Supplier-Portal)
// ═══════════════════════════════════════════════════════════════
function extractSapError(responseText, method, status) {
  try {
    const errJson = JSON.parse(responseText)
    const details = errJson?.error?.innererror?.errordetails
    if (Array.isArray(details) && details.length > 0) {
      const errDetail = details.find((d) => d.severity === 'error') || details[0]
      if (errDetail?.message) return errDetail.message
    }
    if (errJson?.error?.message?.value) return errJson.error.message.value
    if (typeof errJson?.error?.message === 'string') return errJson.error.message
    if (errJson?.MESSAGE || errJson?.message) return errJson.MESSAGE || errJson.message
  } catch {
    /* not JSON */
  }
  return `${method} ${status}: ${String(responseText || '').slice(0, 200)}`
}

async function odataGet(srv, path) {
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${srv}${path}${sep}$format=json`, {
    headers: getHeaders(),
    credentials: 'include',
  })
  if (!res.ok) {
    const t = await res.text().catch(() => '')
    throw new Error(extractSapError(t, 'GET', res.status))
  }
  return res.json()
}

const csrfCache = {}
async function fetchCsrfToken(srv, force = false) {
  if (csrfCache[srv] && !force) return csrfCache[srv]
  const res = await fetch(`${srv}/`, {
    headers: { ...getHeaders(), 'X-CSRF-Token': 'Fetch' },
    credentials: 'include',
  })
  const token = res.headers.get('x-csrf-token') || ''
  if (!token) console.warn('[GateInGateOut] No X-CSRF-Token returned — writes may fail with 403')
  csrfCache[srv] = token
  return token
}

// MERGE with If-Match *, refetch the CSRF token once on 403
async function odataMerge(srv, path, body) {
  const send = async (token) =>
    fetch(`${srv}${path}`, {
      method: 'MERGE',
      headers: {
        ...getHeaders(),
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
        'If-Match': '*',
      },
      credentials: 'include',
      body: JSON.stringify(body),
    })

  let res = await send(await fetchCsrfToken(srv))
  if (res.status === 403) res = await send(await fetchCsrfToken(srv, true))
  if (!res.ok) {
    const t = await res.text().catch(() => '')
    throw new Error(extractSapError(t, 'MERGE', res.status))
  }
  return true
}

const pick = (obj, ...keys) => {
  for (const k of keys) {
    const v = obj?.[k] ?? obj?.[k.toLowerCase()] ?? obj?.[k.toUpperCase()]
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

const asnHeadKey = (a) =>
  `ZP_PUR_ASN_HEAD(Invoice='${encodeURIComponent(a.Invoice)}',Companycode='${encodeURIComponent(a.Companycode)}',Suppliercode='${encodeURIComponent(a.Suppliercode)}',Asnnumber='${encodeURIComponent(a.Asnnumber)}')`

const liveApi = {
  async getTracking(trackingNo, year) {
    const id = encodeURIComponent(trackingNo)
    const [headData, asnLinkData] = await Promise.all([
      odataGet(TRACKING_SRV, `/ZP_TRACKING_HEAD?$filter=TrackingId%20eq%20'${id}'`),
      odataGet(TRACKING_SRV, `/ZP_TRACKING_ASN?$filter=TrackingId%20eq%20'${id}'`),
    ])
    const h = (headData.d?.results || []).find((r) => !str(r.Year) || str(r.Year) === str(year))
    if (!h) return null
    const head = { Year: year, ...h }

    const asnNos = (asnLinkData.d?.results || [])
      .filter((a) => !isFlag(a.Iscancelled))
      .map((a) => str(a.AsnNo))
      .filter(Boolean)

    let asnHeads = []
    let asnItems = []
    if (asnNos.length) {
      const filter = encodeURIComponent(asnNos.map((a) => `Asnnumber eq '${a}'`).join(' or '))
      const [hRes, iRes] = await Promise.all([
        odataGet(ASN_SRV, `/ZP_PUR_ASN_HEAD?$filter=${filter}`),
        odataGet(ASN_SRV, `/ZP_PUR_ASN_ITEM?$filter=${filter}`),
      ])
      asnHeads = hRes.d?.results || []
      asnItems = (iRes.d?.results || []).filter((i) => !isFlag(i.Iscancel) && num(i.Asnavlqty) > 0)
    }

    const asns = asnNos.map((no) => {
      const raw = asnHeads.find((a) => sameNo(a.Asnnumber, no)) || { Asnnumber: no }
      return mapAsnHead(raw, asnItems.filter((i) => sameNo(i.Asnnumber, no)).map(mapAsnItem), head)
    })
    const mapped = mapTrackingHead(head, asns)
    mapped._rawAsnHeads = asnHeads
    return mapped
  },

  async getAsnItems(asnNum) {
    const data = await odataGet(ASN_SRV, `/ZP_PUR_ASN_ITEM?$filter=Asnnumber%20eq%20'${encodeURIComponent(asnNum)}'`)
    return (data.d?.results || []).map(mapAsnItem)
  },

  async gateReporting(t) {
    const now = nowSap()
    await odataMerge(TRACKING_SRV, `/ZP_TRACKING_HEAD('${encodeURIComponent(t.trackingNo)}')`, {
      Status: STATUS.GATE_REPORTED,
      GateReportedOn: now.date,
      GateReportedAt: now.time,
    })
    return { message: 'Gate reporting processed successfully' }
  },

  async gateIn(t) {
    const now = nowSap()
    // 1. Gate entry number + MIGO 103 against the inbound delivery
    const res = await fetch(HTTP_GATE_ENTRY_SRV, {
      method: 'POST',
      headers: { ...getHeaders(), 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        Type: 'GI',
        head: {
          TrackingId: t.trackingNo,
          Year: t.year,
          IBDnumber: t.ibdNumber,
          Bwart: MOVEMENT_TYPE_GATE_IN,
          Postingdate: now.date,
          VehicleRegNo: t.vehicleRegNo,
        },
        asn: t.asns.map((a) => ({
          Asnnumber: a.asnNum,
          Asnyear: a.asnYear,
          Ibdnumber: a.ibdNumber || t.ibdNumber,
          Invoice: a.invoiceNumber,
        })),
      }),
    })
    const text = await res.text().catch(() => '')
    if (!res.ok) throw new Error(extractSapError(text, 'POST', res.status))
    let json = {}
    try { json = JSON.parse(text) } catch { /* plain text */ }
    const status = pick(json, 'STATUS', 'Type').toUpperCase()
    if (status && !['S', 'SUCCESS'].includes(status)) {
      throw new Error(pick(json, 'MESSAGE') || 'Gate In failed in SAP.')
    }
    const gateEntryNo = pick(json, 'GATEENTRYNO', 'Gateentryno', 'Gno')
    const matDoc103 = pick(json, 'MBLNR', 'Matdoc103', 'Mblnr103')
    const matDocYear = pick(json, 'MJAHR', 'Matdocyear') || now.date.slice(0, 4)
    if (!gateEntryNo || !matDoc103) {
      throw new Error(pick(json, 'MESSAGE') || 'SAP did not return a gate entry number / 103 document.')
    }

    // 2. Tracking header status + numbers
    await odataMerge(TRACKING_SRV, `/ZP_TRACKING_HEAD('${encodeURIComponent(t.trackingNo)}')`, {
      Status: STATUS.GATE_ENTRY,
      GateInOn: now.date,
      GateInAt: now.time,
      GateEntryNo: gateEntryNo,
      MatDoc103: matDoc103,
      MatDocYear: matDocYear,
    })

    // 3. ASN header table: tracking flag, IBD, gate entry number, 103 document
    for (const raw of t._rawAsnHeads || []) {
      await odataMerge(ASN_SRV, `/${asnHeadKey(raw)}`, {
        Trackingflag: 'X',
        Ibdnumber: str(raw.Ibdnumber) || t.ibdNumber,
        Gateentryno: gateEntryNo,
        Matdoc103: matDoc103,
      })
    }

    return {
      gateEntryNo,
      matDoc103,
      matDocYear,
      message: pick(json, 'MESSAGE') ||
        `Gate In processed and gate entry number ${gateEntryNo} generated successfully for Reference document Number: ${matDoc103}.`,
    }
  },

  async gateOut(t) {
    const now = nowSap()
    await odataMerge(TRACKING_SRV, `/ZP_TRACKING_HEAD('${encodeURIComponent(t.trackingNo)}')`, {
      Status: STATUS.COMPLETED,
      GateOutFlag: 'X',
      GateOutOn: now.date,
      GateOutAt: now.time,
    })
    return { message: 'Gate Out was processed successfully.' }
  },
}

const backend = USE_MOCK ? mockApi : liveApi

// ═══════════════════════════════════════════════════════════════
// PUBLIC API (used by pages/GateInGateOut.jsx)
// ═══════════════════════════════════════════════════════════════
export const gateInGateOutApi = {
  isMock: USE_MOCK,

  /** Load a tracking by "Number/Year". Throws a user-readable error when it can't be used at the gate. */
  async getTracking(input) {
    const parsed = parseTrackingInput(input)
    if (parsed.error) throw new Error(parsed.error)
    const t = await backend.getTracking(parsed.trackingNo, parsed.year)
    if (!t) throw new Error(`Tracking number ${str(input)} not found. Please check the number and year.`)
    assertUsableAtGate(t)
    return t
  },

  /** Re-read after a write (no gate checks so a completed tracking still loads). */
  async refreshTracking(t) {
    return backend.getTracking(t.trackingNo, t.year)
  },

  async getAsnItems(asnNum, asnYear) {
    return backend.getAsnItems(asnNum, asnYear)
  },

  /** Gate Reporting: status change only. */
  async processGateReporting(t) {
    if (!canGateReport(t)) throw new Error(`Gate reporting is not possible in status "${t?.status}".`)
    return backend.gateReporting(t)
  },

  /** Gate In: gate entry number + material document (mvt 103), updates the ASN header table. */
  async processGateIn(t) {
    if (!canGateIn(t)) throw new Error(`Gate In is not possible in status "${t?.status}".`)
    return backend.gateIn(t)
  },

  /** Gate Out: status change only, after (full or partial) goods receipt. */
  async processGateOut(t) {
    if (!canGateOut(t)) throw new Error(`Gate Out is possible only after goods receipt. Current status: "${t?.status}".`)
    return backend.gateOut(t)
  },

  /** DEMO ONLY (mock mode): simulate the Goods Receipt app posting 105 for this tracking. */
  async simulateGoodsReceipt(t, partial = false) {
    if (!USE_MOCK) throw new Error('Goods receipt is posted in the Goods Receipt app.')
    return mockApi.simulateGoodsReceipt(t, partial)
  },
}

export default gateInGateOutApi
