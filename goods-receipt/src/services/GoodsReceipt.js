// ═══════════════════════════════════════════════════════════════
// SERVICE MAP (live SAP only, no mock data: backend request, 3 Dec 2026)
// ───────────────────────────────────────────────────────────────
// Goods Receipt works on the ASN NUMBER (Gate In / Gate Out works on the tracking number).
// Data only from ZP_TRACKING_HEAD, ZP_TRACKING_ASN, ZP_PUR_ASN_HEAD, ZP_PUR_ASN_ITEM.
// Same pattern as PO "Create ASN": the ZHTTP handler posts the document and returns its number,
// then WE write it to the Z-tables with OData (team decision B6).
//
//   Load ASN        GET  ZSB_PURCAHSE / ZP_PUR_ASN_HEAD + ZP_PUR_ASN_ITEM ?$filter=Asnnumber eq 'A'
//                   GET  ZSB_TRACKING / ZP_TRACKING_ASN?$filter=AsnNo eq 'A'   (tracking, GRN no.)
//                   GET  ZSB_TRACKING / ZP_TRACKING_HEAD?$filter=TrackingId eq 'N' (gate entry done?)
//   F4              GET  ZSB_TRACKING / ZF4_ASN_GATEIN (ASNs with Gate In = X) → hide ASNs with GRN
//   Post GR         POST ZHTTP_GOODSRECEIPT { head, items[] } → GRN number + year
//                   MERGE ZP_TRACKING_ASN(TrackingId,AsnNo) { Goodsreceiptnumber, Goodsreceiptyear }
//                   MERGE ZP_TRACKING_HEAD('N') { Goodsreceived: 'X', Status: 'Goods Received' }
//                         once every ASN of the tracking has its GRN (one GR per ASN, B5)
//
// No sap-client in any URL: the Supplier-Portal destination decides the client (B2).
// ═══════════════════════════════════════════════════════════════

const TRACKING_SRV = '/sap/opu/odata/sap/ZSB_TRACKING'
const ASN_SRV = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const HTTP_GOODSRECEIPT_SRV = '/sap/bc/http/sap/ZHTTP_GOODSRECEIPT'

const SESSION_EXPIRED = 'Your SAP session has expired. Please reload the page to sign in again.'

export const authConfig = { loginId: '', loginType: '', userName: '' }

// Status texts written to ZP_TRACKING_HEAD-Status (confirmed by backend, B15)
export const STATUS = {
  GOODS_RECEIVED: 'Goods Received',
}

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════
const str = (v) => String(v ?? '').trim()
const num = (v) => parseFloat(String(v ?? '0').replace(/,/g, '').trim()) || 0
const isFlag = (v) => ['X', 'Y', 'YES', 'TRUE', '1'].includes(str(v).toUpperCase())
const pad = (n, l = 2) => String(n).padStart(l, '0')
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

// The ASN is sent to SAP exactly as typed or picked in F4 (e.g. "ASN1000000115").
// Only a trailing "/YYYY" is read as the (optional) year. No format check.
export const parseAsnInput = (input) => {
  const raw = str(input)
  if (!raw) return { error: 'Please enter an ASN number.' }
  const m = raw.match(/^(.*?)\s*\/\s*(\d{4})$/)
  return m ? { asnNo: str(m[1]), year: m[2] } : { asnNo: raw, year: '' }
}

const sameNo = (a, b) => str(a).replace(/^0+/, '') === str(b).replace(/^0+/, '')
const stripZeros = (v) => str(v).replace(/^0+/, '') || str(v)

// OData $filter / key literal: double single quotes
const q = (v) => String(v ?? '').replace(/'/g, "''")
const keyOf = (v) => encodeURIComponent(q(v))
const fix = (v, d) => num(v).toFixed(d)

// ═══════════════════════════════════════════════════════════════
// MAPPERS (raw SAP → UI)
// ═══════════════════════════════════════════════════════════════
const mapAsnItem = (raw) => ({
  asnNum: str(raw.Asnnumber),
  item: str(raw.Asnitem),
  poItem: str(raw.Poitem),
  material: str(raw.Material),
  materialDesc: str(raw.Materialname),
  asnQty: num(raw.Asnavlqty),
  unit: str(raw.Unit),
  netPrice: num(raw.Netprice),
  currency: str(raw.Currency) || 'INR',
  hsnCode: str(raw.HSNCode || raw.Hsncode || raw.HsnCode || raw.CommodityCode),
  storageBin: str(raw.Storagebin),
  storageLoc: str(raw.Storageloc),
  physicalQty: num(raw.Physicalqty),
  packagingQty: num(raw.Packagingqty),
  grQty: num(raw.Grqty),
  shortQty: num(raw.Shortqty),
})

// ASN year: no year is stored anywhere yet (B4). Empty until the backend adds Asnyear;
// never guessed from the current date.
const asnYearOf = (raw, link) => str(link?.Asnyear || raw?.Asnyear)
const asnIdOf = (no, year) => (year ? `${no}/${year}` : no)

// Ship date saved by Goods Movement Start Shipment (Shipdate; name matched case-insensitively)
const shipDateOf = (h) => {
  for (const k of Object.keys(h || {})) {
    if (['shipdate', 'shipmentdate'].includes(k.toLowerCase().replace(/[^a-z0-9]/g, ''))) {
      const v = str(h[k])
      if (v) return v
    }
  }
  return ''
}

const mapAsnHead = (raw, items, head = {}, link = null) => {
  const year = asnYearOf(raw, link)
  const trackingNo = str(link?.TrackingId)
  const trackingYear = str(head.Trackingyear)
  const plant = str(raw.Plant)
  const vendorCode = str(raw.Suppliercode) || str(head.Supplier)
  const vendorName = str(head.SupplierName)
  const asnValue = items.reduce((s, i) => s + i.asnQty * i.netPrice, 0)
  return {
    asnId: asnIdOf(str(raw.Asnnumber), year),
    asnNum: str(raw.Asnnumber),
    asnYear: year,
    purchaseOrder: str(raw.Purchaseorder),
    vendorCode,
    vendorName,
    vendor: vendorName ? `${vendorName}${vendorCode ? ` (${stripZeros(vendorCode)})` : ''}` : stripZeros(vendorCode),
    plant,
    plantDisplay: plant, // no plant name in the four entities (B8)
    invoiceNumber: str(raw.Invoice),
    invoiceDate: fromSapDateDisplay(raw.Invoicedate),
    invoiceAmount: num(raw.Invoiceamount),
    invoiceValue: num(raw.Invoicevalue),
    asnValue,
    asnAmount: num(link?.Asnamount),
    currency: str(raw.Currency) || items[0]?.currency || 'INR',
    taxMismatch: isFlag(raw.Taxmismatch),
    trackingNo,
    trackingYear,
    trackingId: trackingNo ? (trackingYear ? `${trackingNo}/${trackingYear}` : trackingNo) : '',
    onTracking: !!link,
    shipmentDate: fromSapDateDisplay(shipDateOf(head)), // ZP_TRACKING_HEAD ship date (Start Shipment)
    gateEntryDate: '', // no field yet (B8)
    gateEntryDone: isFlag(head.Gateentry),
    gateEntryNo: str(head.Gateentrynumber),
    gateDocNumber: str(head.Goodsmovementnumber),
    gateDocYear: str(head.Goodsmovementyear),
    ibdNumber: str(head.IBDnumber),
    ewayBill: str(head.EwayBillNo),
    personResponsible: '',
    recipient: '',
    cancelled: isFlag(raw.Iscancel),
    grDone: !!str(link?.Goodsreceiptnumber),
    grNumber: str(link?.Goodsreceiptnumber),
    grYear: str(link?.Goodsreceiptyear),
    companyCode: str(head.CompanyCode) || str(raw.Companycode),
    supplierName: str(head.SupplierName),
    supplierLocation: str(head.SupplierLocation),
    items,
    _raw: raw,
    _link: link,
    _head: head,
  }
}

// Business checks before goods receipt can be posted for an ASN
const assertReadyForGr = (asn) => {
  if (asn.cancelled) {
    throw new Error(`ASN ${asn.asnId} is cancelled. Goods Receipt is not possible.`)
  }
  if (!asn.onTracking) {
    throw new Error(`ASN ${asn.asnId} is not linked to any tracking number. Goods Receipt is possible only after gate entry.`)
  }
  if (asn.grDone) {
    throw new Error(`GR already done for ASN ${asn.asnId} against Gate IBD no : ${asn.ibdNumber}`)
  }
  if (!asn.gateEntryDone) {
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
    console.warn('[GoodsReceipt] PO header lookup notice:', key, err.message)
    return null // failures are not cached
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
        ? `SAP rejected the ${what} request: CSRF token check failed on ZHTTP_GOODSRECEIPT (HTTP 403). Nothing was posted.`
        : `SAP refused the ${what} request (HTTP 403 Forbidden on ZHTTP_GOODSRECEIPT). The service is probably not released for the user the portal signs in with. Nothing was posted.`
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

// Full payload for ZHTTP_GOODSRECEIPT (plan section 9.2). Dates YYYYMMDD, quantities 3 decimals.
const buildGrPayload = (asn, receipt, recipient, now) => {
  const raw = asn._raw || {}
  return {
    head: {
      TrackingId: asn.trackingNo,
      Trackingyear: asn.trackingYear,
      AsnNo: asn.asnNum,
      Asnyear: asn.asnYear,
      Asnamount: fix(asn.asnAmount, 2),
      Gateentrynumber: asn.gateEntryNo,
      Goodsmovementnumber: asn.gateDocNumber,
      Goodsmovementyear: asn.gateDocYear,
      IBDnumber: asn.ibdNumber,
      Purchaseorder: asn.purchaseOrder,
      Plant: asn.plant,
      Companycode: str(raw.Companycode),
      Suppliercode: str(raw.Suppliercode),
      Invoice: asn.invoiceNumber,
      Invoicedate: toYmd(raw.Invoicedate),
      EwayBillNo: asn.ewayBill,
      Personresponsible: authConfig.userName || '',
      Recipient: recipient,
      Shortgrn: receipt.isShort ? 'X' : '',
      Goodsreceived: 'X',
      Status: STATUS.GOODS_RECEIVED,
      Postingdate: now.date,
      Createdby: authConfig.loginId,
    },
    items: receipt.lines
      .filter((l) => l.grQty > 0)
      .map((l) => ({
        Asnitem: l.item,
        Poitem: l.poItem,
        Material: l.material,
        Materialname: l.materialDesc,
        Asnqty: fix(l.asnQty, 3),
        Grqty: fix(l.grQty, 3),
        Shortqty: fix(l.shortQty, 3),
        Physicalqty: fix(l.physicalQty, 3),
        Packagingqty: fix(l.packagingQty, 3),
        Unit: l.unit,
        Storageloc: l.storageLoc,
        Storagebin: l.storageBin,
        Hsncode: l.hsnCode,
      })),
  }
}

const trackingAsnPath = (asn) =>
  `/ZP_TRACKING_ASN(TrackingId='${keyOf(asn.trackingNo)}',AsnNo='${keyOf(asn._link.AsnNo)}')`
const trackingHeadUpdate = (asn) => ({
  path: `/ZP_TRACKING_HEAD('${keyOf(asn.trackingNo)}')`,
  body: { Goodsreceived: 'X', Status: STATUS.GOODS_RECEIVED, LastChangedBy: authConfig.loginId },
})

// true when every non-cancelled ASN of the tracking (other than the one just posted) already has a GRN
async function allOtherAsnsReceived(trackingNo, justPostedAsn) {
  const d = await odataGet(TRACKING_SRV, `/ZP_TRACKING_ASN?$filter=TrackingId%20eq%20'${keyOf(trackingNo)}'`)
  return (d.d?.results || [])
    .filter((l) => !isFlag(l.Iscancelled) && !sameNo(l.AsnNo, justPostedAsn))
    .every((l) => !!str(l.Goodsreceiptnumber))
}

// Run the table updates in order; on failure keep the rest for "Retry saving" (no second GR posting)
async function runPending(list, prefix) {
  for (let i = 0; i < list.length; i++) {
    try {
      await odataMerge(TRACKING_SRV, list[i].path, list[i].body)
    } catch (err) {
      const e = new Error(`${prefix}, but saving it to the tracking failed: ${err.message}`)
      e.pending = list.slice(i)
      throw e
    }
  }
}

const api = {
  async getAsn(asnNo, year) {
    const id = keyOf(asnNo)
    const [hRes, iRes, linkRes] = await Promise.all([
      odataGet(ASN_SRV, `/ZP_PUR_ASN_HEAD?$filter=Asnnumber%20eq%20'${id}'`),
      odataGet(ASN_SRV, `/ZP_PUR_ASN_ITEM?$filter=Asnnumber%20eq%20'${id}'`),
      odataGet(TRACKING_SRV, `/ZP_TRACKING_ASN?$filter=AsnNo%20eq%20'${id}'`),
    ])
    // ASN year is matched only when both the typed year and the stored year exist (B4)
    const raw = (hRes.d?.results || []).find((r) => !year || !asnYearOf(r) || asnYearOf(r) === str(year))
    if (!raw) return null

    const link = (linkRes.d?.results || []).find((l) => !isFlag(l.Iscancelled)) || null
    let head = {}
    if (link) {
      const t = await odataGet(TRACKING_SRV, `/ZP_TRACKING_HEAD?$filter=TrackingId%20eq%20'${keyOf(link.TrackingId)}'`)
      head = (t.d?.results || [])[0] || {}
    }
    const items = (iRes.d?.results || [])
      .filter((i) => !isFlag(i.Iscancel) && num(i.Asnavlqty) > 0)
      .map(mapAsnItem)
    const mapped = mapAsnHead(raw, items, head, link)

    // Header strip: PO header first, tracking head as fallback (display-only fields)
    const po = await getPoHeaderInfo(mapped.purchaseOrder)

    const code = po?.companyCode || mapped.companyCode
    const codeName = po?.companyCodeName || ''
    mapped.headerCompany = `${code}${codeName ? ` (${codeName})` : ''}`

    const sName = po?.supplierName || mapped.supplierName
    const sCode = po?.supplierCode || stripZeros(mapped.vendorCode)
    mapped.headerSupplier = sName
      ? `${sName}${sCode && !sName.includes(sCode) ? ` (${sCode})` : ''}`
      : sCode
    mapped.headerLocation = po?.supplierLocation || mapped.supplierLocation || ''

    return mapped
  },

  /**
   * F4 list: ZSB_TRACKING / ZF4_ASN_GATEIN (backend view, only ASNs whose tracking has Gate In = X).
   * Field names are read case-insensitively; ASNs that already have a GRN or are cancelled are hidden.
   */
  async searchAsnsForGr() {
    // 1. ASNs that passed Gate In, straight from the backend F4 entity
    const links = ((await odataGet(TRACKING_SRV, '/ZF4_ASN_GATEIN')).d?.results || [])
      .map((r) => ({
        AsnNo: pick(r, 'AsnNo', 'Asnnumber', 'AsnNumber'),
        TrackingId: pick(r, 'TrackingId', 'Trackingid'),
        Trackingyear: pick(r, 'Trackingyear', 'TrackingYear'),
        Asnyear: pick(r, 'Asnyear', 'AsnYear'),
        Goodsreceiptnumber: pick(r, 'Goodsreceiptnumber', 'GoodsReceiptNumber'),
        Iscancelled: pick(r, 'Iscancelled', 'IsCancelled'),
      }))
      .filter((l) => l.AsnNo && !isFlag(l.Iscancelled) && !l.Goodsreceiptnumber)
    if (!links.length) return []
    const heads = links.map((l) => ({ TrackingId: l.TrackingId, Trackingyear: l.Trackingyear }))
    // 2. ASN header for PO and invoice
    const af = encodeURIComponent(links.map((l) => `Asnnumber eq '${q(str(l.AsnNo))}'`).join(' or '))
    const asnHeads = (await odataGet(ASN_SRV, `/ZP_PUR_ASN_HEAD?$filter=${af}`)).d?.results || []
    return links.map((l) => {
      const h = heads.find((x) => sameNo(x.TrackingId, l.TrackingId)) || {}
      const a = asnHeads.find((x) => sameNo(x.Asnnumber, l.AsnNo)) || {}
      return {
        id: asnIdOf(str(l.AsnNo), asnYearOf(a, l)),
        tracking: [str(h.TrackingId), str(h.Trackingyear)].filter(Boolean).join('/'),
        purchaseOrder: str(a.Purchaseorder),
        invoice: str(a.Invoice),
        vehicle: str(h.VehicleRegNo),
      }
    })
      // Newest ASN first (descending, numeric-aware)
      .sort((x, y) => str(y.id).localeCompare(str(x.id), undefined, { numeric: true, sensitivity: 'base' }))
  },

  async postGoodsReceipt(asn, receipt, recipient) {
    // 1. Entire payload to ZHTTP_GOODSRECEIPT → GRN number + year
    const body = await httpPost(HTTP_GOODSRECEIPT_SRV, buildGrPayload(asn, receipt, recipient, nowSap()), 'Goods Receipt')
    const grNumber = pick(body, 'GOODSRECEIPTNUMBER', 'Goodsreceiptnumber')
    const grYear = pick(body, 'GOODSRECEIPTYEAR', 'Goodsreceiptyear')
    if (!grNumber) throw new Error(pick(body, 'MESSAGE') || 'SAP did not return a GRN number.')
    const message = pick(body, 'MESSAGE') || `Goods Receipt ${grNumber} successfully posted for year ${grYear}`
    const done = { grNumber, grYear, grStatus: STATUS.GOODS_RECEIVED, message }
    const prefix = `GRN ${grNumber} was posted in SAP`

    // 2. We write the GRN to the ASN row of the tracking (B6). The tracking gets Goodsreceived = X
    //    and status Goods Received once every ASN of the truck has its GRN. One GR per ASN; for a
    //    short GR the open quantity is released again for ASN creation in PO / SR by the backend (B5).
    const pending = [{ path: trackingAsnPath(asn), body: { Goodsreceiptnumber: grNumber, Goodsreceiptyear: grYear } }]
    try {
      if (await allOtherAsnsReceived(asn.trackingNo, asn._link.AsnNo)) pending.push(trackingHeadUpdate(asn))
    } catch (err) {
      const e = new Error(`${prefix}, but the tracking could not be read: ${err.message}`)
      Object.assign(e, { pending, recheckTracking: true, done })
      throw e
    }
    try {
      await runPending(pending, prefix)
    } catch (e) {
      e.done = done
      throw e
    }
    return done
  },

  async retryPending(err, asn) {
    let list = err.pending || []
    if (err.recheckTracking && (await allOtherAsnsReceived(asn.trackingNo, asn._link.AsnNo))) {
      list = [...list, trackingHeadUpdate(asn)]
    }
    try {
      await runPending(list, `GRN ${err.done?.grNumber || ''} was posted in SAP`)
    } catch (e) {
      e.done = err.done
      throw e
    }
    return err.done
  },
}

// ═══════════════════════════════════════════════════════════════
// PUBLIC API (used by pages/GoodsReceipt.jsx)
// ═══════════════════════════════════════════════════════════════
export const goodsReceiptApi = {
  /** Load an ASN by "Number/Year" (year optional). Throws a user-readable error when GR is not possible. */
  async getAsn(input) {
    const parsed = parseAsnInput(input)
    if (parsed.error) throw new Error(parsed.error)
    const asn = await api.getAsn(parsed.asnNo, parsed.year)
    if (!asn) {
      const typed = parsed.year ? `${parsed.asnNo}/${parsed.year}` : parsed.asnNo
      throw new Error(`ASN number ${typed} does not exist.`)
    }
    assertReadyForGr(asn)
    return asn
  },

  /** F4 value help on the "Enter ASN Number" popup. */
  async searchAsnsForGr() {
    return api.searchAsnsForGr()
  },

  /**
   * Storage locations for the S.Loc. dropdown. No backend entity yet (B9): the page offers
   * the item's own storage location from ZP_PUR_ASN_ITEM. No sample list.
   */
  async getStorageLocations() {
    return []
  },

  /**
   * Post Goods Receipt: ZHTTP_GOODSRECEIPT, then the GRN on ZP_TRACKING_ASN and, for the
   * last ASN of the truck, the tracking flag + status. receipt = result of validateReceipt()
   */
  async postGoodsReceipt(asn, receipt, recipient = '') {
    if (!receipt || receipt.error) throw new Error(receipt?.error || 'Nothing to post.')
    if (asn.grDone) throw new Error(`GR already done for ASN ${asn.asnId} against Gate IBD no : ${asn.ibdNumber}`)
    return api.postGoodsReceipt(asn, receipt, str(recipient))
  },

  /** Repeat only the table updates after a GR whose SAP document already exists (err from postGoodsReceipt). */
  async retryPending(err, asn) {
    return api.retryPending(err, asn)
  },
}

export default goodsReceiptApi
