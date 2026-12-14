// Live SAP OData Base Service for ZSB_PURCAHSE (CDS Projection entities ZP_PUR_ASN_HEAD and ZP_PUR_ASN_ITEM)
const ODATA_BASE = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const TRACKING_BASE = '/sap/opu/odata/sap/ZSB_TRACKING'
export const authConfig = { loginId: '', loginType: '' }

// In-memory cache to preserve individual unique records and details even when ASN number is blank
const _cachedAsns = new Map()

async function fetchCsrfToken() {
  try {
    const res = await fetch(`${ODATA_BASE}/`, {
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

async function odataGet(path, base = ODATA_BASE) {
  const res = await fetch(`${base}${path}`, {
    headers: {
      Accept: 'application/json',
      Loginid: authConfig.loginId,
      Logintype: authConfig.loginType,
    },
    credentials: 'include',
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${res.statusText}`)
  return res.json()
}

const TRANS_MODE = { '01': 'By Road', '02': 'By Air', '03': 'By Ship', '04': 'By Rail' }
const num = (v) => Number(String(v ?? '').trim() || 0)
const str = (v) => String(v ?? '').trim()

// ASN numbers can be stored with or without leading zeros (ZP_TRACKING_ASN.AsnNo vs
// ZP_PUR_ASN_HEAD.Asnnumber), so compare them with the zeros stripped.
const stripZeros = (v) => str(v).replace(/^0+/, '')
export const sameAsn = (a, b) => !!str(a) && stripZeros(a) === stripZeros(b)

const isX = (v) => str(v).toUpperCase() === 'X'

const unplannedFields = (cost, text) => {
  const amount = (Number(cost) || 0).toFixed(2)
  return {
    Unplannedcost: amount,
    // Unplannedcosttext: str(text) || (Number(cost) ? amount : ''),
  }
}

// All active ASN -> tracking links: Map(ASN number without zeros -> { trackingNo, year })
// A link counts only when its ZP_TRACKING_ASN row is not cancelled AND its tracking head is not Cancelled.
async function getActiveTrackingLinks() {
  try {
    const [linkJson, headJson] = await Promise.all([
      odataGet('/ZP_TRACKING_ASN?$format=json', TRACKING_BASE),
      odataGet('/ZP_TRACKING_HEAD?$format=json', TRACKING_BASE),
    ])
    const heads = new Map()
    for (const h of headJson.d?.results || []) heads.set(stripZeros(h.TrackingId), h)

    const map = new Map()
    for (const l of linkJson.d?.results || []) {
      if (isX(l.Iscancelled)) continue
      const key = stripZeros(l.AsnNo)
      if (!key) continue
      const h = heads.get(stripZeros(l.TrackingId))
      if (!h || /cancel/i.test(str(h.Status))) continue
      map.set(key, { trackingNo: str(l.TrackingId), year: str(h.Trackingyear) })
    }
    return map
  } catch (err) {
    console.warn('[ASN] Could not read tracking links, nothing shown as Tagged:', err.message)
    return new Map()
  }
}

// Same check for ONE ASN (detail, deep link, cancel guard). Returns { trackingNo, year } or null.
// Throws when the tracking service can't be read.
async function getActiveLinkForAsn(asnNum) {
  const alt = stripZeros(asnNum)
  if (!alt) return null
  const f = alt !== str(asnNum) ? `AsnNo eq '${asnNum}' or AsnNo eq '${alt}'` : `AsnNo eq '${asnNum}'`
  const lj = await odataGet(`/ZP_TRACKING_ASN?$filter=${encodeURIComponent(f)}&$format=json`, TRACKING_BASE)
  const rows = (lj.d?.results || []).filter((r) => sameAsn(r.AsnNo, asnNum) && !isX(r.Iscancelled))
  for (const r of rows) {
    const tid = str(r.TrackingId)
    const hj = await odataGet(
      `/ZP_TRACKING_HEAD?$filter=${encodeURIComponent(`TrackingId eq '${tid}'`)}&$format=json`, TRACKING_BASE)
    const h = (hj.d?.results || [])[0]
    if (!h || /cancel/i.test(str(h.Status))) continue
    return { trackingNo: tid, year: str(h.Trackingyear) }
  }
  return null
}

// Escapes a value for an OData key predicate: Key='value' (same helper as the Create ASN post service)
const keyVal = (v) => encodeURIComponent(String(v ?? '').replace(/'/g, "''"))

const _poPlantCache = new Map()

async function getPurchaseOrderPlant(poNo) {
  const po = str(poNo)
  if (!po) return null

  if (_poPlantCache.has(po)) {
    return _poPlantCache.get(po)
  }

  try {
    const filter = encodeURIComponent(`PurchaseOrder eq '${po}'`)

    const json = await odataGet(
      `/ZCDS_PURCHASEITEM?$filter=${filter}&$select=PurchaseOrder,Plant,Plantname&$format=json`
    )

    const results = json.d?.results || []
    const plantMap = new Map()

    results.forEach(row => {
      const plant = str(row.Plant)
      const plantName = str(row.Plantname)

      if (plant || plantName) {
        plantMap.set(plant || plantName, {
          plant,
          plantName: plantName || plant,
        })
      }
    })

    // Don't guess if a PO contains multiple plants
    const plants = [...plantMap.values()]
    const result = plants.length === 1 ? plants[0] : null

    _poPlantCache.set(po, result)
    return result
  } catch (err) {
    console.warn(`[ASN] Could not resolve plant for PO ${po}:`, err)
    return null
  }
}


export function formatSapDate(v) {
  if (!v) return ''
  const s = String(v).trim()

  // Match /Date(1730000000000)/
  const dateMatch = s.match(/\/Date\((\d+)\)\//)
  if (dateMatch) {
    const d = new Date(parseInt(dateMatch[1], 10))
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const year = d.getFullYear()
      return `${day}.${month}.${year}`
    }
  }

  // Match YYYYMMDD
  if (s.length === 8 && /^\d{8}$/.test(s)) {
    return `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)}`
  }

  // Match YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-')
    return `${d}.${m}.${y}`
  }

  return s
}

// '/Date(ms)/', 'YYYYMMDD' or 'YYYY-MM-DD' -> 'YYYY-MM-DD' ('' when empty/invalid)
export function sapDateToIso(v) {
  const t = String(v ?? '').trim()
  const m = /\/Date\((-?\d+)/.exec(t)
  if (m) return new Date(Number(m[1])).toISOString().slice(0, 10)
  if (/^\d{8}$/.test(t) && t !== '00000000') return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  return ''
}

const sapTime = (v) => {
  const s = str(v).padStart(6, '0')
  return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`
}

// CreatedAt can arrive as '/Date(ms)/', ISO string, or packed 'YYYYMMDDHHMMSS[.fff]' (UTC). Returns Date or null.
function parseSapTimestamp(v) {
  const s = String(v ?? '').trim()
  if (!s) return null
  let m = /\/Date\((-?\d+)/.exec(s)
  if (m) return new Date(Number(m[1]))
  m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?$/.exec(s)
  if (m) {
    if (m[1] === '0000') return null
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`)
    return isNaN(d.getTime()) ? null : d
  }
  return null
}

// Displayed in the viewer's local time (IST for Indian users)
function splitSapTimestamp(v) {
  const d = parseSapTimestamp(v)
  if (!d || isNaN(d.getTime())) return { date: '', time: '' }
  const p = (n) => String(n).padStart(2, '0')
  return {
    date: `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`,
    time: `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`,
  }
}

function deriveStatus(d, link) {
  if (
    str(d.Iscancel).toUpperCase() === 'X' ||
    d.Cancel === true ||
    str(d.Cancel).toUpperCase() === 'X'
  ) {
    return { status: 'Cancelled', color: 'red' }
  }

  // Saved as draft from Create ASN (Isdraft = 'X') and not yet confirmed (Issaved empty)
  if (isDraftRow(d)) { return { status: 'Draft ASN', color: 'red' } }

  if (link) return { status: 'Tagged', color: 'orange' }

  if (str(d.Status)) {
    const s = str(d.Status)
    return {
      status: s,
      color: s.toLowerCase() === 'confirmed' ? 'blue' : 'red'
    }
  }

  return { status: 'Confirmed', color: 'green' }
}

// A draft is a head row saved with Isdraft = 'X' whose Issaved flag was never set
function isDraftRow(d) {
  return str(d.Isdraft).toUpperCase() === 'X' && str(d.Issaved).toUpperCase() !== 'X'
}

/**
 * Maps a row from ZP_PUR_ASN_HEAD to the app's internal header model
 */
function mapHeader(d, idx = 0, link = null) {
  const { status, color } = deriveStatus(d, link)
  const rawAsn = str(d.Asnnumber || d.Asn_Num || d.Asn_No || d.ASN)
  const poNo = str(d.Purchaseorder || d.Order_num || d.Po_No || d.PO)
  const invNo = str(d.Invoice || d.Invoice_Num || d.Invoice_No)
  const plant = str(d.Plant || d.PlantCode || d.Werks)
  const plantDesc = str(d.PlantDesc || d.PlantName || d.Name2)
  const supplier = str(d.Suppliercode || d.Supplier || d.Lifnr || d.Vendor_No)
  const supplierName = str(d.SupplierFullName || d.SupplierName || d.Vendor_Name || d.Name1)
  const supplierLocation = str(d.supplieraddress || d.SupplierAddress || d.VendorAddress || d.SupplierLocation || d.Ort01 || d.City)
  const company = str(d.Companycode || d.CompanyCode || d.Bukrs)
  const companyCodeName = str(d.CompanyCodeName || d.CompanycodeName || d.CompanyName || '')
  const invAmount = num(d.Invoiceamount || d.Invoice_Amt || d.TotAmt)
  const invValue = num(d.Invoicevalue)
  const invDate = formatSapDate(d.Invoicedate || d.Invoice_Date)
  const baseDoc = poNo ? `PO: ${poNo}` : str(d.Type_text)

  const resolvedVendor = supplierName
    ? `${supplierName}${supplier && !supplierName.includes(supplier) ? ` (${supplier})` : ''}`
    : (supplier ? `Supplier (${supplier})` : '')

  const resolvedPlantName = plantDesc || (plant ? `Plant (${plant})` : '')

  // Guaranteed 100% unique ID for each item so clicking one never selects all empty items
  const uniqueId = rawAsn
    ? (d.__isDuplicate ? `${rawAsn}__dup_${idx}` : rawAsn)
    : `__NO_ASN_${idx}_${invNo || poNo || idx}`

  // If there is no ASN number, keep it completely blank as requested (do not replace with invoice number)
  const displayTitle = rawAsn
    ? (rawAsn.includes('/') ? rawAsn : `${rawAsn}/${str(d.FisYear || new Date().getFullYear())}`)
    : ''

  return {
    id: uniqueId,
    asnNum: rawAsn,
    displayTitle,
    fisYear: str(d.FisYear || new Date().getFullYear()),
    invoice: invNo,
    companyCode: company,
    companyCodeName,
    supplierCode: supplier,
    supplierName,
    supplierLocation,
    purchaseOrder: poNo,
    amount: invAmount,
    invoiceValue: invValue,
    unplannedCost: num(d.Unplannedcost),
    // unplannedCostText: str(d.Unplannedcosttext),
    currency: str(d.currency) || 'INR',
    baseDocument: baseDoc,
    plant: plant,
    plantName: resolvedPlantName,
    vendorAddress: supplierLocation,
    date: invDate,
    status,
    statusColor: color,
    taggedTracking: link || null,
    isDraft: isDraftRow(d),
    invoiceDateIso: sapDateToIso(d.Invoicedate || d.Invoice_Date),
    vendor: resolvedVendor,
    // The head row's OWN key, exactly as stored in ZP_PUR_ASN_HEAD. All writes (update / confirm / cancel)
    // use these, never the display values that are later overwritten from the PO view.
    headPath: (String(d.__metadata?.uri || '').match(/\/ZP_PUR_ASN_HEAD\(.+\)$/) || [''])[0],
    rawKeys: { invoice: invNo, companyCode: company, supplierCode: supplier, asnNum: rawAsn },
    generalData: {
      supplierInvoice: invNo,
      baseDocument: baseDoc,
      purchaseOrder: poNo,
      invoiceAmount: invAmount,
      invoiceValue: invValue,
      invoiceDate: invDate,
      companyCode: company,
      companyCodeName,
      supplierCode: supplier,
      supplierName,
      supplierLocation,
      plant: plant,
      plantName: resolvedPlantName,
    },
    shipment: {
      trackingNo: str(d.TrackingNo),
      driverName: str(d.NameDrvr),
      contactNumber: str(d.DrvContactNum),
      transporterName: str(d.TransporterName),
      transportMode: TRANS_MODE[str(d.TransportMode)] || str(d.TransportMode),
      vehicleRegNo: str(d.VehicleRegNumb),
      creationDate: '',
      creationTime: '',
    },
    items: [],
    taxSummary: {
      taxableValue: invValue || invAmount,
      igst: 0,
      cgst: 0,
      sgstUtgst: 0,
      unPlannedCost: 0,
      totalAmount: invAmount,
    },
    attachments: [],
  }
}

/**
 * Maps a row from ZP_PUR_ASN_ITEM to the app's internal item model
 */
function mapItem(d) {
  const qty = num(d.Asnavlqty || d.Asncreatedqty || d.Poqty || d.Quantity || 0)
  const price = num(d.Suppliernetprice || d.Netprice || d.Net_price || 0)
  const calculatedAmt = qty * price

  return {
    itemNo: str(d.Asnitem || d.ItemNo),
    itemKeyPath: itemKeyPath(d),
    poItem: str(d.Poitem || d.Ebelp),
    scheduleItem: str(d.Scheduleitem || d.schd_line || '1'),
    purchaseOrder: str(d.Purchaseorder || d.Order_num),
    material: str(d.Materialname || d.Mat_txt || d.Material),
    materialCode: str(d.Material),
    deliveryDate: formatSapDate(d.Shipmentdate || d.Delv_dt),
    storageLocation: str(d.Storageloc || d.Lgort || ''),
    poQty: num(d.Poqty),
    confirmedQty: num(d.Confirmedqty),
    deliveredQty: num(d.Deliveredqty),
    asnCreatedQty: num(d.Asncreatedqty),
    asnAvlQty: num(d.Asnavlqty),
    vendorReturnQty: num(d.Vendorreturnqty),
    shortGrnQty: num(d.Shortgrnqty),
    netPrice: num(d.Netprice),
    supplierNetPrice: num(d.Suppliernetprice),
    taxMismatch: str(d.Taxmismatch),
    packagingType: str(d.Packingmaterialtype),
    packingQty: num(d.Packingmaterialqty),
    spq: str(d.Spq),
    pdirNo: str(d.Pdirno),
    // Table display fields
    quantity: qty,
    unit: str(d.Unit) || 'NO',
    amount: calculatedAmt > 0 ? calculatedAmt : num(d.Netprice),
    hsnSac: str(d.HSNCode || d.Hsncode || d.HsnCode),
    igst:   num(d.Igst ?? d.igst),
    cgst:   num(d.Cgst ?? d.cgst),
    sgstUtgst: num(d.Sgst ?? d.sgst),
    // Raw attachment attributes on this item
    attachmentId: str(d.AttachmentId),
    filename: str(d.Filename),
    mimetype: str(d.Mimetype),
    filecontent: str(d.Filecontent),
  }
}

/**
 * Extracts attachments directly from ZP_PUR_ASN_ITEM rows
 */
function extractAttachmentsFromItems(items = [], asnNum = '') {
  const list = []
  items.forEach((it, idx) => {
    if (it.filename || it.attachmentId || it.filecontent) {
      const name = it.filename || `Attachment_Item_${it.itemNo || idx + 1}.pdf`
      let mime = (it.mimetype || 'application/pdf').toLowerCase()
      if (!mime || mime === 'application/octet-stream') {
        mime = name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'
      }

      list.push({
        id: it.attachmentId || `att-${asnNum}-${idx + 1}`,
        name,
        type: mime.includes('pdf') || name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'Document',
        mime,
        content: it.filecontent || '',
        attachmentId: it.attachmentId,
        itemNo: it.itemNo,
        material: it.materialCode || it.material,
      })
    }
  })
  return list
}

export function buildPartTag(asn, item, opts = {}) {
  const boxNo = String(opts.boxNo ?? '1')
  const totalBoxes = String(opts.totalBoxes ?? '1')

  const poNo = asn.purchaseOrder || asn.orderNum || ''
  const itemNo = item?.itemNo || ''
  const schdLine = item?.scheduleItem || item?.schdLine || ''

  const qrValue = [
    poNo,
    itemNo,
    schdLine,
    asn.plant,
    asn.shipment?.creationDate || asn.date || '',
    item?.deliveryDate || '',
    item?.materialCode || '',
    item?.quantity ?? '',
    boxNo,
    totalBoxes,
    asn.asnNum,
    asn.fisYear,
    asn.creationTime || '',
    '*',
  ].join('/')

  return {
    barcodeValue: asn.asnNum || '',
    qrValue,
    partNumber: item?.materialCode || '',
    partDesc: item?.material || '',
    qty: `${item?.quantity ?? ''}-${item?.unit || 'NO'}`,
    poNo,
    poItem: itemNo,
    poSubItem: schdLine,
    invNo: asn.generalData?.supplierInvoice || '',
    supplierCode: asn.supplierCode || asn.lifnr || '',
    supplierName: asn.vendor || '',
    plant: asn.plant,
    plantDesc: asn.plantName || '',
    storageLocation: item?.storageLocation || '',
    boxNo,
    totalBoxes,
    delDate: item?.deliveryDate || '',
    issueDate: asn.shipment?.creationDate || asn.date || '',
    expiryDate: '',
  }
}

// ── Draft ASN helpers ────────────────────────────────────────────
// Key predicate of a ZP_PUR_ASN_ITEM row (taken from the service's own uri when present)
function itemKeyPath(d) {
  const m = String(d.__metadata?.uri || '').match(/\/ZP_PUR_ASN_ITEM\(.+\)$/)
  if (m) return m[0]
  return `/ZP_PUR_ASN_ITEM(Companycode='${keyVal(d.Companycode)}',Suppliercode='${keyVal(d.Suppliercode)}',Asnnumber='${keyVal(d.Asnnumber)}',Asnitem='${keyVal(d.Asnitem)}')`
}

// The key values as STORED on the head row (falls back to the display values only for old cached rows)
const rawKeysOf = (asn) => ({
  invoice: str(asn.rawKeys?.invoice ?? asn.invoice),
  companyCode: str(asn.rawKeys?.companyCode ?? asn.companyCode),
  supplierCode: str(asn.rawKeys?.supplierCode ?? asn.supplierCode),
  asnNum: str(asn.rawKeys?.asnNum ?? asn.asnNum),
})

// Same key as the Create ASN save uses to set Issaved:
// ZP_PUR_ASN_HEAD(Invoice='..',Companycode='..',Suppliercode='..',Asnnumber='..'), values URL-encoded.
// When the row's own uri is known and the invoice is unchanged, that exact uri is used.
const headKeyPath = (asn, invoice) => {
  const r = rawKeysOf(asn)
  const inv = invoice === undefined ? r.invoice : str(invoice)
  if (asn.headPath && inv === r.invoice) return asn.headPath
  return (
    `/ZP_PUR_ASN_HEAD(Invoice='${keyVal(inv)}',Companycode='${keyVal(r.companyCode)}',` +
    `Suppliercode='${keyVal(r.supplierCode)}',Asnnumber='${keyVal(r.asnNum)}')`
  )
}

const toODataDate = (iso) => {
  const t = sapDateToIso(iso)
  return t ? `/Date(${Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10))})/` : null
}

// PATCH / POST / DELETE with CSRF (PATCH carries If-Match: *, like the Create ASN Issaved update)
async function sendJson(method, path, csrfToken, body) {
  const res = await fetch(`${ODATA_BASE}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
      ...(method === 'PATCH' || method === 'MERGE' ? { 'If-Match': '*' } : {}),
      Loginid: authConfig.loginId,
      Logintype: authConfig.loginType,
    },
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`${method} ${path.split('(')[0]} failed (${res.status})${text ? `: ${text.slice(0, 300)}` : ''}`)
  }
}

const fmtQty = (n) => String(Number(Math.max(0, n).toFixed(3)))

/**
 * Writes the head of a draft ASN with the same fields the Create ASN save posts to ZP_PUR_ASN_HEAD
 * (Invoice, Companycode, Suppliercode, Asnnumber, Purchaseorder, Plant, Invoicedate, Invoiceamount,
 * Invoicevalue, Isdraft). Invoice number is part of the key, so a changed number creates the head under
 * the new key and removes the old one.
 * confirm = true also turns the draft into a saved ASN (Isdraft '', Issaved 'X'), like a normal Save.
 */
async function writeDraftHead({ asn, invoiceNumber, invoiceDate, invoiceAmount, invoiceValue, unplannedCost, confirm }) {
  const r = rawKeysOf(asn)
  const missing = [
    ['companyCode', r.companyCode], ['supplierCode', r.supplierCode], ['asnNum', r.asnNum],
  ].filter(([, v]) => !v).map(([k]) => k)
  if (missing.length) throw new Error(`Missing ASN key fields (${missing.join(', ')}). Cannot update this ASN.`)

  const csrfToken = await fetchCsrfToken()
  const newInvoice = str(invoiceNumber) || r.invoice
    const fields = {
    Invoiceamount: Number(invoiceAmount).toFixed(2),
    Invoicevalue: Number(invoiceValue).toFixed(2),
    // ...unplannedFields(unplannedCost, unplannedCostText),
    ...unplannedFields(unplannedCost),
  }
  const odataDate = toODataDate(invoiceDate)
  if (odataDate) fields.Invoicedate = odataDate

  if (newInvoice === r.invoice) {
    await sendJson('PATCH', headKeyPath(asn), csrfToken, confirm ? { ...fields, Isdraft: '', Issaved: 'X' } : fields)
    return
  }

  // Re-key: new head first, then remove the old one (roll back if that is not possible)
  await sendJson('POST', '/ZP_PUR_ASN_HEAD', csrfToken, {
    Invoice: newInvoice,
    Companycode: r.companyCode,
    Suppliercode: r.supplierCode,
    Asnnumber: r.asnNum,
    Purchaseorder: str(asn.purchaseOrder),
    Plant: str(asn.plant),
    ...fields,
    Isdraft: confirm ? '' : 'X',
  })
  try {
    await sendJson('DELETE', headKeyPath(asn), csrfToken)
  } catch (err) {
    await sendJson('DELETE', headKeyPath(asn, newInvoice), csrfToken).catch(() => {})
    throw new Error(`The invoice number of this draft could not be changed: ${err.message}`)
  }
  if (confirm) await sendJson('PATCH', headKeyPath(asn, newInvoice), csrfToken, { Issaved: 'X' })
}
const pick = (row, keys) => {
  for (const k of keys) if (str(row?.[k])) return str(row[k])
  return ''
}

// Finds the tracking record for an ASN and maps it to the Shipment tab model.
async function getShipmentForAsn(asnNum, hintTrackingNo = '') {
  try {
    let trackingId = str(hintTrackingNo)
    let link = null

    if (!trackingId && asnNum) {
      const alt = stripZeros(asnNum)
      const f = alt && alt !== asnNum
        ? `AsnNo eq '${asnNum}' or AsnNo eq '${alt}'`
        : `AsnNo eq '${asnNum}'`
      const linkJson = await odataGet(
        `/ZP_TRACKING_ASN?$filter=${encodeURIComponent(f)}&$format=json`, TRACKING_BASE)
      const rows = (linkJson.d?.results || []).filter((r) => sameAsn(r.AsnNo, asnNum))
      link = rows.find((r) => !isX(r.Iscancelled)) || null
      trackingId = pick(link, ['TrackingId', 'TrackingNo', 'Trackingid'])
    }
    if (!trackingId) return null

    // TrackingId is a 10-char zero-padded key ('0000000047')
    if (/^\d+$/.test(trackingId)) trackingId = trackingId.padStart(10, '0')

    const headJson = await odataGet(
      `/ZP_TRACKING_HEAD?$filter=${encodeURIComponent(`TrackingId eq '${trackingId}'`)}&$format=json`,
      TRACKING_BASE)
    const t = (headJson.d?.results || [])[0]
    if (!t || /cancel/i.test(str(t.Status))) return null

    // Creation date/time: ZP_TRACKING_HEAD-CreatedAt (sent by Goods Movement on create). Trackings
    // created before that have it null, so fall back to this ASN's ZP_TRACKING_ASN-CreatedAt.
    let createdRaw = t.CreatedAt
    if (!parseSapTimestamp(createdRaw)) {
      if (!link) {
        try {
          const lj = await odataGet(
            `/ZP_TRACKING_ASN?$filter=${encodeURIComponent(`TrackingId eq '${trackingId}'`)}&$format=json`,
            TRACKING_BASE)
          const rows = lj.d?.results || []
          link = rows.find((r) => sameAsn(r.AsnNo, asnNum)) || rows[0] || null
        } catch (e) {
          console.warn('[ASN] Could not load tracking ASN link for', trackingId, e.message)
        }
      }
      createdRaw = link?.CreatedAt
    }
    const created = splitSapTimestamp(createdRaw)
    const createdAt = parseSapTimestamp(createdRaw)
    return {
      trackingNo: str(t.TrackingId),
      // Year for the Goods Movement link (same rule as GM's trackingYearOf: Trackingyear, else created year)
      trackingYear: str(t.Trackingyear) || (createdAt && !isNaN(createdAt.getTime()) ? String(createdAt.getFullYear()) : ''),
      driverName: str(t.DriverName),
      contactNumber: str(t.ContactNumber),
      transporterName: str(t.TransporterName),
      transportMode: TRANS_MODE[str(t.TransportMode)] || str(t.TransportMode),
      vehicleRegNo: str(t.VehicleRegNo),
      creationDate: created.date,
      creationTime: created.time,
    }
  } catch (err) {
    console.warn('[ASN] Could not load tracking for', asnNum, err.message)
    return null
  }
}

export const asnApi = {
  /**
   * List ASNs from ZP_PUR_ASN_HEAD (live backend data only)
   */
  async listAsns({ search = '', plants = [] } = {}) {
    let rows = []

    const [json, links] = await Promise.all([
      odataGet('/ZP_PUR_ASN_HEAD?$format=json'),
      getActiveTrackingLinks(),
    ])
    const results = json.d?.results || []
    if (Array.isArray(results) && results.length > 0) {
      const seenIds = new Set()
      rows = results.map((r, idx) => {
        const rawId = str(r.Asnnumber || r.Asn_Num || r.Asn_No || r.ASN)
        if (!rawId || seenIds.has(rawId)) {
          r.__isDuplicate = true
        } else {
          seenIds.add(rawId)
        }
        return mapHeader(r, idx, links.get(stripZeros(rawId)))
      })
    }

    // Resolve missing plant information from the PO item CDS
    const poNumbers = [
      ...new Set(
        rows
          .filter(r => r.purchaseOrder && (!r.plant || !r.plantName))
          .map(r => r.purchaseOrder)
      )
    ]

    await Promise.all(
      poNumbers.map(async po => {
        const info = await getPurchaseOrderPlant(po)
        if (!info) return

        rows
          .filter(r => r.purchaseOrder === po)
          .forEach(r => {
            if (!r.plant && info.plant) {
              r.plant = info.plant
            }

            if (
              (!r.plantName || r.plantName.startsWith('Plant (')) &&
              (!info.plant || info.plant === r.plant)
            ) {
              r.plantName = info.plantName
            }

            r.generalData = {
              ...r.generalData,
              plant: r.plant,
              plantName: r.plantName,
            }
          })
      })
    )

    // Cache all rows so each unique item can be selected individually without collisions
    rows.forEach(r => _cachedAsns.set(r.id, r))

    // Real-time filtering across ID, PO, Plant, Vendor, and Invoice
    const q = search.trim().toLowerCase()
    if (q) {
      rows = rows.filter(a =>
        (a.id || '').toLowerCase().includes(q) ||
        (a.asnNum || '').toLowerCase().includes(q) ||
        (/^\d+$/.test(q) && stripZeros(q) && stripZeros(a.asnNum).includes(stripZeros(q))) ||
        (a.purchaseOrder || '').toLowerCase().includes(q) ||
        (a.baseDocument || '').toLowerCase().includes(q) ||
        (a.plantName || '').toLowerCase().includes(q) ||
        (a.plant || '').toLowerCase().includes(q) ||
        (a.vendor || '').toLowerCase().includes(q) ||
        (a.invoice || '').toLowerCase().includes(q)
      )
    }

    if (plants.length) {
      rows = rows.filter(a => plants.includes(a.plant))
    }

    // Sort ASN numbers in descending order
    rows.sort((a, b) => {
      const asnA = String(a.asnNum || '').trim()
      const asnB = String(b.asnNum || '').trim()

      if (!asnA && !asnB) return 0
      if (!asnA) return 1
      if (!asnB) return -1

      return asnB.localeCompare(asnA, undefined, {
        numeric: true,
        sensitivity: 'base'
      })
    })

    return rows
  },

  /**
   * Get single ASN Detail: Header and Item rows from ZP_PUR_ASN_HEAD & ZP_PUR_ASN_ITEM
   */
  async getAsn(id) {
    if (!id) return null

    let headerObj = _cachedAsns.get(id) || null
    let itemRows = headerObj?.items || []

    const rawAsnNum = headerObj?.asnNum || (String(id).startsWith('ASN-DRAFT-') || String(id).startsWith('INV-') || String(id).startsWith('PO-') ? '' : id)

    if (rawAsnNum) {
      try {
        // 1. Fetch Header (prefer the row with the same invoice when several share the ASN number)
        const altAsnNum = stripZeros(rawAsnNum)
        const headFilter = encodeURIComponent(
          altAsnNum && altAsnNum !== rawAsnNum
            ? `Asnnumber eq '${rawAsnNum}' or Asnnumber eq '${altAsnNum}'`
            : `Asnnumber eq '${rawAsnNum}'`
        )
        const headJson = await odataGet(`/ZP_PUR_ASN_HEAD?$filter=${headFilter}&$format=json`)
        const headResults = headJson.d?.results || []
        if (headResults.length > 0) {
          const wantInv = str(headerObj?.rawKeys?.invoice ?? headerObj?.invoice)
          const row = headResults.find((x) => str(x.Invoice) === wantInv) || headResults[0]
          const link = await getActiveLinkForAsn(rawAsnNum).catch((err) => {
            console.warn('[ASN] Tracking link check failed:', err.message)
            return null
          })
          const fresh = mapHeader(row, 0, link)
          headerObj = { ...headerObj, ...fresh, id }
        }

        // Company Code, Supplier Name and Supplier Location for the header strip come from the PO.
        // They are DISPLAY values only: the head key for writes is kept in headerObj.rawKeys / headPath.
        const poNo = headerObj?.purchaseOrder

        if (poNo) {
          const poFilter = encodeURIComponent(`PurchaseOrder eq '${poNo}'`)
          const poJson = await odataGet(
            `/ZCDS_PURCHASE_HEADER?$filter=${poFilter}&$format=json`
          )
          const po = poJson.d?.results?.[0]

          if (po) {
            headerObj.companyCode = str(po.CompanyCode)
            headerObj.companyCodeName = str(po.CompanyCodeName)
            headerObj.supplierCode = str(po.Supplier)
            headerObj.supplierName = str(po.SupplierFullName || po.Supplier)
            headerObj.vendor = headerObj.supplierName
            headerObj.supplierLocation = str(po.supplieraddress || po.SupplierAddress)

            headerObj.generalData = {
              ...headerObj.generalData,
              companyCode: headerObj.companyCode,
              companyCodeName: headerObj.companyCodeName,
              supplierCode: headerObj.supplierCode,
              supplierName: headerObj.supplierName,
              supplierLocation: headerObj.supplierLocation,
            }
          }
        }

        // 2. Fetch Items
        const itemFilter = encodeURIComponent(`Asnnumber eq '${headerObj?.asnNum || rawAsnNum}'`)
        const itemJson = await odataGet(`/ZP_PUR_ASN_ITEM?$filter=${itemFilter}&$format=json`)
        const rawItems = itemJson.d?.results || []
        if (Array.isArray(rawItems) && rawItems.length > 0) {
          itemRows = rawItems.map(mapItem)
        }
      } catch (err) {
        console.warn('[ASN] Live fetch for', rawAsnNum, 'failed:', err.message)
      }
    } else if (headerObj?.invoice) {
      try {
        const invFilter = encodeURIComponent(`Invoice eq '${headerObj.invoice}'`)
        const itemJson = await odataGet(`/ZP_PUR_ASN_ITEM?$filter=${invFilter}&$format=json`)
        const rawItems = itemJson.d?.results || []
        if (Array.isArray(rawItems) && rawItems.length > 0) {
          itemRows = rawItems.map(mapItem)
        }
      } catch {
        // ignore
      }
    }

    // No header found in the backend: nothing to show (no mock details)
    if (!headerObj) return null

    // Resolve plant for the selected ASN using its Purchase Order
    if (
      headerObj?.purchaseOrder &&
      (!headerObj.plant || !headerObj.plantName)
    ) {
      const plantInfo = await getPurchaseOrderPlant(
        headerObj.purchaseOrder
      )

      if (plantInfo) {
        if (!headerObj.plant) {
          headerObj.plant = plantInfo.plant
        }

        if (!headerObj.plantName) {
          headerObj.plantName = plantInfo.plantName
        }

        headerObj.generalData = {
          ...headerObj.generalData,
          plant: headerObj.plant,
          plantName: headerObj.plantName,
        }
      }
    }

        // Shipment tab data comes from the tracking service (ZP_TRACKING_HEAD)
    const shipment = await getShipmentForAsn(
      headerObj.asnNum || rawAsnNum,
      headerObj.taggedTracking?.trackingNo || headerObj.shipment?.trackingNo
    )
    if (shipment) {
      headerObj.shipment = { ...headerObj.shipment, ...shipment }
    }

    headerObj.items = itemRows

    // 3. Extract attachments from item rows
    const extractedAtts = extractAttachmentsFromItems(itemRows, id)
    if (extractedAtts.length > 0) {
      headerObj.attachments = extractedAtts
    }

    // 4. Compute Tax Summary from item rows
    const sum = (k) => itemRows.reduce((acc, it) => acc + (Number(it[k]) || 0), 0)
    const baseTotal = sum('amount')
    const igst = sum('igst')
    const cgst = sum('cgst')
    const sgstUtgst = sum('sgstUtgst')

        const unPlannedCost = Number(headerObj.unplannedCost) || 0

    headerObj.taxSummary = {
      taxableValue: baseTotal,
      igst, cgst, sgstUtgst,
      unPlannedCost,
      totalAmount: baseTotal + igst + cgst + sgstUtgst + unPlannedCost,
    }

    return headerObj
  },

  async getAttachments(asnNum, fisYear) {
    // In the new CDS model, attachments reside directly in ZP_PUR_ASN_ITEM
    const asn = await this.getAsn(asnNum)
    return asn?.attachments || []
  },

  async downloadAttachment(asnNum, fisYear, attachment) {
    const { name, mime, content } = attachment

    // 1. If binary content is present, decode directly and download
    if (content) {
      try {
        const blob = decodeContentToBlob(content, mime)
        triggerDownload(blob, name)
        return
      } catch (err) {
        console.warn('[ASN] Content decoding failed:', err)
      }
    }

    // No content returned by the backend for this attachment
    throw new Error(`"${name}" has no downloadable content.`)
  },

  async printAsn(id) {
    console.log('[ASN] Print requested for', id)
    return { success: true, id }
  },

  async cancelAsn(id) {
    const asn = _cachedAsns.get(id)

    if (!asn) {
      throw new Error(`ASN details not found for ${id}`)
    }

    const r = rawKeysOf(asn)
    if (!r.companyCode || !r.supplierCode || !r.asnNum) {
      throw new Error('Missing ASN key fields. Cannot cancel this ASN.')
    }

    // Stale UI protection: re-check at cancel time
    const link = await getActiveLinkForAsn(r.asnNum)   // throws if the tracking service can't be read
    if (link) {
      asn.status = 'Tagged'; asn.statusColor = 'orange'
      asn.taggedTracking = link
      _cachedAsns.set(id, asn)
      const e = new Error(
        `ASN ${asn.displayTitle || r.asnNum} is tagged to tracking ${link.trackingNo}${link.year ? '/' + link.year : ''}. Cancel the tracking in Goods Movement first.`
      )
      e.tagged = true
      throw e
    }
    const csrfToken = await fetchCsrfToken()

    // 1. Cancel ASN Header in ZP_PUR_ASN_HEAD (same key + PATCH as the Create ASN Issaved update)
    await sendJson('PATCH', headKeyPath(asn), csrfToken, { Iscancel: 'X' })

    // 2. Fetch Item records from ZP_PUR_ASN_ITEM to restore quantities back to Available
    let itemsToUpdate = []
    if (r.asnNum) {
      try {
        const itemJson = await odataGet(
          `/ZP_PUR_ASN_ITEM?$filter=${encodeURIComponent(`Asnnumber eq '${r.asnNum}'`)}&$format=json`
        )
        itemsToUpdate = itemJson.d?.results || []
      } catch (err) {
        console.warn('[ASN] Could not fetch items by Asnnumber:', err.message)
      }
    }

    if (itemsToUpdate.length === 0 && r.invoice) {
      try {
        const itemJson = await odataGet(
          `/ZP_PUR_ASN_ITEM?$filter=${encodeURIComponent(`Invoice eq '${r.invoice}'`)}&$format=json`
        )
        itemsToUpdate = itemJson.d?.results || []
      } catch (err) {
        console.warn('[ASN] Could not fetch items by Invoice:', err.message)
      }
    }

    // 3. Zero the quantities of every item
    for (const rawItem of itemsToUpdate) {
      try {
        await sendJson('PATCH', itemKeyPath(rawItem), csrfToken, {
          Asnavlqty: '0.00',
          Asncreatedqty: '0.00',
        })
      } catch (err) {
        console.warn(`[ASN] Failed to zero item ${str(rawItem.Asnitem)}:`, err.message)
      }
    }

    // 4. Update in-memory cache
    asn.status = 'Cancelled'
    asn.statusColor = 'red'
    asn.isCancel = 'X'
    if (Array.isArray(asn.items)) {
      asn.items.forEach(it => {
        it.asnAvlQty = 0
        it.asnCreatedQty = 0
      })
    }
    _cachedAsns.set(id, asn)

    return { success: true, id }
  },

  /**
   * Save changes made in Edit ASN to a draft. `items` = [{ itemNo, avlAsnQty }] for every row;
   * only rows whose quantity changed are written. Quantity-dependent fields are recalculated
   * from the values already stored on the item (same fields the Create ASN save writes).
   */
    async updateDraft({ asn, invoiceNumber, invoiceDate, items, unplannedCost }) {
    const csrfToken = await fetchCsrfToken()
    let invoiceValue = 0
    let invoiceAmount = 0

    for (const edit of items) {
      const it = (asn.items || []).find((x) => x.itemNo === edit.itemNo)
      if (!it) continue
      const oldQty = Number(it.asnAvlQty) || 0
      const newQty = Number(edit.avlAsnQty) || 0
      const ratio = oldQty > 0 ? newQty / oldQty : 1
      const price = Number(it.supplierNetPrice || it.netPrice) || 0
      const tax = (v) => (Number(v) || 0) * ratio
      invoiceValue += newQty * price
      invoiceAmount += newQty * price + tax(it.igst) + tax(it.cgst) + tax(it.sgstUtgst)

      if (newQty !== oldQty) {
        await sendJson('PATCH', it.itemKeyPath, csrfToken, {
          Asnavlqty: fmtQty(newQty),
          Remainingasnqty: fmtQty((Number(it.confirmedQty) || 0) - ((Number(it.asnCreatedQty) || 0) + newQty)),
          Igst: tax(it.igst).toFixed(2),
          Cgst: tax(it.cgst).toFixed(2),
          Sgst: tax(it.sgstUtgst).toFixed(2),
        })
      }
    }

    await writeDraftHead({ asn, invoiceNumber, invoiceDate, invoiceAmount, invoiceValue, unplannedCost, confirm: false })
    _cachedAsns.delete(asn.id)
    return { success: true }
  },

  /** Confirm a draft ASN from the listing (Invoice Number + Invoice Date are asked in the dialog). */
  async confirmDraft({ asn, invoiceNumber, invoiceDate }) {
    await writeDraftHead({
      asn,
      invoiceNumber,
      invoiceDate,
      invoiceAmount: asn.amount,
      invoiceValue: asn.invoiceValue || asn.amount,
      unplannedCost: asn.unplannedCost,
      // unplannedCostText: asn.unplannedCostText,
      confirm: true,
    })
    _cachedAsns.delete(asn.id)
    return { success: true }
  },

  /** Upload one attachment to the ASN (same AsnAttachementSet call Create ASN uses). */
  async uploadAttachment({ asnNum, fisYear, file }) {
    const csrfToken = await fetchCsrfToken()
    const res = await fetch(`${ODATA_BASE}/AsnAttachementSet`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        Accept: 'application/json',
        'X-CSRF-Token': csrfToken,
        slug: `${asnNum}/${fisYear}/${file.name}`,
        AsnNum: asnNum,
        FisYear: fisYear,
      },
      body: await file.arrayBuffer(),
      credentials: 'include',
    })
    if (!res.ok) throw new Error(`Upload of "${file.name}" failed (${res.status})`)
    return { success: true }
  },
}

function decodeContentToBlob(raw, mime = 'application/octet-stream') {
  let clean = raw

  if (clean.includes(',')) {
    const parts = clean.split(',')
    if (parts[0].includes('base64') || parts[0].includes('data:')) {
      clean = parts.slice(1).join(',')
    }
  }

  clean = clean.replace(/[\s\r\n]+/g, '')
  if (!clean) throw new Error('Empty content after cleaning')

  // Check Hex representation
  const isHex = /^[0-9A-Fa-f]+$/.test(clean) && clean.length % 2 === 0 && clean.length > 8
  if (isHex) {
    const bytes = new Uint8Array(clean.length / 2)
    for (let i = 0; i < clean.length; i += 2) {
      bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16)
    }
    return new Blob([bytes], { type: mime })
  }

  // Base64 padding
  while (clean.length % 4 !== 0) clean += '='

  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

function triggerDownload(blob, filename) {
  let finalBlob = blob
  if (!blob.type || blob.type === 'application/octet-stream') {
    const ext = filename.split('.').pop().toLowerCase()
    const mimeMap = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      txt: 'text/plain',
      xls: 'application/vnd.ms-excel',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }
    if (mimeMap[ext]) finalBlob = new Blob([blob], { type: mimeMap[ext] })
  }

  const url = URL.createObjectURL(finalBlob)
  const newTab = window.open(url, '_blank')
  if (newTab && !newTab.closed) {
    setTimeout(() => URL.revokeObjectURL(url), 120000)
    return
  }

  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}