import { USE_MOCK } from '../config/app.js'
import {
  TRACKING_HEAD as MOCK_TRACKING_HEAD,
  TRACKING_ASN as MOCK_TRACKING_ASN,
  ASN_HEAD as MOCK_ASN_HEAD,
  ASN_ITEM as MOCK_ASN_ITEM,
  STORAGE_LOC as MOCK_STORAGE_LOC,
  NUMBER_RANGES as MOCK_NUMBER_RANGES,
} from '../data/mockData.js'

// ═══════════════════════════════════════════════════════════════
// SERVICE MAP
// ───────────────────────────────────────────────────────────────
// Goods Receipt works on the ASN NUMBER (Gate In / Gate Out works on the tracking number).
//
//   Load ASN        GET  ZSB_PURCAHSE / ZP_PUR_ASN_HEAD?$filter=Asnnumber eq 'A'
//                   GET  ZSB_PURCAHSE / ZP_PUR_ASN_ITEM?$filter=Asnnumber eq 'A'
//                   GET  ZSB_TRACKING / ZP_TRACKING_HEAD?$filter=TrackingId eq 'N'   (shipment + gate entry dates)
//                   → GR is possible only after Gate In (gate entry number on the ASN header)
//                   → GR already posted for the ASN against the same IBD = error
//   S.Loc. help     GET  ZSB_PURCAHSE / ZP_STORAGE_LOC?$filter=Plant eq 'P'
//   Post GR         POST ZHTTP_GOODS_RECEIPT  { Type: 'GR', head, items[] }
//                   → returns material document (movement type 105) + year
//                   MERGE ZP_PUR_ASN_HEAD(…)     { Grflag: 'X', Grstatus, Matdoc105, Matdoc105year, Grdate, Recipient }
//                   MERGE ZP_TRACKING_HEAD('N')  { Status: 'Goods Received' | 'Partially Received', GrOn, GrAt }
//                   → partial receipt is allowed; the short supply quantity stays open on the ASN
//
// The Goods Receipt services are NOT available yet. Until then the app runs on
// src/data/mockData.js (USE_MOCK / VITE_USE_MOCK). The entity, handler and field
// names of the GR fields below are placeholders: once the services arrive,
// adjust the constants + the raw field names in mapAsnHead / mapAsnItem and the
// payloads in liveApi. The page does not need to change.
// ═══════════════════════════════════════════════════════════════

const TRACKING_SRV = '/sap/opu/odata/sap/ZSB_TRACKING'
const ASN_SRV = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const HTTP_GOODS_RECEIPT_SRV = '/sap/bc/http/sap/ZHTTP_GOODS_RECEIPT?sap-client=080'

export const authConfig = { loginId: '', loginType: '' }

// Status texts written to ZP_TRACKING_HEAD-Status / ZP_PUR_ASN_HEAD-Grstatus
export const STATUS = {
  GATE_ENTRY: 'Gate Entry',
  PARTIALLY_RECEIVED: 'Partially Received',
  GOODS_RECEIVED: 'Goods Received',
}

export const MOVEMENT_TYPE_GR = '105'

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════
const str = (v) => String(v ?? '').trim()
const num = (v) => parseFloat(String(v ?? '0').replace(/,/g, '').trim()) || 0
const isFlag = (v) => ['X', 'Y', 'YES', 'TRUE', '1'].includes(str(v).toUpperCase())
const pad = (n, l = 2) => String(n).padStart(l, '0')
const hasDate = (d) => !!str(d) && str(d) !== '00000000'
const round3 = (v) => Math.round(Number(v || 0) * 1000) / 1000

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

// "Dec 02, 2026 / 14:00:32"
const formatDateTime = (sapDate, sapTime) => {
  if (!hasDate(sapDate)) return ''
  const date = fromSapDateDisplay(sapDate)
  const t = str(sapTime).replace(/:/g, '')
  if (!t || t === '000000' || t.length < 6) return date
  return `${date} / ${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}`
}

// Accepts "2600000265/2026", "2600000265 / 2026" or just "2600000265" (current year)
export const parseAsnInput = (input) => {
  const raw = str(input)
  if (!raw) return { error: 'Please enter an ASN number.' }
  const [noPart, yearPart] = raw.split('/').map((p) => str(p))
  const asnNo = noPart.replace(/\s+/g, '')
  const year = yearPart || String(new Date().getFullYear())
  if (!/^\d{1,10}$/.test(asnNo)) {
    return { error: 'ASN number must be numeric (max 10 digits). Format: Number/Year, e.g. 2600000265/2026' }
  }
  if (!/^\d{4}$/.test(year)) {
    return { error: 'Year must have 4 digits. Format: Number/Year, e.g. 2600000265/2026' }
  }
  return { asnNo, year }
}

const sameNo = (a, b) => str(a).replace(/^0+/, '') === str(b).replace(/^0+/, '')
const stripZeros = (v) => str(v).replace(/^0+/, '') || str(v)

// ═══════════════════════════════════════════════════════════════
// MAPPERS (raw SAP → UI). Used for mock and live data alike.
// ═══════════════════════════════════════════════════════════════
const mapAsnItem = (raw) => ({
  asnNum: str(raw.Asnnumber),
  item: str(raw.Asnitem),
  poItem: str(raw.Poitem),
  material: str(raw.Material),
  materialDesc: str(raw.Materialname),
  asnQty: num(raw.Asnavlqty),
  unit: str(raw.Unit) || 'NOS',
  netPrice: num(raw.Netprice),
  currency: str(raw.Currency) || 'INR',
  hsnCode: str(raw.Hsncode || raw.CommodityCode),
  storageBin: str(raw.Storagebin),
  storageLoc: str(raw.Storageloc),
  physicalQty: num(raw.Physicalqty),
  packagingQty: num(raw.Packagingqty),
  grQty: num(raw.Grqty),
  shortQty: num(raw.Shortqty),
})

const mapAsnHead = (raw, items, trackingHead = {}) => {
  const year = str(raw.Asnyear) || str(trackingHead.Year) || String(new Date().getFullYear())
  const trackingNo = str(raw.Trackingid) || str(trackingHead.TrackingId)
  const plant = str(raw.Plant) || str(trackingHead.Plant)
  const plantName = str(raw.Plantname)
  const vendorCode = str(raw.Suppliercode) || str(trackingHead.Supplier)
  const vendorName = str(raw.Suppliername) || str(trackingHead.SupplierName)
  const asnValue = items.reduce((s, i) => s + i.asnQty * i.netPrice, 0)
  return {
    asnId: `${str(raw.Asnnumber)}/${year}`,
    asnNum: str(raw.Asnnumber),
    asnYear: year,
    purchaseOrder: str(raw.Purchaseorder),
    vendorCode,
    vendorName,
    vendor: vendorName ? `${vendorName}${vendorCode ? ` (${stripZeros(vendorCode)})` : ''}` : stripZeros(vendorCode),
    plant,
    plantDisplay: plantName ? `${plantName} (${plant})` : plant,
    invoiceNumber: str(raw.Invoice),
    invoiceDate: fromSapDateDisplay(raw.Invoicedate),
    invoiceAmount: num(raw.Invoiceamount),
    invoiceValue: num(raw.Invoicevalue) || asnValue,
    asnValue,
    currency: str(raw.Currency) || items[0]?.currency || 'INR',
    taxMismatch: isFlag(raw.Taxmismatch),
    trackingNo,
    trackingYear: str(trackingHead.Year) || year,
    trackingId: trackingNo ? `${trackingNo}/${str(trackingHead.Year) || year}` : '',
    shipmentDate: formatDateTime(trackingHead.ShippedOn, trackingHead.ShippedAt),
    gateEntryDate: formatDateTime(trackingHead.GateInOn, trackingHead.GateInAt),
    gateEntryNo: str(raw.Gateentryno) || str(trackingHead.GateEntryNo),
    ibdNumber: str(raw.Ibdnumber) || str(trackingHead.IBDnumber),
    ewayBill: str(raw.Ewaybillno) || str(trackingHead.EwayBillNo),
    personResponsible: str(raw.Personresp),
    recipient: str(raw.Recipient),
    cancelled: isFlag(raw.Iscancel),
    grDone: isFlag(raw.Grflag) || !!str(raw.Matdoc105),
    grStatus: str(raw.Grstatus),
    grDocNumber: str(raw.Matdoc105),
    grDocYear: str(raw.Matdoc105year),
    companyCode: str(trackingHead.CompanyCode) || str(raw.Companycode),
    supplierName: str(trackingHead.SupplierName) || vendorName,
    supplierLocation: str(trackingHead.SupplierLocation),
    items,
    _raw: raw,
  }
}

// Business checks before goods receipt can be posted for an ASN
const assertReadyForGr = (asn) => {
  if (asn.cancelled) {
    throw new Error(`ASN ${asn.asnId} is cancelled. Goods Receipt is not possible.`)
  }
  if (asn.grDone) {
    throw new Error(`GR already done for ASN ${asn.asnId} against Gate IBD no : ${asn.ibdNumber}`)
  }
  if (!asn.gateEntryNo) {
    throw new Error(`Gate In is not done for ASN ${asn.asnId}. Goods Receipt is possible only after gate entry.`)
  }
  if (!asn.items.length) {
    throw new Error(`No open items found for ASN ${asn.asnId}.`)
  }
}

// ═══════════════════════════════════════════════════════════════
// QUANTITY RULES (single source of truth for the page)
// ═══════════════════════════════════════════════════════════════
export const shortQtyOf = (asnQty, grQty) => round3(num(asnQty) - num(grQty))

/**
 * Check the entered lines before posting.
 * lines: [{ item, material, asnQty, grQty, storageLoc }]
 * Returns { error } or { lines, totalGr, totalShort, shortLines, isShort }.
 */
export const validateReceipt = (asn, lines) => {
  if (!asn) return { error: 'Load an ASN first.' }
  const clean = lines.map((l) => ({ ...l, grQty: round3(num(l.grQty)), shortQty: shortQtyOf(l.asnQty, l.grQty) }))

  for (const l of clean) {
    if (l.grQty < 0) return { error: `GR quantity for item ${stripZeros(l.item)} (${l.material}) cannot be negative.` }
    if (l.grQty > round3(l.asnQty)) {
      return { error: `GR quantity for item ${stripZeros(l.item)} (${l.material}) cannot be more than the ASN quantity ${round3(l.asnQty).toFixed(3)}.` }
    }
    if (l.grQty > 0 && !str(l.storageLoc)) {
      return { error: `Please select the storage location for item ${stripZeros(l.item)} (${l.material}).` }
    }
  }
  const totalGr = round3(clean.reduce((s, l) => s + l.grQty, 0))
  if (totalGr <= 0) return { error: 'Please enter the GR quantity for at least one item.' }

  const shortLines = clean.filter((l) => l.shortQty > 0)
  return {
    lines: clean,
    totalGr,
    totalShort: round3(shortLines.reduce((s, l) => s + l.shortQty, 0)),
    shortLines,
    isShort: shortLines.length > 0,
  }
}

// Tracking status after GR, from the GR state of every ASN on the truck
const trackingStatusAfterGr = (asnStates) =>
  asnStates.length && asnStates.every((s) => s === STATUS.GOODS_RECEIVED)
    ? STATUS.GOODS_RECEIVED
    : STATUS.PARTIALLY_RECEIVED

// ═══════════════════════════════════════════════════════════════
// MOCK BACKEND (in-memory, kept in sessionStorage so a page refresh
// does not lose the demo state)
// ═══════════════════════════════════════════════════════════════
const MOCK_STORE_KEY = 'gr.mockStore.v1'
const mockDelay = (ms = 600) => new Promise((r) => setTimeout(r, ms))

const freshMockStore = () => JSON.parse(JSON.stringify({
  head: MOCK_TRACKING_HEAD,
  trackingAsn: MOCK_TRACKING_ASN,
  asnHead: MOCK_ASN_HEAD,
  asnItem: MOCK_ASN_ITEM,
  storageLoc: MOCK_STORAGE_LOC,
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

const mockFindAsnHead = (asnNo, year) =>
  getMockStore().asnHead.find((a) => sameNo(a.Asnnumber, asnNo) && (!str(a.Asnyear) || str(a.Asnyear) === str(year)))

const mockTrackingFor = (rawAsn) => {
  const store = getMockStore()
  const link = store.trackingAsn.find((t) => sameNo(t.AsnNo, rawAsn.Asnnumber) && !isFlag(t.Iscancelled))
  const trackingId = str(rawAsn.Trackingid) || str(link?.TrackingId)
  return store.head.find((h) => sameNo(h.TrackingId, trackingId)) || {}
}

const mockApi = {
  async getAsn(asnNo, year) {
    await mockDelay(500)
    const store = getMockStore()
    const raw = mockFindAsnHead(asnNo, year)
    if (!raw) return null
    const items = store.asnItem.filter((i) => sameNo(i.Asnnumber, raw.Asnnumber)).map(mapAsnItem)
    return mapAsnHead(raw, items, mockTrackingFor(raw))
  },

  async getStorageLocations(plant) {
    await mockDelay(150)
    return getMockStore().storageLoc
      .filter((s) => !plant || s.Plant === plant)
      .map((s) => ({ code: s.Storageloc, description: s.Description }))
  },

  async postGoodsReceipt(asn, receipt, recipient) {
    await mockDelay(1100)
    const store = getMockStore()
    const raw = mockFindAsnHead(asn.asnNum, asn.asnYear)
    if (!raw) throw new Error('ASN not found.')
    if (isFlag(raw.Grflag) || str(raw.Matdoc105)) {
      throw new Error(`GR already done for ASN ${asn.asnId} against Gate IBD no : ${str(raw.Ibdnumber)}`)
    }

    const matDoc = String(store.numbers.matDoc105++)
    const now = nowSap()
    const matDocYear = now.date.slice(0, 4)
    const grStatus = receipt.isShort ? STATUS.PARTIALLY_RECEIVED : STATUS.GOODS_RECEIVED

    // ASN items: GR / short quantity + storage location
    for (const l of receipt.lines) {
      const it = store.asnItem.find((i) => sameNo(i.Asnnumber, asn.asnNum) && i.Asnitem === l.item)
      if (it) {
        Object.assign(it, {
          Grqty: l.grQty.toFixed(3),
          Shortqty: l.shortQty.toFixed(3),
          Storageloc: l.storageLoc,
        })
      }
    }
    // ASN header
    Object.assign(raw, {
      Grflag: 'X',
      Grstatus: grStatus,
      Matdoc105: matDoc,
      Matdoc105year: matDocYear,
      Grdate: now.date,
      Recipient: recipient,
    })
    // Tracking header status from all ASNs on the truck
    const h = mockTrackingFor(raw)
    if (h.TrackingId) {
      const asnNos = store.trackingAsn.filter((t) => sameNo(t.TrackingId, h.TrackingId) && !isFlag(t.Iscancelled)).map((t) => t.AsnNo)
      const states = asnNos.map((no) => {
        const a = store.asnHead.find((x) => sameNo(x.Asnnumber, no))
        return isFlag(a?.Grflag) ? str(a.Grstatus) : ''
      })
      Object.assign(h, { Status: trackingStatusAfterGr(states), GrOn: now.date, GrAt: now.time })
    }
    saveMockStore()
    return {
      matDoc,
      matDocYear,
      grStatus,
      message: `Goods Receipt ${matDoc} successfully posted for year ${matDocYear}`,
    }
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
  if (!token) console.warn('[GoodsReceipt] No X-CSRF-Token returned — writes may fail with 403')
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
  async getAsn(asnNo, year) {
    const id = encodeURIComponent(asnNo)
    const [hRes, iRes] = await Promise.all([
      odataGet(ASN_SRV, `/ZP_PUR_ASN_HEAD?$filter=Asnnumber%20eq%20'${id}'`),
      odataGet(ASN_SRV, `/ZP_PUR_ASN_ITEM?$filter=Asnnumber%20eq%20'${id}'`),
    ])
    const raw = (hRes.d?.results || []).find((r) => !str(r.Asnyear) || str(r.Asnyear) === str(year))
    if (!raw) return null
    const items = (iRes.d?.results || [])
      .filter((i) => !isFlag(i.Iscancel) && num(i.Asnavlqty) > 0)
      .map(mapAsnItem)

    let trackingHead = {}
    let trackingId = str(raw.Trackingid)
    if (!trackingId) {
      const link = await odataGet(TRACKING_SRV, `/ZP_TRACKING_ASN?$filter=AsnNo%20eq%20'${id}'`)
      trackingId = str((link.d?.results || []).find((l) => !isFlag(l.Iscancelled))?.TrackingId)
    }
    if (trackingId) {
      const t = await odataGet(TRACKING_SRV, `/ZP_TRACKING_HEAD?$filter=TrackingId%20eq%20'${encodeURIComponent(trackingId)}'`)
      trackingHead = (t.d?.results || [])[0] || {}
    }
    return mapAsnHead({ Asnyear: year, ...raw }, items, trackingHead)
  },

  async getStorageLocations(plant) {
    const data = await odataGet(ASN_SRV, `/ZP_STORAGE_LOC?$filter=Plant%20eq%20'${encodeURIComponent(plant)}'`)
    return (data.d?.results || []).map((s) => ({ code: str(s.Storageloc || s.Lgort), description: str(s.Description || s.Lgobe) }))
  },

  async postGoodsReceipt(asn, receipt, recipient) {
    const now = nowSap()
    const grStatus = receipt.isShort ? STATUS.PARTIALLY_RECEIVED : STATUS.GOODS_RECEIVED

    // 1. MIGO goods receipt (movement type 105) against the inbound delivery
    const res = await fetch(HTTP_GOODS_RECEIPT_SRV, {
      method: 'POST',
      headers: { ...getHeaders(), 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        Type: 'GR',
        head: {
          Asnnumber: asn.asnNum,
          Asnyear: asn.asnYear,
          Purchaseorder: asn.purchaseOrder,
          Ibdnumber: asn.ibdNumber,
          Gateentryno: asn.gateEntryNo,
          TrackingId: asn.trackingNo,
          Plant: asn.plant,
          Bwart: MOVEMENT_TYPE_GR,
          Postingdate: now.date,
          Recipient: recipient,
        },
        items: receipt.lines
          .filter((l) => l.grQty > 0)
          .map((l) => ({
            Asnitem: l.item,
            Poitem: l.poItem,
            Material: l.material,
            Grqty: l.grQty.toFixed(3),
            Shortqty: l.shortQty.toFixed(3),
            Unit: l.unit,
            Storageloc: l.storageLoc,
            Storagebin: l.storageBin,
          })),
      }),
    })
    const text = await res.text().catch(() => '')
    if (!res.ok) throw new Error(extractSapError(text, 'POST', res.status))
    let json = {}
    try { json = JSON.parse(text) } catch { /* plain text */ }
    const status = pick(json, 'STATUS', 'Type').toUpperCase()
    if (status && !['S', 'SUCCESS'].includes(status)) {
      throw new Error(pick(json, 'MESSAGE') || 'Goods Receipt failed in SAP.')
    }
    const matDoc = pick(json, 'MBLNR', 'Matdoc105', 'Matdoc')
    const matDocYear = pick(json, 'MJAHR', 'Matdoc105year', 'Matdocyear') || now.date.slice(0, 4)
    if (!matDoc) throw new Error(pick(json, 'MESSAGE') || 'SAP did not return a material document.')

    // 2. ASN header: GR flag + document
    if (asn._raw?.Invoice) {
      await odataMerge(ASN_SRV, `/${asnHeadKey(asn._raw)}`, {
        Grflag: 'X',
        Grstatus: grStatus,
        Matdoc105: matDoc,
        Matdoc105year: matDocYear,
        Grdate: now.date,
        Recipient: recipient,
      })
    }

    // 3. Tracking header status from all ASNs on the truck
    if (asn.trackingNo) {
      const tid = encodeURIComponent(asn.trackingNo)
      const link = await odataGet(TRACKING_SRV, `/ZP_TRACKING_ASN?$filter=TrackingId%20eq%20'${tid}'`)
      const asnNos = (link.d?.results || []).filter((l) => !isFlag(l.Iscancelled)).map((l) => str(l.AsnNo))
      let states = [grStatus]
      if (asnNos.length > 1) {
        const filter = encodeURIComponent(asnNos.map((a) => `Asnnumber eq '${a}'`).join(' or '))
        const heads = (await odataGet(ASN_SRV, `/ZP_PUR_ASN_HEAD?$filter=${filter}`)).d?.results || []
        states = asnNos.map((no) => {
          if (sameNo(no, asn.asnNum)) return grStatus
          const a = heads.find((x) => sameNo(x.Asnnumber, no))
          return isFlag(a?.Grflag) ? str(a.Grstatus) : ''
        })
      }
      await odataMerge(TRACKING_SRV, `/ZP_TRACKING_HEAD('${tid}')`, {
        Status: trackingStatusAfterGr(states),
        GrOn: now.date,
        GrAt: now.time,
      })
    }

    return {
      matDoc,
      matDocYear,
      grStatus,
      message: pick(json, 'MESSAGE') || `Goods Receipt ${matDoc} successfully posted for year ${matDocYear}`,
    }
  },
}

const backend = USE_MOCK ? mockApi : liveApi

// ═══════════════════════════════════════════════════════════════
// PUBLIC API (used by pages/GoodsReceipt.jsx)
// ═══════════════════════════════════════════════════════════════
export const goodsReceiptApi = {
  isMock: USE_MOCK,

  /** Load an ASN by "Number/Year". Throws a user-readable error when GR is not possible. */
  async getAsn(input) {
    const parsed = parseAsnInput(input)
    if (parsed.error) throw new Error(parsed.error)
    const asn = await backend.getAsn(parsed.asnNo, parsed.year)
    if (!asn) throw new Error(`ASN ${str(input)} not found. Please check the number and year.`)
    assertReadyForGr(asn)
    return asn
  },

  /** Storage locations of the plant (value help for S.Loc.). */
  async getStorageLocations(plant) {
    return backend.getStorageLocations(plant)
  },

  /**
   * Post Goods Receipt: material document (mvt 105) against the IBD,
   * updates the ASN header and the tracking status.
   * receipt = result of validateReceipt()
   */
  async postGoodsReceipt(asn, receipt, recipient = '') {
    if (!receipt || receipt.error) throw new Error(receipt?.error || 'Nothing to post.')
    if (asn.grDone) throw new Error(`GR already done for ASN ${asn.asnId} against Gate IBD no : ${asn.ibdNumber}`)
    return backend.postGoodsReceipt(asn, receipt, str(recipient))
  },
}

export default goodsReceiptApi
