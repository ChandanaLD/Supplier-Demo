// ═══════════════════════════════════════════════════════════════
// SERVICE MAP (live SAP only, no mock data: backend request, 3 Dec 2026)
// ───────────────────────────────────────────────────────────────
// Gate In / Gate Out works on the TRACKING NUMBER (Goods Receipt works on the ASN number).
// Same pattern as the other apps: ZHTTP handler creates the SAP document and returns its
// number(s), then WE write the Z-tables with OData (team decision B6).
//
//   Load tracking   GET  ZSB_TRACKING / ZP_TRACKING_HEAD?$filter=TrackingId eq 'N'
//                   GET  ZSB_TRACKING / ZP_TRACKING_ASN?$filter=TrackingId eq 'N'
//                   GET  ZSB_PURCAHSE / ZP_PUR_ASN_HEAD?$filter=Asnnumber eq 'A' or …
//                   GET  ZSB_PURCAHSE / ZP_PUR_ASN_ITEM?$filter=Asnnumber eq 'A' or …
//   F4              GET  ZSB_TRACKING / ZP_TRACKING_HEAD (shipped, not cancelled, no Gate Out)
//                   GET  ZSB_PURCAHSE / ZCDS_PURCHASE_HEADER?$filter=Supplier eq 'S' (supplier name)
//   Gate Reporting  MERGE ZP_TRACKING_HEAD('N')  { Gatereporting: 'X', Status: 'Gate Reported' }
//   Gate In         POST ZHTTP_GATEIN { head, asn[] } → gate entry no. + material document no./year
//                   MERGE ZP_TRACKING_HEAD('N')  { Gateentry: 'X', Status: 'Reached Plant',
//                                                  Gateentrynumber, Goodsmovementnumber, Goodsmovementyear }
//   Gate Out        MERGE ZP_TRACKING_HEAD('N')  { Gateout: 'X', Status: 'Completed' }
//
// No sap-client in any URL: the Supplier-Portal destination decides the client (B2).
// ═══════════════════════════════════════════════════════════════

const TRACKING_SRV = '/sap/opu/odata/sap/ZSB_TRACKING'
const ASN_SRV = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const HTTP_GATEIN_SRV = '/sap/bc/http/sap/ZHTTP_GATEIN'

const SESSION_EXPIRED = 'Your SAP session has expired. Please reload the page to sign in again.'

export const authConfig = { loginId: '', loginType: '' }

// Status texts written to ZP_TRACKING_HEAD-Status (confirmed by backend, B15)
export const STATUS = {
  YET_TO_SHIP: 'Yet to Ship',
  IN_TRANSIT: 'In Transit',
  GATE_REPORTED: 'Gate Reported',
  REACHED_PLANT: 'Reached Plant',
  GOODS_RECEIVED: 'Goods Received',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════
const str = (v) => String(v ?? '').trim()
const num = (v) => parseFloat(String(v ?? '0').replace(/,/g, '').trim()) || 0
const isFlag = (v) => ['X', 'Y', 'YES', 'TRUE', '1'].includes(str(v).toUpperCase())
const pad = (n, l = 2) => String(n).padStart(l, '0')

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

// Ship date saved by Goods Movement Start Shipment on ZP_TRACKING_HEAD.
// Field name matched case-insensitively (Shipdate / ShipDate / Shipmentdate), same as GM.
const SHIP_DATE_NAMES = ['shipdate', 'shipmentdate']
const shipDateOf = (h) => {
  for (const k of Object.keys(h || {})) {
    if (SHIP_DATE_NAMES.includes(k.toLowerCase().replace(/[^a-z0-9]/g, ''))) {
      const v = h[k]
      if (v !== undefined && v !== null && str(v) !== '') return v
    }
  }
  return ''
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

// Accepts "1000001293/2026", "1000001293 / 2026" or just "1000001293" (year optional)
export const parseTrackingInput = (input) => {
  const raw = str(input)
  if (!raw) return { error: 'Please enter a tracking number.' }
  const [noPart, yearPart] = raw.split('/').map((p) => str(p))
  const trackingNo = noPart.replace(/\s+/g, '')
  const year = yearPart || ''
  if (!/^\d{1,10}$/.test(trackingNo)) {
    return { error: 'Tracking number must be numeric (max 10 digits). Format: Number/Year, e.g. 1000001293/2026' }
  }
  if (year && !/^\d{4}$/.test(year)) {
    return { error: 'Year must have 4 digits. Format: Number/Year, e.g. 1000001293/2026' }
  }
  return { trackingNo: trackingNo.padStart(10, '0'), year }
}

const sameNo = (a, b) => str(a).replace(/^0+/, '') === str(b).replace(/^0+/, '')

// OData $filter / key literal: double single quotes
const q = (v) => String(v ?? '').replace(/'/g, "''")
const keyOf = (v) => encodeURIComponent(q(v))
const sapFlag = (v) => (isFlag(v) ? 'X' : '')
const fix = (v, d) => num(v).toFixed(d)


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
  if (s.includes('reached')) {
    return { classes: 'bg-[#faf5ff] text-[#7e22ce] border border-[#e9d5ff]', text: 'text-[#7e22ce]', color: 'purple' }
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
// WORKFLOW RULES (driven by the X flags on ZP_TRACKING_HEAD, status text is display only)
// ═══════════════════════════════════════════════════════════════
const isCancelled = (t) => !!t && (t.status.toLowerCase().includes('cancel'))

export const canGateReport = (t) => !!t && !isCancelled(t) && t.shipped && !t.flags.gateReporting
export const canGateIn = (t) => !!t && !isCancelled(t) && t.flags.gateReporting && !t.flags.gateEntry
export const isAwaitingGr = (t) => !!t && t.flags.gateEntry && !t.flags.goodsReceived
export const canGateOut = (t) => !!t && t.flags.goodsReceived && !t.flags.gateOut
export const isGateCompleted = (t) => !!t && t.flags.gateOut

// ═══════════════════════════════════════════════════════════════
// MAPPERS (raw SAP → UI)
// ═══════════════════════════════════════════════════════════════
const flagsOf = (h) => ({
  gateReporting: isFlag(h.Gatereporting),
  gateEntry: isFlag(h.Gateentry),
  goodsReceived: isFlag(h.Goodsreceived),
  gateOut: isFlag(h.Gateout),
})

// Timeline from the flags; status text / IBD only for the "shipped" step (it has no flag)
const buildTimeline = (h, f) => {
  const s = str(h.Status).toLowerCase()
  const shipped = !!str(h.IBDnumber) || s.includes('transit') || s.includes('shipped') || f.gateReporting
  return [
    { key: 'created', label: 'Created', completed: true, timestamp: fromSapDateDisplay(h.CreatedAt) || null },
    { key: 'shipped', label: 'Shipped', completed: shipped, timestamp: null },
    { key: 'gate_reporting', label: 'Gate Reporting', completed: f.gateReporting, timestamp: null },
    { key: 'gate_entry_in', label: 'Gate Entry (IN)', completed: f.gateEntry, timestamp: null },
    { key: 'goods_received', label: 'Goods Received', completed: f.goodsReceived, timestamp: null },
    { key: 'gate_entry_out', label: 'Gate Entry (Out)', completed: f.gateOut, timestamp: null },
  ]
}

const mapAsnItem = (raw) => ({
  asnNum: str(raw.Asnnumber),
  item: str(raw.Asnitem),
  poItem: str(raw.Poitem),
  material: str(raw.Material),
  materialDesc: str(raw.Materialname),
  quantity: num(raw.Asnavlqty),
  unit: str(raw.Unit),
  netPrice: num(raw.Netprice),
  currency: str(raw.Currency) || 'INR',
  hsnCode: str(raw.HSNCode || raw.Hsncode || raw.HsnCode || raw.CommodityCode),
  storageLoc: str(raw.Storageloc),
  plant: str(raw.Plant),
  value: num(raw.Asnavlqty) * num(raw.Netprice),
})

// ASN year: no year is stored anywhere yet (B4). Empty until the backend adds Asnyear;
// never guessed from the current date.
const asnYearOf = (raw, link) => str(link?.Asnyear || raw?.Asnyear)
const asnIdOf = (no, year) => (year ? `${no}/${year}` : no)

// IBD of one ASN on ZP_TRACKING_ASN (IBDnumber; name matched case-insensitively)
const asnIbdOf = (link) => {
  for (const k of Object.keys(link || {})) {
    if (['ibdnumber', 'inbounddelivery'].includes(k.toLowerCase().replace(/[^a-z0-9]/g, ''))) {
      const v = str(link[k])
      if (v) return v
    }
  }
  return ''
}

const mapAsnHead = (raw, items, head, link) => {
  const asnNum = str(raw.Asnnumber || link?.AsnNo)
  const asnYear = asnYearOf(raw, link)
  const rawInvVal = raw.Invoicevalue ?? raw.InvoiceValue
  const invoiceValue = num(rawInvVal)
  const hasInvVal = rawInvVal !== undefined && rawInvVal !== null && str(rawInvVal) !== ''
  return {
    asnId: asnIdOf(asnNum, asnYear),
    asnNum,
    asnYear,
    purchaseOrder: str(raw.Purchaseorder),
    totalLineItems: items.length,
    // Each ASN's own IBD from ZP_TRACKING_ASN (saved by Goods Movement Start Shipment)
    ibdNumber: asnIbdOf(link),
    docNumber: str(head.Goodsmovementnumber),
    plant: str(raw.Plant),
    invoiceNumber: str(raw.Invoice),
    invoiceAmount: num(raw.Invoiceamount),
    invoiceValue,
    invoiceDate: fromSapDateDisplay(raw.Invoicedate),
    asnAmount: hasInvVal ? invoiceValue : num(link?.Asnamount),
    grNumber: str(link?.Goodsreceiptnumber),
    grYear: str(link?.Goodsreceiptyear),
    shift: '', // no backend field (B11)
    items,
  }
}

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

const mapTrackingHead = (h, asns, links) => {
  const trackingNo = str(h.TrackingId)
  const year = str(h.Trackingyear)
  const status = str(h.Status)
  const flags = flagsOf(h)
  const timeline = buildTimeline(h, flags)
  return {
    id: year ? `${trackingNo}/${year}` : trackingNo,
    trackingNo,
    year,
    status,
    statusColor: getStatusBadgeStyle(status).color,
    flags,
    shipped: timeline[1].completed,
    companyCode: str(h.CompanyCode),
    supplier: str(h.Supplier),
    supplierName: str(h.SupplierName),
    supplierLocation: str(h.SupplierLocation),
    vendor: [str(h.Supplier), str(h.SupplierName)].filter(Boolean).join(', '),
    transporter: str(h.TransporterName),
    driverName: str(h.DriverName),
    contact: str(h.ContactNumber),
    transportMode: str(h.TransportMode),
    vehicleRegNo: str(h.VehicleRegNo),
    date: fromSapDateDisplay(shipDateOf(h)), // shipment date from Start Shipment
    ewayBillNo: str(h.EwayBillNo),
    ewayBillDate: fromSapDateDisplay(h.EwayBillDate),
    pollutionCertApplicable: isFlag(h.PollutionCertFlag) ? 'Yes' : 'No',
    safetyEquipments: isFlag(h.SafetyEquipmentFlag) ? 'Yes' : 'No',
    safetyGuardForMaterial: isFlag(h.SafetyGuardFlag) ? 'Yes' : 'No',
    consignmentWarehouse: '', // not in ZP_TRACKING_HEAD; left unmapped until discussed (meeting)
    totalAsnAmount: asns.reduce((s, a) => s + num(a.asnAmount), 0),
    ibdNumber: str(h.IBDnumber),
    gateEntryNo: str(h.Gateentrynumber),
    docNumber: str(h.Goodsmovementnumber),
    docYear: str(h.Goodsmovementyear),
    timeline,
    asns,
    summaryItems: buildSummary(asns),
  }
}

// Business checks before a tracking can be worked on at the gate
const assertUsableAtGate = (t) => {
  if (isCancelled(t)) {
    throw new Error(`Tracking number ${t.id} is cancelled. Gate entry is not possible.`)
  }
  if (!t.shipped) {
    throw new Error(`Shipment for tracking number ${t.id} has not been started yet. Gate entry is possible only after the supplier starts the shipment.`)
  }
  if (!t.asns.length) {
    throw new Error(`No ASN is linked to tracking number ${t.id}.`)
  }
}

// ═══════════════════════════════════════════════════════════════
// SAP CALLS (approuter → destination Supplier-Portal)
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
  if ((res.headers.get('content-type') || '').includes('text/html')) throw new Error(SESSION_EXPIRED)
  if (!res.ok) {
    const t = await res.text().catch(() => '')
    throw new Error(extractSapError(t, 'GET', res.status))
  }
  return res.json()
}
// Company / supplier info for the page header (same source the ASN app uses)
const _poHeaderCache = new Map()
async function getPoHeaderInfo(po) {
  const key = str(po)
  if (!key) return null
  if (_poHeaderCache.has(key)) return _poHeaderCache.get(key)
  try {
    const data = await odataGet(ASN_SRV, `/ZCDS_PURCHASE_HEADER?$filter=${encodeURIComponent(`PurchaseOrder eq '${q(key)}'`)}`)
    const row = data.d?.results?.[0]
    const info = row ? {
      companyCode: str(row.CompanyCode),
      companyCodeName: str(row.CompanyCodeName),
      supplierCode: str(row.Supplier).replace(/^0+/, ''),
      supplierName: str(row.SupplierFullName || row.Supplier),
      supplierLocation: str(row.supplieraddress || row.SupplierAddress),
    } : null
    _poHeaderCache.set(key, info)
    return info
  } catch (err) {
    console.warn('[GateInGateOut] PO header lookup notice:', key, err.message)
    return null // failures are not cached
  }
}

// "Name (code)": used by both the page header and the F4 list
const formatSupplier = (name, code) =>
  name ? `${name}${code && !name.includes(code) ? ` (${code})` : ''}` : code

// Supplier full name by supplier code (for the F4 list)
const _supplierNameCache = new Map()
async function getSupplierFullName(code) {
  if (!code) return ''
  if (_supplierNameCache.has(code)) return _supplierNameCache.get(code)
  try {
    // Try the code both with and without leading zeros
    const ids = [...new Set([code, /^\d+$/.test(code) ? code.padStart(10, '0') : code])]
    const filter = ids.map((id) => `Supplier eq '${q(id)}'`).join(' or ')
    const data = await odataGet(ASN_SRV, `/ZCDS_PURCHASE_HEADER?$top=1&$filter=${encodeURIComponent(filter)}`)
    const row = (data.d?.results || []).find((r) => sameNo(r.Supplier, code))
    const name = str(row?.SupplierFullName)
    _supplierNameCache.set(code, name)
    return name
  } catch (err) {
    console.warn('[GateInGateOut] Supplier name lookup notice:', code, err.message)
    return '' // failures are not cached
  }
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

// Case-insensitive: the ZHTTP handlers return lowercase keys (same helper as PO's CreateAsnPost.js)
const pick = (obj, ...keys) => {
  if (!obj || typeof obj !== 'object') return ''
  const lower = {}
  for (const [k, v] of Object.entries(obj)) lower[k.toLowerCase()] = v
  for (const k of keys) {
    const v = lower[k.toLowerCase()]
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

// POST to a ZHTTP handler: same checks as PO's callAsnHttp. No CSRF needed.
// Throws unless SAP answers STATUS / TYPE = S or SUCCESS.
async function httpPost(url, payload, what) {
  const send = (token) =>
    fetch(url, {
      method: 'POST',
      headers: { ...getHeaders(), 'Content-Type': 'application/json', ...(token ? { 'X-CSRF-Token': token } : {}) },
      credentials: 'include',
      body: JSON.stringify(payload),
    })
  // Like PO's ZHTTP_ASN_CREATE we send no CSRF token. If SAP answers 403 "x-csrf-token: Required",
  // the handler wants one: fetch it from ZSB_TRACKING (same system and user) and retry once.
  // A 403 means SAP rejected the request before running the handler, so nothing was posted twice.
  let res = await send()
  if (res.status === 403 && /required/i.test(res.headers.get('x-csrf-token') || '')) {
    res = await send(await fetchCsrfToken(TRACKING_SRV, true))
  }
  if (res.status === 403) {
    const csrf = /required/i.test(res.headers.get('x-csrf-token') || '')
    throw new Error(
      csrf
        ? `SAP rejected the ${what} request: CSRF token check failed on ZHTTP_GATEIN (HTTP 403). Nothing was posted.`
        : `SAP refused the ${what} request (HTTP 403 Forbidden on ZHTTP_GATEIN). The service is probably not released for the user the portal signs in with. Nothing was posted.`
    )
  }
  // HTML instead of JSON on 200/401 = approuter / IdP login page, i.e. the session expired
  if ((res.ok || res.status === 401) && (res.headers.get('content-type') || '').includes('text/html')) throw new Error(SESSION_EXPIRED)
  const text = await res.text().catch(() => '')
  let json = {}
  try { json = text ? JSON.parse(text) : {} } catch { json = { message: text } }
  const body = json?.d || json
  if (!res.ok) {
    throw new Error(pick(body, 'MESSAGE') || extractSapError(text, 'POST', res.status))
  }
  const status = pick(body, 'STATUS', 'TYPE').toUpperCase()
  if (!['S', 'SUCCESS'].includes(status)) {
    throw new Error(pick(body, 'MESSAGE') || `${what} failed in SAP (status "${status || 'missing'}"). Nothing was saved.`)
  }
  return body
}

// Full payload for ZHTTP_GATEIN (plan section 9.1). Dates YYYYMMDD, amounts/quantities fixed decimals.
const buildGateInPayload = (t, now) => {
  const h = t._rawHead
  return {
    head: {
      TrackingId: t.trackingNo,
      Trackingyear: t.year,
      CompanyCode: str(h.CompanyCode),
      IBDnumber: t.ibdNumber,
      Supplier: str(h.Supplier),
      SupplierName: str(h.SupplierName),
      SupplierLocation: str(h.SupplierLocation),
      TransportMode: str(h.TransportMode),
      EwayBillNo: str(h.EwayBillNo),
      EwayBillDate: toYmd(h.EwayBillDate),
      TransporterName: str(h.TransporterName),
      DriverName: str(h.DriverName),
      ContactNumber: str(h.ContactNumber),
      VehicleRegNo: str(h.VehicleRegNo),
      PollutionCertFlag: sapFlag(h.PollutionCertFlag),
      SafetyEquipmentFlag: sapFlag(h.SafetyEquipmentFlag),
      SafetyGuardFlag: sapFlag(h.SafetyGuardFlag),
      Gatereporting: 'X',
      Gateentry: 'X',
      Status: STATUS.REACHED_PLANT,
      Totalasnamount: fix(t.totalAsnAmount, 2),
      Postingdate: now.date,
      Postingtime: now.time,
      Createdby: authConfig.loginId,
    },
    asn: t.asns.map((a) => {
      const raw = (t._rawAsnHeads || []).find((x) => sameNo(x.Asnnumber, a.asnNum)) || {}
      // Plant: ASN head, else tracking header (ZHTTP_GATEIN checks it per item)
      const asnPlant = str(raw.Plant) || str(h.Plant)
      return {
        TrackingId: t.trackingNo,
        AsnNo: a.asnNum,
        Asnyear: a.asnYear,
        Asnamount: fix(a.asnAmount, 2),
        IBDnumber: a.ibdNumber, // this ASN's own IBD (head IBDnumber stays the first one)
        Invoice: str(raw.Invoice),
        Invoicedate: toYmd(raw.Invoicedate),
        Purchaseorder: str(raw.Purchaseorder),
        Plant: asnPlant,
        Companycode: str(raw.Companycode),
        Suppliercode: str(raw.Suppliercode),
        items: a.items.map((i) => ({
          Asnitem: i.item,
          Poitem: i.poItem,
          Plant: i.plant || asnPlant,
          Material: i.material,
          Materialname: i.materialDesc,
          Asnqty: fix(i.quantity, 3),
          Unit: i.unit,
          Netprice: fix(i.netPrice, 2),
          Storageloc: i.storageLoc,
          Hsncode: i.hsnCode,
        })),
      }
    }),
  }
}

const headPath = (trackingNo) => `/ZP_TRACKING_HEAD('${keyOf(trackingNo)}')`

const api = {
  async getTracking(trackingNo, year) {
    const id = keyOf(trackingNo)
    const [headData, linkData] = await Promise.all([
      odataGet(TRACKING_SRV, `/ZP_TRACKING_HEAD?$filter=TrackingId%20eq%20'${id}'`),
      odataGet(TRACKING_SRV, `/ZP_TRACKING_ASN?$filter=TrackingId%20eq%20'${id}'`),
    ])
    const heads = headData.d?.results || []
    // Trackingyear is not a key: match it when both are filled; rows without a year still load
    const h = heads.find((r) => !year || !str(r.Trackingyear) || str(r.Trackingyear) === str(year))
    if (!h) return null

    const links = (linkData.d?.results || []).filter((l) => !isFlag(l.Iscancelled) && str(l.AsnNo))
    let asnHeads = []
    let asnItems = []
    if (links.length) {
      const filter = encodeURIComponent(links.map((l) => `Asnnumber eq '${q(str(l.AsnNo))}'`).join(' or '))
      const [hRes, iRes] = await Promise.all([
        odataGet(ASN_SRV, `/ZP_PUR_ASN_HEAD?$filter=${filter}`),
        odataGet(ASN_SRV, `/ZP_PUR_ASN_ITEM?$filter=${filter}`),
      ])
      asnHeads = hRes.d?.results || []
      asnItems = (iRes.d?.results || []).filter((i) => !isFlag(i.Iscancel) && num(i.Asnavlqty) > 0)
    }

    const asns = links.map((l) => {
      const raw = asnHeads.find((a) => sameNo(a.Asnnumber, l.AsnNo)) || { Asnnumber: str(l.AsnNo) }
      const items = asnItems.filter((i) => sameNo(i.Asnnumber, l.AsnNo)).map(mapAsnItem)
      return mapAsnHead(raw, items, h, l)
    })
    // Older single-ASN trackings have the IBD only on the header
    if (asns.length === 1 && !asns[0].ibdNumber) asns[0].ibdNumber = str(h.IBDnumber)
    const mapped = mapTrackingHead(h, asns, links)
    mapped._rawHead = h
    mapped._rawAsnHeads = asnHeads

    // Header strip: PO header first, tracking head as fallback (display-only fields)
    const firstPo = asns.map((a) => a.purchaseOrder).find(Boolean) ||
      str(asnItems.find((i) => str(i.Purchaseorder))?.Purchaseorder)
    const po = await getPoHeaderInfo(firstPo)

    const code = po?.companyCode || mapped.companyCode
    const codeName = po?.companyCodeName || ''
    mapped.headerCompany = `${code}${codeName ? ` (${codeName})` : ''}`

    const sName = po?.supplierName || mapped.supplierName
    const sCode = po?.supplierCode || str(mapped.supplier).replace(/^0+/, '')
    mapped.headerSupplier = formatSupplier(sName, sCode)
    mapped.headerLocation = po?.supplierLocation || mapped.supplierLocation || ''

    return mapped
  },

  /** F4 list: trackings the gate can work on (not yet shipped / cancelled / gated out are left out). */
  async searchTrackings() {
    const filter = "Status ne 'Yet to Ship' and Status ne 'Cancelled' and Gateout ne 'X'"
    const select = 'TrackingId,Trackingyear,Supplier,SupplierName,VehicleRegNo,Status,IBDnumber,Gateout'
    const data = await odataGet(TRACKING_SRV,
      `/ZP_TRACKING_HEAD?$select=${select}&$filter=${encodeURIComponent(filter)}`)
    // Same conditions again in JS, in case a filter on a new field is ignored by the DPC
    const rows = (data.d?.results || [])
      .filter((r) => !isFlag(r.Gateout) && !/yet to ship|cancel/i.test(str(r.Status)))

    const codeOf = (r) => str(r.Supplier).replace(/^0+/, '')
    // One lookup per unique supplier, not per row
    const names = new Map(await Promise.all(
      [...new Set(rows.map(codeOf))].map(async (c) => [c, await getSupplierFullName(c)])
    ))

    return rows
      .map((r) => ({
        id: str(r.Trackingyear) ? `${str(r.TrackingId)}/${str(r.Trackingyear)}` : str(r.TrackingId),
        trackingNo: str(r.TrackingId),
        vehicle: str(r.VehicleRegNo),
        supplierName: formatSupplier(names.get(codeOf(r)) || str(r.SupplierName), codeOf(r)),
        ibd: str(r.IBDnumber),
        status: str(r.Status),
      }))
      .sort((a, b) => b.trackingNo.localeCompare(a.trackingNo))
  },

  async getAsnItems(asnNum) {
    const data = await odataGet(ASN_SRV, `/ZP_PUR_ASN_ITEM?$filter=Asnnumber%20eq%20'${keyOf(asnNum)}'`)
    return (data.d?.results || []).map(mapAsnItem)
  },

  async gateReporting(t) {
    await odataMerge(TRACKING_SRV, headPath(t.trackingNo), {
      Gatereporting: 'X',
      Status: STATUS.GATE_REPORTED,
      LastChangedBy: authConfig.loginId,
    })
    return { message: 'Gate reporting processed successfully' }
  },

  async gateIn(t) {
    // 1. Full payload to ZHTTP_GATEIN: backend creates the gate entry number + reference material document
    const payload = buildGateInPayload(t, nowSap())
    // Stop before SAP if an item has no plant anywhere (item, ASN head or tracking header)
    for (const a of payload.asn) {
      const noPlant = (a.items || []).filter((i) => !str(i.Plant)).map((i) => i.Asnitem)
      if (!a.Plant) a.Plant = str((a.items || []).find((i) => str(i.Plant))?.Plant)
      if (!a.Plant || noPlant.length) {
        throw new Error(`Plant is missing for ASN ${a.AsnNo}${noPlant.length ? ` item ${noPlant.join(', ')}` : ''}. The ASN was saved without a plant, so Gate In can't be posted.`)
      }
    }
    const body = await httpPost(HTTP_GATEIN_SRV, payload, 'Gate In')
    const gateEntryNumber = pick(body, 'GATEENTRYNUMBER', 'Gateentrynumber')
    const docNumber = pick(body, 'GOODSMOVEMENTNUMBER', 'Goodsmovementnumber')
    const docYear = pick(body, 'GOODSMOVEMENTYEAR', 'Goodsmovementyear')
    if (!gateEntryNumber || !docNumber) {
      throw new Error(pick(body, 'MESSAGE') || 'SAP did not return a gate entry number / reference document number.')
    }

    // 2. We write the numbers to ZP_TRACKING_HEAD (B6). If this fails, SAP already has the documents:
    //    keep the update so "Retry saving" repeats only this step (no second ZHTTP_GATEIN call).
    const message = pick(body, 'MESSAGE') ||
      `Gate In processed and gate entry number ${gateEntryNumber} generated successfully for Reference document Number: ${docNumber}.`
    const pendingUpdate = {
      trackingNo: t.trackingNo,
      update: {
        Gateentry: 'X',
        Status: STATUS.REACHED_PLANT,
        Gateentrynumber: gateEntryNumber,
        Goodsmovementnumber: docNumber,
        Goodsmovementyear: docYear,
        LastChangedBy: authConfig.loginId,
      },
      message,
    }
    try {
      await odataMerge(TRACKING_SRV, headPath(t.trackingNo), pendingUpdate.update)
    } catch (err) {
      const e = new Error(`Gate entry ${gateEntryNumber} (reference document ${docNumber}) was created in SAP, but the tracking could not be updated: ${err.message}`)
      e.pendingUpdate = pendingUpdate
      throw e
    }
    return { gateEntryNumber, docNumber, docYear, message }
  },

  async retryPendingUpdate(pending) {
    await odataMerge(TRACKING_SRV, headPath(pending.trackingNo), pending.update)
    return { message: pending.message }
  },

  async gateOut(t) {
    await odataMerge(TRACKING_SRV, headPath(t.trackingNo), {
      Gateout: 'X',
      Status: STATUS.COMPLETED,
      LastChangedBy: authConfig.loginId,
    })
    return { message: 'Gate Out was processed successfully.' }
  },
}

// ═══════════════════════════════════════════════════════════════
// PUBLIC API (used by pages/GateInGateOut.jsx)
// ═══════════════════════════════════════════════════════════════
export const gateInGateOutApi = {
  /** Load a tracking by "Number/Year" (year optional). Throws a user-readable error when it can't be used at the gate. */
  async getTracking(input) {
    const parsed = parseTrackingInput(input)
    if (parsed.error) throw new Error(parsed.error)
    const t = await api.getTracking(parsed.trackingNo, parsed.year)
    if (!t) {
      const typed = parsed.year ? `${parsed.trackingNo}/${parsed.year}` : parsed.trackingNo
      throw new Error(`Tracking number ${typed} does not exist.`)
    }
    assertUsableAtGate(t)
    return t
  },

  /** F4 value help on the tracking popup. */
  async searchTrackings() {
    return api.searchTrackings()
  },

  /** Re-read after a write (no gate checks so a completed tracking still loads). */
  async refreshTracking(t) {
    return api.getTracking(t.trackingNo, t.year)
  },

  async getAsnItems(asnNum) {
    return api.getAsnItems(asnNum)
  },

  /** Gate Reporting: Gatereporting = X, status Gate Reported. */
  async processGateReporting(t) {
    if (!canGateReport(t)) throw new Error(`Gate reporting is not possible in status "${t?.status}".`)
    return api.gateReporting(t)
  },

  /** Gate In: ZHTTP_GATEIN, then Gateentry = X + numbers, status Reached Plant. */
  async processGateIn(t) {
    if (!canGateIn(t)) throw new Error(`Gate In is not possible in status "${t?.status}".`)
    return api.gateIn(t)
  },

  /** Repeat only the table update after a Gate In whose SAP documents already exist. */
  async retryPendingUpdate(pending) {
    return api.retryPendingUpdate(pending)
  },

  /** Gate Out: Gateout = X, status Completed. Possible only after goods receipt. */
  async processGateOut(t) {
    if (!canGateOut(t)) throw new Error(`Gate Out is possible only after goods receipt. Current status: "${t?.status}".`)
    return api.gateOut(t)
  },
}

export default gateInGateOutApi