import { formatAsnForSap } from './CreateMovement.js'

const SRV = '/sap/opu/odata/sap/ZSB_TRACKING'
const ASN_ODATA_SRV = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const HTTP_SHIPMENT_SRV = '/sap/bc/http/sap/ZHTTP_SHIPMENT?'

export const authConfig = { loginId: '', loginType: '' }

const getHeaders = () => ({
  Accept: 'application/json',
  Loginid: authConfig.loginId,
  Logintype: authConfig.loginType,
})

export const toSapDate = (v) => {
  if (!v) return ''
  const s = String(v).trim()
  if (/^\d{8}$/.test(s)) return s
  const dateMatch = s.match(/\/Date\((\d+)\)\//)
  if (dateMatch) {
    const d = new Date(parseInt(dateMatch[1], 10))
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}${m}${day}`
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10).replace(/-/g, '')
  }
  const d = new Date(s)
  if (!isNaN(d.getTime())) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}${m}${day}`
  }
  return s.replace(/-/g, '').slice(0, 8)
}

export const fromSapDate = (sapDate) => {
  if (!sapDate || sapDate === '00000000') return ''
  if (typeof sapDate === 'string' && sapDate.includes('/Date(')) {
    const m = /\/Date\((-?\d+)/.exec(sapDate)
    const ms = m ? parseInt(m[1], 10) : NaN
    if (!isNaN(ms)) {
      const dt = new Date(ms)
      return dt.toISOString().slice(0, 10)
    }
  }
  const clean = String(sapDate).replace(/-/g, '')
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`
  }
  return sapDate
}

export const fromSapDateDisplay = (sapDate) => {
  if (!sapDate || sapDate === '00000000') return ''
  if (typeof sapDate === 'string' && sapDate.includes('/Date(')) {
    const m = /\/Date\((-?\d+)/.exec(sapDate)
    const ms = m ? parseInt(m[1], 10) : NaN
    if (!isNaN(ms)) {
      const dt = new Date(ms)
      return dt.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
    }
  }
  const clean = String(sapDate).replace(/-/g, '')
  if (clean.length === 8) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    const y = clean.slice(0, 4)
    const m = parseInt(clean.slice(4, 6), 10) - 1
    const d = parseInt(clean.slice(6, 8), 10)
    return `${months[m]} ${String(d).padStart(2, '0')}, ${y}`
  }
  return sapDate
}

export const getTrackTimestamp = (t) => {
  if (!t) return 0
  const raw = t.rawDate || t.date || t.ewayBillDate || t.CreatedAt || t.CreatedDate || t.EwayBillDate || ''
  if (typeof raw === 'number') return raw
  if (typeof raw === 'string') {
    if (raw.includes('/Date(')) {
      const m = /\/Date\((-?\d+)/.exec(raw)
      const ms = m ? parseInt(m[1], 10) : NaN
      if (!isNaN(ms)) return ms
    }
    const clean = raw.replace(/-/g, '').trim()
    if (clean.length === 8 && /^\d{8}$/.test(clean)) {
      const y = parseInt(clean.slice(0, 4), 10)
      const m = parseInt(clean.slice(4, 6), 10) - 1
      const d = parseInt(clean.slice(6, 8), 10)
      return new Date(y, m, d).getTime()
    }
    const parsed = new Date(raw).getTime()
    if (!isNaN(parsed)) return parsed
  }
  return 0
}

export const parseSapTrackNum = (id) => {
  const clean = String(id || '').split('/')[0].trim()
  if (/^0+\d+$/.test(clean)) {
    return parseInt(clean, 10)
  }
  const num = clean.replace(/\D/g, '')
  return num ? parseInt(num, 10) : 0
}

export const compareTrackings = (a, b, sortBy = 'latest') => {
  const timeA = getTrackTimestamp(a)
  const timeB = getTrackTimestamp(b)

  // Compare dates (day resolution)
  const dayA = Math.floor(timeA / 86400000)
  const dayB = Math.floor(timeB / 86400000)

  if (dayA !== dayB && timeA > 0 && timeB > 0) {
    return sortBy === 'oldest' ? dayA - dayB : dayB - dayA
  }

  // Same date or date not available: compare tracking numbers
  const idA = String(a.id || a.trackingNo || '').split('/')[0].trim()
  const idB = String(b.id || b.trackingNo || '').split('/')[0].trim()

  const isSapA = /^0+\d+$/.test(idA)
  const isSapB = /^0+\d+$/.test(idB)

  // Real sequential SAP tracking numbers (e.g. 0000000033) take precedence over legacy arbitrary numbers
  if (isSapA && !isSapB) return sortBy === 'oldest' ? 1 : -1
  if (!isSapA && isSapB) return sortBy === 'oldest' ? -1 : 1

  const numA = parseSapTrackNum(idA)
  const numB = parseSapTrackNum(idB)

  return sortBy === 'oldest' ? numA - numB : numB - numA
}

export const getStatusBadgeStyle = (status) => {
  const s = String(status || '').toLowerCase().trim()

  // One distinct colour per status (sidebar list + header badge use this same function).
  // Order matters: more specific texts are checked first.
  const style = (classes, color) => ({ classes, color })

  // Cancelled -> RED
  if (s.includes('cancel')) return style('bg-[#fef2f2] text-[#cc1c14] border border-[#fecaca]', 'red')

  // Yet to Ship / Created / Draft -> AMBER
  if (s.includes('yet to ship') || s.includes('created') || s.includes('draft')) {
    return style('bg-[#fffbeb] text-[#b45309] border border-[#fde68a]', 'amber')
  }

  // In Transit / Shipped -> BLUE
  if (s.includes('transit') || s.includes('shipped')) {
    return style('bg-[#eff6ff] text-[#0a6ed1] border border-[#bfdbfe]', 'blue')
  }

  // Gate Out / Completed -> DARK SLATE (filled)
  if (s.includes('gate out') || s.includes('gateout') || s.includes('completed')) {
    return style('bg-[#334155] text-white border border-[#334155]', 'slate')
  }

  // Partially Received -> PINK
  if (s.includes('partial')) {
    return style('bg-[#fdf2f8] text-[#be185d] border border-[#fbcfe8]', 'pink')
  }

  // Goods Received / Delivered -> GREEN
  if (s.includes('received') || s.includes('delivered')) {
    return style('bg-[#ecfdf5] text-[#107e3e] border border-[#a7f3d0]', 'green')
  }

  // Reached Plant / Gate In / Gate Entry -> TEAL
  if (s.includes('reached') || s.includes('gate in') || s.includes('entry')) {
    return style('bg-[#f0fdfa] text-[#0f766e] border border-[#99f6e4]', 'teal')
  }

  // Gate Reported / Gate Reporting -> PURPLE
  if (s.includes('report') || s.includes('gate')) {
    return style('bg-[#faf5ff] text-[#7e22ce] border border-[#e9d5ff]', 'purple')
  }

  // Anything else -> light gray
  return style('bg-[#f8fafc] text-[#64748b] border border-[#e2e8f0]', 'gray')
}

const resolveStatusColor = (statusText) => {
  return getStatusBadgeStyle(statusText).color
}

const isX = (v) => String(v || '').trim().toUpperCase() === 'X'

// ═══════════════════════════════════════════════════════════════
// FIELDS ADDED BY BACKEND (8 Dec meeting): ship date / ship time / ETA on ZP_TRACKING_HEAD and
// IBDnumber on ZP_TRACKING_ASN. Names are looked up case-insensitively, both in the data we read
// and in $metadata before we write, so "ShipDate" / "Shipdate" / "SHIPDATE" all work.
// ═══════════════════════════════════════════════════════════════
const norm = (k) => String(k || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const SHIP_DATE_NAMES = ['shipdate', 'shipmentdate']
const SHIP_TIME_NAMES = ['shiptime', 'shipmenttime']
const ETA_NAMES = ['eta', 'etadate', 'estimatedarrival', 'deliverydate']
const ASN_IBD_NAMES = ['ibdnumber', 'inbounddelivery']
const GATE_NO_NAMES = ['reportgateno', 'reportgatenumber', 'gateno', 'gatenumber']
const UNLOADING_POINT_NAMES = ['unloadingpoint', 'unloadpoint', 'ablad']
const DOC_TYPE_NAMES = ['purchaseordertype', 'documenttype', 'doctype', 'purchasingdocumenttype', 'bsart']

// Value of the first property of `obj` whose normalised name is in `names`
const pickProp = (obj, names) => {
  if (!obj || typeof obj !== 'object') return ''
  for (const k of Object.keys(obj)) {
    if (names.includes(norm(k))) {
      const v = obj[k]
      if (v !== undefined && v !== null && String(v).trim() !== '') return v
    }
  }
  return ''
}

// /Date(ms)/ , /Date(ms+0000)/ or ISO text -> milliseconds (0 when empty / unreadable)
export const sapMs = (v) => {
  if (!v) return 0
  const m = String(v).match(/\/Date\((-?\d+)/)
  if (m) return parseInt(m[1], 10)
  const t = Date.parse(String(v))
  return isNaN(t) ? 0 : t
}

// "PT14H41M17S" / "144117" / "14:41:17" -> "14:41:17"
export const fromSapTimeDisplay = (v) => {
  const s = String(v || '').trim()
  if (!s) return ''
  const iso = s.match(/^PT(\d+)H(\d+)M(\d+)/i)
  if (iso) return [iso[1], iso[2], iso[3]].map((x) => x.padStart(2, '0')).join(':')
  const digits = s.replace(/\D/g, '')
  if (digits.length === 6) return `${digits.slice(0, 2)}:${digits.slice(2, 4)}:${digits.slice(4, 6)}`
  return s
}

// $metadata of ZSB_TRACKING, read once: { ZP_TRACKING_HEAD: [{ name, type }], ... }
let metadataPromise = null
function loadTrackingMetadata() {
  if (!metadataPromise) {
    metadataPromise = fetch(`${SRV}/$metadata`, { headers: { Loginid: authConfig.loginId, Logintype: authConfig.loginType }, credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`$metadata ${res.status}`)
        const xml = new DOMParser().parseFromString(await res.text(), 'application/xml')
        const out = {}
        for (const et of Array.from(xml.getElementsByTagName('EntityType'))) {
          const name = String(et.getAttribute('Name') || '').replace(/Type$/, '')
          out[name] = Array.from(et.getElementsByTagName('Property')).map((p) => ({
            name: p.getAttribute('Name'),
            type: p.getAttribute('Type'),
          }))
        }
        return out
      })
      .catch((err) => {
        metadataPromise = null // try again next time
        throw err
      })
  }
  return metadataPromise
}

const findField = (props = [], names) => props.find((p) => names.includes(norm(p.name))) || null

// Date "YYYY-MM-DD" / time "HH:MM[:SS]" -> the format the OData property type expects
const toODataDate = (ymd, type) => {
  const [y, m, d] = String(ymd).split('-').map((x) => parseInt(x, 10))
  if (type === 'Edm.DateTime') return `/Date(${Date.UTC(y, m - 1, d)})/`
  if (type === 'Edm.DateTimeOffset') return new Date(Date.UTC(y, m - 1, d)).toISOString()
  return `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}` // Edm.String (DATS)
}
const toODataTime = (hms, type) => {
  const [h = '0', mi = '0', se = '0'] = String(hms).split(':')
  const p = (x) => String(parseInt(x, 10) || 0).padStart(2, '0')
  if (type === 'Edm.Time') return `PT${p(h)}H${p(mi)}M${p(se)}S`
  return `${p(h)}${p(mi)}${p(se)}` // Edm.String (TIMS)
}

// "ASN1, ASN2" + ["IBD1","IBD2"] -> Map(ASN -> IBD), only when the two lists match this tracking's ASNs
const sameAsn = (a, b) => String(a || '').trim().replace(/^0+/, '').toUpperCase() === String(b || '').trim().replace(/^0+/, '').toUpperCase()
function pairIbdsWithAsns(resp, trackingAsns) {
  const lower = {}
  for (const [k, v] of Object.entries(resp || {})) lower[k.toLowerCase()] = v
  let ibds = lower.inbounddeliveries
  if (!Array.isArray(ibds)) ibds = lower.inbounddelivery ? [lower.inbounddelivery] : []
  ibds = ibds.map((x) => String(x || '').trim()).filter(Boolean)
  const respAsns = String(lower.asnnumber || '').split(',').map((x) => x.trim()).filter(Boolean)
  const ours = (trackingAsns || []).map((a) => String(a.asnId || a.AsnNo || '').trim()).filter(Boolean)
  const map = new Map()
  if (!ibds.length) return { ibds, map, matched: false }
  // Pairs by position from the response; every ASN must be one of this tracking's ASNs
  if (respAsns.length === ibds.length && respAsns.every((r) => ours.some((o) => sameAsn(o, r)))) {
    respAsns.forEach((r, i) => map.set(ours.find((o) => sameAsn(o, r)), ibds[i]))
    return { ibds, map, matched: true }
  }
  // Single ASN, single IBD: no doubt which belongs to which
  if (ours.length === 1 && ibds.length === 1) {
    map.set(ours[0], ibds[0])
    return { ibds, map, matched: true }
  }
  return { ibds, map, matched: false }
}

// Tracking year from ZP_TRACKING_HEAD-Trackingyear; older rows without it fall back to the creation year
const trackingYearOf = (d) => {
  const y = String(d?.Trackingyear || '').trim()
  if (y) return y
  const ms = String(d?.CreatedAt || '').match(/\/Date\((\d+)/)
  return ms ? String(new Date(parseInt(ms[1], 10)).getFullYear()) : ''
}

const buildTimelineFromHead = (head) => {
  const status = String(head.Status || '').toLowerCase()
  const createdDate = head.CreatedAt || head.CreatedDate || ''
  
  // Gate steps come from the X flags the Gate In / Gate Out and Goods Receipt apps set on
  // ZP_TRACKING_HEAD (Gatereporting, Gateentry, Goodsreceived, Gateout); status text only as fallback.
  const f = {
    rep: isX(head.Gatereporting),
    ent: isX(head.Gateentry),
    gr: isX(head.Goodsreceived),
    out: isX(head.Gateout),
  }
  const isCompleted = f.out || status.includes('completed')
  const isGoodsReceived = f.gr || isCompleted || status.includes('received')
  const isGateEntry = f.ent || isGoodsReceived || status.includes('reached') || status.includes('gate entry')
  const isGateReporting = f.rep || isGateEntry || status.includes('gate reported') || status.includes('reporting')
  const isShipped = isGateReporting || status.includes('transit') || status.includes('shipped') || !!String(head.IBDnumber || '').trim()

  return [
    { key: 'created', label: 'Created', completed: true, timestamp: fromSapDateDisplay(createdDate) },
    { key: 'shipped', label: 'Shipped', completed: isShipped, timestamp: isShipped ? (fromSapDateDisplay(pickProp(head, SHIP_DATE_NAMES)) || null) : null },
    { key: 'gate_reporting', label: 'Gate Reporting', completed: isGateReporting, timestamp: null },
    { key: 'gate_entry', label: 'Gate Entry (IN)', completed: isGateEntry, timestamp: null },
    { key: 'goods_received', label: 'Goods Received', completed: isGoodsReceived, timestamp: null },
    { key: 'completed', label: 'Completed', completed: isCompleted, timestamp: null },
  ]
}

const mapHeadItem = (d) => {
  const rawId = String(d.TrackingId || '').trim()
  const year = trackingYearOf(d)
  const trackId = rawId ? (year ? `${rawId}/${year}` : rawId) : ''
  const status = String(d.Status || '').trim() // shown exactly as SAP returns it (blank stays blank)
  const statusColor = resolveStatusColor(status)

  return {
    id: trackId,
    trackingNo: rawId,
    year,
    companyCode: d.CompanyCode || '',
    companyCodeDesc: d.CompanyCode || '',
    supplier: d.Supplier || '',
    supplierName: d.SupplierName || '',
    supplierLocation: d.SupplierLocation || '',
    transportMode: d.TransportMode || 'By Road',
    transportationMode: d.TransportMode || 'By Road',
    date: fromSapDateDisplay(d.CreatedAt || d.EwayBillDate) || '',
    rawDate: d.CreatedAt || d.CreatedDate || d.EwayBillDate || '',
    plant: d.Plant || '',
    plantName: d.PlantName || '',
    status: status,
    statusColor: statusColor,
    transporter: d.TransporterName || '',
    driverName: d.DriverName || '',
    contact: d.ContactNumber || '',
    vehicleNo: d.VehicleRegNo || '',
    vehicleRegNo: d.VehicleRegNo || '',
    // Saved by the Shipment Details popup (Start Shipment); blank until the shipment is started
    estimatedArrival: fromSapDateDisplay(pickProp(d, ETA_NAMES)) || '',
    etaDate: fromSapDateDisplay(pickProp(d, ETA_NAMES)) || '',
    shipDate: fromSapDateDisplay(pickProp(d, SHIP_DATE_NAMES)) || '',
    shipTime: fromSapTimeDisplay(pickProp(d, SHIP_TIME_NAMES)) || '',
    ewayBillNo: d.EwayBillNo || '',
    ewayBillDate: fromSapDateDisplay(d.EwayBillDate) || '',
    pollutionCertificateApplicable: d.PollutionCertFlag ? 'Yes' : 'No',
    safetyEquipments: d.SafetyEquipmentFlag ? 'Yes' : 'No',
    safetyGuardForMaterial: d.SafetyGuardFlag ? 'Yes' : 'No',
    totalAsnAmount: parseFloat(d.TotalAsnAmount || '0.00'), // replaced by Σ ZP_TRACKING_ASN-Asnamount in getTracking
    ibdNumber: d.IBDnumber || d.IbdNumber || d.IBDNumber || d.ibdNumber || '',
    timeline: buildTimelineFromHead(d),
    // Raw values for the Print challan (formatted in generateShipmentNote.js)
    createdAtRaw: d.CreatedAt || '',
    shipDateRaw: pickProp(d, SHIP_DATE_NAMES) || '',
    shipTimeRaw: pickProp(d, SHIP_TIME_NAMES) || '',
    etaRaw: pickProp(d, ETA_NAMES) || '',
    supplierAddress: d.SupplierLocation || '',
    // Not in ZSB_TRACKING yet (asked from backend); picked up automatically once a field with one of these names exists
    reportGateNo: String(pickProp(d, GATE_NO_NAMES) || '').trim(),
    unloadingPoint: String(pickProp(d, UNLOADING_POINT_NAMES) || '').trim(),
    // Head cancelled even if the status text was changed later
    isCancelled: !!(d.CancelledAt || String(d.CancelledBy || '').trim()),
    asns: [],
  }
}

async function odata(path) {
  const res = await fetch(`${SRV}${path}`, {
    headers: {
      Accept: 'application/json',
      Loginid: authConfig.loginId,
      Logintype: authConfig.loginType,
    },
    credentials: 'include',
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`OData GET ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

async function fetchCsrfToken() {
  try {
    const res = await fetch(`${SRV}/`, {
      headers: {
        'X-CSRF-Token': 'Fetch',
        Loginid: authConfig.loginId,
        Logintype: authConfig.loginType,
      },
      credentials: 'include',
    })
    return res.headers.get('x-csrf-token') || ''
  } catch {
    return ''
  }
}

// Readable message from a SAP OData error body (same helper as Gate In / Gate Out)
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

// MERGE (partial update) with If-Match *, refetch the CSRF token once on 403 (same as Gate In / Gate Out)
async function odataMerge(path, body) {
  const send = async (token) =>
    fetch(`${SRV}${path}`, {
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

  let res = await send(await fetchCsrfToken())
  if (res.status === 403) res = await send(await fetchCsrfToken())
  if (!res.ok) {
    const t = await res.text().catch(() => '')
    throw new Error(extractSapError(t, 'MERGE', res.status))
  }
  return true
}

// Row addresses of a tracking, exactly as SAP returns them in __metadata.uri
const normAsn = (v) => String(v || '').trim().replace(/^0+/, '').toUpperCase()
const pathFromUri = (uri, entity) => {
  const m = String(uri || '').match(new RegExp(`/(${entity}\\(.*\\))$`))
  return m ? `/${m[1]}` : ''
}
async function rowPathsOfTracking(trackingNo) {
  const out = { head: '', asn: new Map() }
  const id = encodeURIComponent(String(trackingNo).replace(/'/g, "''"))
  try {
    const [h, a] = await Promise.all([
      odata(`/ZP_TRACKING_HEAD?$filter=TrackingId%20eq%20'${id}'`),
      odata(`/ZP_TRACKING_ASN?$filter=TrackingId%20eq%20'${id}'`),
    ])
    out.head = pathFromUri(h.d?.results?.[0]?.__metadata?.uri, 'ZP_TRACKING_HEAD')
    for (const r of a.d?.results || []) {
      const path = pathFromUri(r.__metadata?.uri, 'ZP_TRACKING_ASN')
      if (path && !isX(r.Iscancelled)) out.asn.set(normAsn(r.AsnNo), path)
    }
  } catch (err) {
    console.warn('[GoodsMovement] Could not read row addresses, using built keys:', err.message)
  }
  return out
}

// Field on ZP_TRACKING_ASN that holds an edited invoice number (Edit Details, In Transit).
// Invoice is part of the ZP_PUR_ASN_HEAD key, so it cannot be changed there. Confirm the name with backend.
export const TRACKING_ASN_INVOICE_FIELD = 'Invoice'

// Purchasing document type per PO / scheduling agreement (e.g. ZNB), for the challan's "<type>/<storage loc>" line.
// Interim until backend puts the document type on the ASN: PO header first, then scheduling agreement header.
const SA_ODATA_SRV = '/sap/opu/odata/sap/ZSB_SCHEDULEAGREEMENT'
async function lookupDocTypes(url, keyField, typeField, ids) {
  const out = new Map()
  if (!ids.length) return out
  try {
    const filter = ids.map((id) => `${keyField} eq '${id}'`).join(' or ')
    const res = await fetch(`${url}?$filter=${encodeURIComponent(filter)}&$format=json`, { headers: getHeaders(), credentials: 'include' })
    if (!res.ok) throw new Error(`${res.status}`)
    const data = await res.json()
    for (const r of data.d?.results || []) {
      const id = String(r[keyField] || '').trim()
      const type = String(r[typeField] || '').trim()
      if (id && type && !out.has(id)) out.set(id, type)
    }
  } catch (err) {
    console.warn('[GoodsMovement.getDocTypes] lookup notice:', url, err.message)
  }
  return out
}

export async function getDocTypes(poNumbers = []) {
  const ids = [...new Set(poNumbers.flatMap((p) => String(p || '').split(',')).map((p) => p.trim()).filter(Boolean))]
  const result = await lookupDocTypes(`${ASN_ODATA_SRV}/ZCDS_PURCHASE_HEADER`, 'PurchaseOrder', 'PurchaseOrderType', ids)
  const rest = ids.filter((id) => !result.has(id))
  const sa = await lookupDocTypes(`${SA_ODATA_SRV}/ZCDS_SCHDULEAGR_HEAD`, 'SchedulingAgreement', 'PurchasingDocumentType', rest)
  for (const [k, v] of sa) result.set(k, v)
  return result
}

// Company / supplier info for the page header (same source the ASN app uses)
const _poHeaderCache = new Map()
export async function getPoHeaderInfo(po) {
  const key = String(po || '').trim()
  if (!key) return null
  if (_poHeaderCache.has(key)) return _poHeaderCache.get(key)
  try {
    const res = await fetch(
      `${ASN_ODATA_SRV}/ZCDS_PURCHASE_HEADER?$filter=${encodeURIComponent(`PurchaseOrder eq '${key}'`)}&$format=json`,
      { headers: getHeaders(), credentials: 'include' }
    )
    if (!res.ok) throw new Error(`${res.status}`)
    const row = (await res.json()).d?.results?.[0]
    const info = row ? {
      companyCode: String(row.CompanyCode || '').trim(),
      companyCodeName: String(row.CompanyCodeName || '').trim(),
      supplierCode: String(row.Supplier || '').trim().replace(/^0+/, ''),
      supplierName: String(row.SupplierFullName || row.Supplier || '').trim(),
      supplierLocation: String(row.supplieraddress || row.SupplierAddress || '').trim(),
    } : null
    _poHeaderCache.set(key, info)
    return info
  } catch (err) {
    console.warn('[GoodsMovement] PO header lookup notice:', key, err.message)
    return null // failures are not cached
  }
}

export const goodsMovementApi = {
  async listTrackings({ search = '' } = {}) {
    try {
      const filters = []
      if (search.trim()) {
        const cleanSearch = search.trim().slice(0, 10)
        filters.push(`substringof('${cleanSearch}',TrackingId)`)
      }
      const qs = filters.length ? `?$filter=${filters.map(encodeURIComponent).join('%20and%20')}` : ''
      const data = await odata(`/ZP_TRACKING_HEAD${qs}`)
      
      if (data && data.d) {
        const list = (data.d.results || []).map(mapHeadItem)
        // Always sort latest created tracking numbers on top by default (date first, then SAP sequence number)
        list.sort((a, b) => compareTrackings(a, b, 'latest'))

        return list
      }
    } catch (err) {
      console.warn('[GoodsMovement] Live ZP_TRACKING_HEAD call failed:', err.message)
    }
    return []
  },

  async getTracking(id) {
    const rawTrackNo = id.split('/')[0].trim()
    const trackingNo = rawTrackNo.slice(0, 10)

    try {
      const [headData, asnData] = await Promise.all([
        odata(`/ZP_TRACKING_HEAD?$filter=TrackingId%20eq%20'${encodeURIComponent(trackingNo)}'`),
        odata(`/ZP_TRACKING_ASN?$filter=TrackingId%20eq%20'${encodeURIComponent(trackingNo)}'`),
      ])

      const headResult = headData.d?.results?.[0]
      if (headResult) {
        const item = mapHeadItem(headResult)
        const ibd = headResult.IBDnumber || headResult.IbdNumber || headResult.IBDNumber || headResult.ibdNumber || ''
        item.ibdNumber = ibd
        if (asnData.d?.results && asnData.d.results.length > 0) {
          const asnList = asnData.d.results
          const purMetaMap = new Map()

          try {
            const asnFilter = asnList
              .map(a => `Asnnumber eq '${a.AsnNo}' or Asnnumber eq '${String(a.AsnNo || '').replace(/^0+/, '')}'`)
              .join(' or ')
            const purRes = await fetch(`${ASN_ODATA_SRV}/ZP_PUR_ASN_HEAD?$filter=${encodeURIComponent(asnFilter)}&$format=json`, {
              headers: getHeaders(),
              credentials: 'include',
            })
            if (purRes.ok) {
              const purData = await purRes.json()
              for (const p of (purData.d?.results || [])) {
                const pNum = String(p.Asnnumber || p.Asn_No || p.Asnnum || '').trim()
                if (pNum) {
                  purMetaMap.set(pNum, p)
                  purMetaMap.set(pNum.replace(/^0+/, ''), p)
                  purMetaMap.set(pNum.padStart(10, '0'), p)
                }
              }
            }
          } catch (pErr) {
            console.warn('[GoodsMovement.getTracking] ASN metadata lookup notice:', pErr.message)
          }

          // Total line items per ASN = number of ZP_PUR_ASN_ITEM rows (same as Gate In)
          const itemCountMap = new Map()
          const itemSlocMap = new Map()
          const itemPoMap = new Map()
          try {
            const itemFilter = asnList
              .map(a => `Asnnumber eq '${String(a.AsnNo || '').trim()}'`)
              .join(' or ')
            const itemRes = await fetch(`${ASN_ODATA_SRV}/ZP_PUR_ASN_ITEM?$filter=${encodeURIComponent(itemFilter)}&$format=json`, {
              headers: getHeaders(),
              credentials: 'include',
            })
            if (itemRes.ok) {
              const itemData = await itemRes.json()
              for (const it of (itemData.d?.results || [])) {
                const key = String(it.Asnnumber || '').trim().replace(/^0+/, '')
                if (key) itemCountMap.set(key, (itemCountMap.get(key) || 0) + 1)
                // Purchase order(s) of the ASN's items (challan PO when the ASN head has none)
                const itemPo = String(it.Purchaseorder || '').trim()
                if (key && itemPo) {
                  const poSet = itemPoMap.get(key) || new Set()
                  poSet.add(itemPo)
                  itemPoMap.set(key, poSet)
                }
                // Storage location is on the items; list each distinct one per ASN
                const sloc = String(it.Storageloc || it.StorageLoc || '').trim()
                if (key && sloc) {
                  const set = itemSlocMap.get(key) || new Set()
                  set.add(sloc)
                  itemSlocMap.set(key, set)
                }
              }
            }
          } catch (iErr) {
            console.warn('[GoodsMovement.getTracking] ASN item count notice:', iErr.message)
          }

          item.totalAsnAmount = asnList
            .filter(a => !isX(a.Iscancelled))
            .reduce((sum, a) => {
              const rawAsn = String(a.AsnNo || '').trim()
              const meta = purMetaMap.get(rawAsn) || purMetaMap.get(rawAsn.replace(/^0+/, '')) || {}
              const val = meta.Invoicevalue ?? meta.InvoiceValue
              return sum + (parseFloat(val) || 0)
            }, 0) || item.totalAsnAmount
          item.asns = asnList.map(a => {
            const rawAsn = String(a.AsnNo || '').trim()
            const meta = purMetaMap.get(rawAsn) || purMetaMap.get(rawAsn.replace(/^0+/, '')) || {}
            return {
              asnId: rawAsn,
              asnYear: String(meta.Asnyear || meta.AsnYear || a.Asnyear || a.AsnYear || item.year).trim(),
              isCancelled: a.Iscancelled || '',
              totalLineItems: itemCountMap.get(rawAsn.replace(/^0+/, '')) || '',
              // Each ASN has its own IBD on ZP_TRACKING_ASN; the head IBD only when there is one ASN
              ibdNumber: String(pickProp(a, ASN_IBD_NAMES) || (asnList.length === 1 ? ibd : '') || '').trim(),
              plant: meta.Plant || headResult.Plant || '',
              storageLocation: [...(itemSlocMap.get(rawAsn.replace(/^0+/, '')) || [])].join(', '),
              // Edited invoice (Edit Details) is kept on ZP_TRACKING_ASN; else the ASN's own invoice
              invoiceNumber: String(a[TRACKING_ASN_INVOICE_FIELD] || '').trim() || meta.Invoice || meta.InvoiceNo || meta.Invoice_Num || '',
              invoiceAmount: meta.Invoiceamount || meta.InvoiceAmount || '',
              invoiceValue: meta.Invoicevalue || meta.InvoiceValue || '',
              // Supplier / company exactly as stored on the ASN (ZHTTP_SHIPMENT compares them with the ASN)
              supplierCode: String(meta.Suppliercode || '').trim(),
              companyCode: String(meta.Companycode || '').trim(),
              purchaseOrder: String(meta.Purchaseorder || '').trim(),
              invoiceDate: fromSapDateDisplay(meta.Invoicedate || meta.InvoiceDate || headResult.EwayBillDate) || '',
              // Challan only: the ASN's own invoice date (no E-way bill fallback) and PO(s)
              invoiceDateRaw: meta.Invoicedate || meta.InvoiceDate || '',
              poNumber: String(meta.Purchaseorder || '').trim() || [...(itemPoMap.get(rawAsn.replace(/^0+/, '')) || [])].join(', '),
              createdAtRaw: a.CreatedAt || '',
              // Backend fields when they exist on ZP_PUR_ASN_HEAD (gate no / unloading point / document type)
              reportGateNo: String(pickProp(meta, GATE_NO_NAMES) || '').trim(),
              unloadingPoint: String(pickProp(meta, UNLOADING_POINT_NAMES) || '').trim(),
              docType: String(pickProp(meta, DOC_TYPE_NAMES) || '').trim(),
            }
          })
          // Old heads have no CreatedAt: use the earliest ZP_TRACKING_ASN.CreatedAt (same as the ASN app)
          if (!item.createdAtRaw) {
            const ms = asnList
              .map((a) => sapMs(a.CreatedAt))
              .filter((n) => n > 0)
            if (ms.length) item.createdAtRaw = `/Date(${Math.min(...ms)})/`
          }
        }
        // Header strip: PO header first, tracking head as fallback. DISPLAY-ONLY fields,
          // so the raw companyCode / supplierName / supplierLocation that go to ZHTTP_SHIPMENT
          // and the challan stay untouched.
          const firstPo = (item.asns || [])
            .map((a) => a.purchaseOrder || String(a.poNumber || '').split(',')[0].trim())
            .find(Boolean)
          const po = await getPoHeaderInfo(firstPo)

          const code = po?.companyCode || item.companyCode
          const codeName = po?.companyCodeName || ''
          item.headerCompany = `${code}${codeName ? ` (${codeName})` : ''}`

          const sName = po?.supplierName || item.supplierName
          const sCode = po?.supplierCode || String(item.supplier || '').replace(/^0+/, '')
          item.headerSupplier = sName
            ? `${sName}${sCode && !sName.includes(sCode) ? ` (${sCode})` : ''}`
            : sCode
          item.headerLocation = po?.supplierLocation || item.supplierLocation || ''
        return item
      }
    } catch (err) {
      console.warn('[GoodsMovement.getTracking] Live fetch failed:', err.message)
    }
    return null
  },

  /**
   * Edit Details (In Transit only): saves the vehicle number on ZP_TRACKING_HEAD (invoice edit hidden for now; was: the invoice
   * number of the picked ASN on ZP_TRACKING_ASN). Only changed values are sent (MERGE, If-Match *).
   */
  async updateTransitDetails(tracking, asnNo, { vehicleNumber, invoiceNumber }, original = {}) {
    const rawTrackNo = String(tracking.id || tracking.trackingNo || '').split('/')[0].trim().slice(0, 10)
    const vehicle = String(vehicleNumber || '').trim()
    // const invoice = String(invoiceNumber || '').trim()
    const vehicleChanged = vehicle !== String(original.vehicleNumber || '').trim()
    // Invoice edit hidden for now (Nidhi, 8 Dec)
    // const invoiceChanged = invoice !== String(original.invoiceNumber || '').trim()
    const invoiceChanged = false

    if (!rawTrackNo) throw new Error('Tracking number is missing.')
    if (!asnNo) throw new Error('Select an ASN first.')
    if (!vehicleChanged && !invoiceChanged) return { changed: false }

    if (vehicleChanged) {
      try {
        await odataMerge(`/ZP_TRACKING_HEAD('${encodeURIComponent(rawTrackNo)}')`, { VehicleRegNo: vehicle })
      } catch (err) {
        throw new Error(`Vehicle number could not be saved: ${err.message}`)
      }
    }

    // Invoice edit hidden for now (Nidhi, 8 Dec): not sent to SAP.
    // if (invoiceChanged) {
    //   const cleanAsn = formatAsnForSap(asnNo)
    //   try {
    //     await odataMerge(
    //       `/ZP_TRACKING_ASN(TrackingId='${encodeURIComponent(rawTrackNo)}',AsnNo='${encodeURIComponent(cleanAsn)}')`,
    //       { [TRACKING_ASN_INVOICE_FIELD]: invoice }
    //     )
    //   } catch (err) {
    //     throw new Error(
    //       `${vehicleChanged ? 'Vehicle number was saved, but the invoice' : 'Invoice'} number could not be saved: ${err.message}`
    //     )
    //   }
    // }

    return { changed: true }
  },

  /**
   * Cancel tracking: updates ZP_TRACKING_HEAD with Status='Cancelled', CancelledBy, CancelledAt
   * and updates each associated ASN in ZP_TRACKING_ASN with Iscancelled='X'
   */
  async cancelTracking(trackingId, asns = []) {
    const rawTrackNo = trackingId.split('/')[0].trim().slice(0, 10)
    try {
      const token = await fetchCsrfToken()
      // 1. Update Status on ZP_TRACKING_HEAD
      await fetch(`${SRV}/ZP_TRACKING_HEAD('${encodeURIComponent(rawTrackNo)}')`, {
        method: 'PATCH',
        headers: {
          ...getHeaders(),
          'Content-Type': 'application/json',
          'X-CSRF-Token': token,
        },
        credentials: 'include',
        body: JSON.stringify({
          Status: 'Cancelled',
          CancelledBy: authConfig.loginId || '',
        }),
      }).catch(async () => {
        return fetch(`${SRV}/ZP_TRACKING_HEAD('${encodeURIComponent(rawTrackNo)}')`, {
          method: 'MERGE',
          headers: {
            ...getHeaders(),
            'Content-Type': 'application/json',
            'X-CSRF-Token': token,
          },
          credentials: 'include',
          body: JSON.stringify({
            Status: 'Cancelled',
            CancelledBy: authConfig.loginId || '',
          }),
        })
      })

      // 2. Update each linked ASN with Iscancelled = 'X'
      for (const asn of asns) {
        const rawAsnId = asn.asnId || asn.AsnNo || asn.asn_no || asn
        const cleanAsn = formatAsnForSap(rawAsnId)
        await fetch(`${SRV}/ZP_TRACKING_ASN(TrackingId='${encodeURIComponent(rawTrackNo)}',AsnNo='${encodeURIComponent(cleanAsn)}')`, {
          method: 'PATCH',
          headers: {
            ...getHeaders(),
            'Content-Type': 'application/json',
            'X-CSRF-Token': token,
          },
          credentials: 'include',
          body: JSON.stringify({
            Iscancelled: 'X',
          }),
        }).catch(async () => {
          return fetch(`${SRV}/ZP_TRACKING_ASN(TrackingId='${encodeURIComponent(rawTrackNo)}',AsnNo='${encodeURIComponent(cleanAsn)}')`, {
            method: 'MERGE',
            headers: {
              ...getHeaders(),
              'Content-Type': 'application/json',
              'X-CSRF-Token': token,
            },
            credentials: 'include',
            body: JSON.stringify({
              Iscancelled: 'X',
            }),
          })
        }).catch((e) => console.warn('Cancel ASN warning:', e))
      }

      return { success: true, message: `Tracking ${rawTrackNo} cancelled successfully` }
    } catch (err) {
      console.warn('[GoodsMovement.cancelTracking] Live cancel failed:', err.message)
      throw err
    }
  },

  /**
   * Start Shipment (Shipment Details popup: date, time, ETA):
   * 1. Check that ZP_TRACKING_HEAD has the ship date / ship time / ETA fields (before anything is created)
   * 2. POST ZHTTP_SHIPMENT type 'S' -> one inbound delivery (IBD) per ASN
   * 3. MERGE ZP_TRACKING_HEAD: Status 'In Transit', first IBD, ship date, ship time, ETA
   * 4. MERGE ZP_TRACKING_ASN: each ASN's own IBD
   * If 3/4 fail after SAP created the IBDs, the error carries `pendingUpdate` so only the
   * table writes are repeated (retryShipmentUpdate), never ZHTTP_SHIPMENT.
   */
  async startShipment(tracking, { date, time, eta } = {}) {
    const rawTrackNo = String(tracking.id || tracking.trackingNo || '').split('/')[0].trim().slice(0, 10)
    const trackingYear = String(tracking.year || String(tracking.id || '').split('/')[1] || '').trim()
    if (!rawTrackNo) throw new Error('Tracking number is missing.')
    if (!date || !time || !eta) throw new Error('Date, Time and ETA (Delivery Date) are required.')
    if (eta < date) throw new Error('ETA (Delivery Date) cannot be before the shipment date.')

    // 1. Fields on ZP_TRACKING_HEAD / ZP_TRACKING_ASN (from $metadata)
    let meta
    try {
      meta = await loadTrackingMetadata()
    } catch (err) {
      throw new Error(`Could not read the tracking service definition ($metadata): ${err.message}. Nothing was posted.`)
    }
    const headProps = meta.ZP_TRACKING_HEAD || []
    const fShipDate = findField(headProps, SHIP_DATE_NAMES)
    const fShipTime = findField(headProps, SHIP_TIME_NAMES)
    const fEta = findField(headProps, ETA_NAMES)
    const missing = [!fShipDate && 'ship date', !fShipTime && 'ship time', !fEta && 'ETA'].filter(Boolean)
    if (missing.length) {
      throw new Error(`ZP_TRACKING_HEAD has no ${missing.join(', ')} field yet, so the shipment details can't be saved. Nothing was posted.`)
    }
    const fAsnIbd = findField(meta.ZP_TRACKING_ASN || [], ASN_IBD_NAMES)

    // 2. ZHTTP_SHIPMENT
    const primaryAsn = tracking.asns?.[0] || {}
    const isYes = (v) => v === true || String(v || '').trim().toLowerCase() === 'yes' || isX(v)
    const payload = {
      type: 'S',
      Type: 'S',
      head: {
        TrackingId: rawTrackNo,
        Trackingyear: trackingYear,
        CompanyCode: primaryAsn.companyCode || tracking.companyCode || '',
        // Sent empty, as before: when filled, ZHTTP_SHIPMENT compares the ASN's supplier (18300096) with
        // its own padded value (0018300096) and rejects the shipment. Backend to compare without leading zeros.
        Supplier: '',
        SupplierName: tracking.supplierName || '',
        SupplierLocation: tracking.supplierLocation || '',
        TransportMode: tracking.transportMode || '',
        EwayBillNo: tracking.ewayBillNo || '',
        EwayBillDate: toSapDate(tracking.ewayBillDate),
        TransporterName: tracking.transporter || '',
        DriverName: tracking.driverName || '',
        ContactNumber: tracking.contact || '',
        VehicleRegNo: tracking.vehicleRegNo || '',
        PollutionCertFlag: isYes(tracking.pollutionCertificateApplicable),
        SafetyEquipmentFlag: isYes(tracking.safetyEquipments),
        SafetyGuardFlag: isYes(tracking.safetyGuardForMaterial),
        Status: 'In Transit',
      },
      asn: (tracking.asns || []).filter((a) => !isX(a.isCancelled)).map((a) => ({
        Invoice: a.invoiceNumber || '',
        Companycode: a.companyCode || tracking.companyCode || '',
        Suppliercode: '', // empty, as before (see Supplier above)
        Asnnumber: a.asnId || '',
        Purchaseorder: a.purchaseOrder || '',
        Plant: a.plant || '',
        Invoicedate: toSapDate(a.invoiceDate),
        Invoiceamount: String(a.invoiceAmount || '0.00'),
        Invoicevalue: String(a.invoiceValue || a.invoiceAmount || '0.00'),
        Isactive: 'X',
      })),
    }

    console.log('[GoodsMovement.startShipment] Calling ZHTTP_SHIPMENT:', payload)
    let res
    try {
      res = await fetch(HTTP_SHIPMENT_SRV, {
        method: 'POST',
        headers: { ...getHeaders(), 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
    } catch (httpErr) {
      throw new Error(`Shipment service unreachable: ${httpErr.message}`)
    }
    const text = await res.text().catch(() => '')
    let data = {}
    try { data = text ? JSON.parse(text) : {} } catch { data = { message: text } }
    const respData = data.d || data
    console.log('[GoodsMovement.startShipment] Response from SAP:', respData)

    const respType = String(respData.Type || respData.type || respData.TYPE || respData.Status || respData.status || '').trim().toUpperCase()
    if (!res.ok || !(respType === 'S' || respType === 'SUCCESS')) {
      throw new Error(
        respData.message || respData.MESSAGE || respData.error?.message?.value ||
        `Backend rejected start shipment (Type: ${respType || res.status || 'Error'})`
      )
    }

    // IBD per ASN: "asnnumber": "A1, A2" pairs by position with "inbounddeliveries": ["I1", "I2"]
    const { ibds, map: ibdByAsn, matched } = pairIbdsWithAsns(respData, tracking.asns)
    if (!ibds.length) throw new Error(respData.message || 'SAP did not return an inbound delivery number.')

    // 3 + 4. Table writes (repeatable on their own)
    const headUpdate = {
      Status: 'In Transit',
      IBDnumber: ibds[0],
      [fShipDate.name]: toODataDate(date, fShipDate.type),
      [fShipTime.name]: toODataTime(time, fShipTime.type),
      [fEta.name]: toODataDate(eta, fEta.type),
    }
    // Write to the exact row addresses SAP gives back (__metadata.uri), so a changed key
    // (e.g. a year added to the ZP_TRACKING_ASN key) doesn't break the update
    const paths = await rowPathsOfTracking(rawTrackNo)
    const asnUpdates = fAsnIbd && matched
      ? [...ibdByAsn.entries()].map(([asnNo, ibd]) => ({
          label: `ASN ${asnNo}`,
          path: paths.asn.get(normAsn(asnNo)) ||
            `/ZP_TRACKING_ASN(TrackingId='${encodeURIComponent(rawTrackNo)}',AsnNo='${encodeURIComponent(formatAsnForSap(asnNo))}')`,
          body: { [fAsnIbd.name]: ibd },
        }))
      : []
    const pendingUpdate = {
      trackingId: tracking.id,
      head: {
        label: 'tracking header',
        path: paths.head || `/ZP_TRACKING_HEAD('${encodeURIComponent(rawTrackNo)}')`,
        body: headUpdate,
      },
      asns: asnUpdates,
    }

    const notes = []
    if (!matched && ibds.length > 1) notes.push('The inbound deliveries could not be matched to the ASNs, so they were not saved per ASN.')
    if (matched && !fAsnIbd) notes.push('ZP_TRACKING_ASN has no IBD field yet, so the deliveries were not saved per ASN.')
    const message = [respData.message || `Tracking number ${rawTrackNo}${trackingYear ? `/${trackingYear}` : ''} has been shipped successfully`, ...notes].join(' ')

    try {
      await this.retryShipmentUpdate(pendingUpdate)
    } catch (err) {
      // The shipment itself is started in SAP; only some details weren't saved
      const e = new Error(err.message)
      e.shipmentStarted = true
      e.sapMessage = message
      e.pendingUpdate = { ...pendingUpdate, message }
      throw e
    }

    return {
      success: true,
      trackingNo: rawTrackNo,
      type: respType,
      inboundDelivery: ibds[0],
      inboundDeliveries: ibds,
      ibdByAsn: Object.fromEntries(ibdByAsn),
      message,
    }
  },

  /** Repeats only the table writes of Start Shipment (head first, then each ASN). */
  async retryShipmentUpdate(pending) {
    // Each write is marked done, so a retry repeats only the ones that failed
    for (const u of [pending.head, ...(pending.asns || [])]) {
      if (!u || u.done) continue
      try {
        await odataMerge(u.path, u.body)
        u.done = true
      } catch (err) {
        throw new Error(`${u.label || 'Update'} could not be saved: ${err.message} (${u.path})`)
      }
    }
    return { message: pending.message }
  },
}

export default goodsMovementApi
