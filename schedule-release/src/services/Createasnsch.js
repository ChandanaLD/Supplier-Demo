// ═══════════════════════════════════════════════════════════════
// Create ASN API for Schedule Release
// Live custom HTTP service (/sap/bc/http/sap/ZHTTP_ASN_CREATE) — no mock data.
// ═══════════════════════════════════════════════════════════════
import { odataGet, fetchConfirmedItems, q, toSap8, num, sameItem, postAsnCreate, saveAgreementItems, sapDateDisplay } from './sapOData.js'

// Attachments are stored by the same service the PO app uses
const ATTACHMENT_ODATA_BASE = '/sap/opu/odata/sap/ZSB_PURCAHSE'

const str = (v) => String(v ?? '').trim()
const isoToSap8 = (iso) => (iso || '').replace(/-/g, '')

function toSapDate(v) {
  if (!v) return ''
  const s = str(v)
  if (/^\d{8}$/.test(s)) return s
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.replace(/-/g, '')
  const d = new Date(s)
  if (!isNaN(d)) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}${m}${day}`
  }
  return ''
}

function toODataDate(v) {
  const s = toSapDate(v)
  if (!s) return null
  return `/Date(${Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))})/`
}

export function buildAsnPayloadSR({ scheduleNo, header = {}, invoice = {}, items = [], type = 'A', status = '' })  {
  const companyCode = str(header.companyCode)
  const supplierCode = str(header.vendorNo || header.vendor || '')

  const head = {
    Invoice:        str(invoice.number),
    Companycode:    companyCode,
    Suppliercode:   supplierCode,
    Type:           str(type),
    Status:         str(status),
    Asnnumber:      '',
    Purchaseorder:  str(scheduleNo),
    Plant:          str(header.plant || ''),
    Invoicedate:    toODataDate(invoice.date),
    Invoiceamount:  str(invoice.amount),
    Invoicevalue:   str(invoice.amount),
  }

  const payloadItems = items.map((it, idx) => ({
    Companycode:         companyCode,
    Suppliercode:        supplierCode,
    Asnnumber:           '',
    Asnitem:             String((idx + 1) * 10).padStart(5, '0'),
    Purchaseorder:       str(scheduleNo),
    Poitem:              str(it.ebelp || it.itemNo || '10').replace(/\D/g, '').padStart(5, '0') || '00010',
    Plant:               str(header.plant || ''),
    Scheduleitem:        str(it.schLine || '1'),
    Material:            str(it.materialNumber),
    Materialname:        str(it.materialName),
    Shipmentdate:        toODataDate(it.shipmentDateIso || it.shipmentDate || it.eindt),
    Storageloc:          str(it.storageLocation),
    Poqty:               str(it.totalQty || '0'),
    Confirmedqty:        str(it.confQty || it.avlAsnQty || '0'),
    Deliveredqty:        str(it.deliveredQty || '0.00'),
    Asncreatedqty:       str(it.asnCreated || '0.00'),
    Asnavlqty:           str(it.avlAsnQty || '0'),
    Vendorreturnqty:     str(it.vendorReturnQty || '0.00'),
    Shortgrnqty:         str(it.shortGrnQty || '0.00'),
    Netprice:            str(it.netPrice || '0.00'),
    Suppliernetprice:    str(it.supplierNetPrice || it.netPrice || '0.00'),
    Taxmismatch:         it.taxMismatch ? 'X' : '',
    Packingmaterialtype: str(it.packingMaterialType || it.packagingType || ''),
    Packingmaterialqty:  str(it.packingMaterialQty || '1'),
    Spq:                 str(it.spq || ''),
    Pdirno:              str(it.pdirNo || ''),
  }))

  return { head, items: payloadItems }
}

// ── LIVE: eligible items from SAP ────────────────────────────────
// A row per schedule line (ZCDS_SCHEDULEAGR_SCH) whose ITEM is confirmed in
// ZP_SCH_AGREEMENT. Available qty = scheduled qty − goods received.
function buildLiveEligibleItem(agreementId, it, l) {
  const date = toSap8(l.ScheduleLineDeliveryDate)
  const schLine = String(parseInt(l.ScheduleLine, 10))
  const qty = num(l.ScheduleLineOrderQuantity)
  const received = num(l.RoughGoodsReceiptQty)
  const avl = Math.max(0, qty - received)
  const uom = str(l.OrderQuantityUnit) || str(it.OrderQuantityUnit) || 'NO'
  const price = String(num(it.NetPriceAmount))
  const itemNo = str(it.SchedulingAgreementItem)

  return {
    itemNo: `${itemNo}-${schLine}-${date}`, // stable key, survives re-fetch / filters
    ebelp: itemNo,
    schLine,
    ebeln: agreementId,
    scheduleNo: agreementId,
    eindt: date,
    werks: str(it.Plant),
    maktx: str(it.PurchasingDocumentItemText) || str(it.Material),
    plantDesc: '',
    perUnit: '1',
    warningMsg: '',
    pstyp: '',

    // Tax amounts left at 0 → the page calculates them from the percentages.
    // (The CDS views carry a TaxCode but no rates; 9% + 9% is the page's default.)
    igst: '0', cgst: '0', sgst: '0',
    igstPer: '0', cgstPer: '9', sgstPer: '9',
    tax: '0',
    currency: str(it.DocumentCurrency) || 'INR',

    materialName: str(it.PurchasingDocumentItemText) || str(it.Material),
    materialNumber: str(it.Material),
    storageLocation: str(it.StorageLocation),
    warehouseNo: '',
    hsn: '',      // not in the CDS views yet
    hsnCode: '',

    shipmentDate: sapDateDisplay(date),
    shipmentDateIso: date ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : '',
    materialExpiry: '',

    totalQty: String(qty),
    totalUnit: uom,
    confQty: String(qty), // item is confirmed → the whole line is
    confUnit: uom,
    asnCreated: '0',      // not in the CDS views yet
    draftAsnQty: '0',
    spq: '',              // not in the CDS views yet

    avlAsnQty: String(avl),
    delQty: '0',
    deliveredQty: String(received),
    deliveredUnit: uom,

    netPrice: price,
    supplierNetPrice: price,

    packingMaterialQty: '1',
    packingMaterialType: '',
    packagingType: '',
    pdirNo: '',

    fgStock: String(avl),
    qtyPerPackaging: '',
    taxMismatch: false,
    batches: [],
  }
}

async function getEligibleItemsLive({ scheduleNo, fromDate, toDate, storageLocation = '' }) {
  if (!scheduleNo) return []
  const f = `SchedulingAgreement eq ${q(scheduleNo)}`
  const [items, lines, confirmedItems] = await Promise.all([
    odataGet('ZCDS_SCHDULEAGR_ITEM', { filter: f }),
    odataGet('ZCDS_SCHEDULEAGR_SCH', { filter: f, orderby: 'ScheduleLineDeliveryDate' }),
    fetchConfirmedItems(scheduleNo, { strict: true }),  // Map<itemAsInt, true> from ZP_SCH_AGREEMENT
  ])

  let rows = lines
    .map((l) => {
      const it = items.find((i) => sameItem(i.SchedulingAgreementItem, l.SchedulingAgreementItem))
      if (!it) return null
      const asn = confirmedItems.get(parseInt(it.SchedulingAgreementItem, 10))
      if (asn === undefined) return null   // not confirmed → never eligible
      if (asn) return null                 // confirmed AND ASN already created → drop (optional, see below)
      return buildLiveEligibleItem(scheduleNo, it, l)
    })
    .filter(Boolean)

  if (fromDate) rows = rows.filter((r) => r.eindt >= isoToSap8(fromDate))
  if (toDate) rows = rows.filter((r) => r.eindt <= isoToSap8(toDate))
  if (storageLocation.trim()) rows = rows.filter((r) => r.storageLocation === storageLocation.trim())
  return rows
}

export const createAsnApi = {
  async getEligibleItems({ scheduleNo, fromDate, toDate, storageLocation = '' } = {}) {
    return getEligibleItemsLive({ scheduleNo, fromDate, toDate, storageLocation })
  },

  // PDIR references already used on ASN items of this agreement
  async getPdirRefNos(scheduleNo) {
    if (!scheduleNo) return []
    try {
      const rows = await odataGet('ZP_PUR_ASN_ITEM', { filter: `Purchaseorder eq ${q(scheduleNo)}` })
      return [...new Set(rows.map((r) => str(r.Pdirno)).filter(Boolean))]
    } catch (err) {
      console.warn('[CreateAsn.getPdirRefNos] Live fetch failed:', err.message)
      return []
    }
  },

  async submitAsn({ scheduleNo, plant, header = {}, invoiceNumber, invoiceDate, invoiceAmount, totalPacking, items }) {
    const vendor = str(header.vendorNo || header.vendor)
    const confirmed = await fetchConfirmedItems(scheduleNo, { strict: true })
    const dup = items.filter((it) => confirmed.has(parseInt(it.ebelp, 10)))
    if (dup.length) throw new Error(`Item(s) ${dup.map((d) => d.ebelp).join(', ')} already have an ASN. Please reload.`)

    const payload = buildAsnPayloadSR({
      scheduleNo,
      header: { ...header, plant: plant || header?.plant },
      invoice: { number: invoiceNumber, date: invoiceDate, amount: invoiceAmount },
      items,
    })
    const { asnNum, fisYear, raw } = await postAsnCreate(payload)  // failure → no insert

    try {
      await saveAgreementItems({
        scheduleNo, vendor, asnNumber: asnNum,
        rows: items.map((it) => ({ itemNo: it.ebelp, materialNo: it.materialNumber })),
      })
    } catch (e) { e.fisYear = fisYear; throw e }

    return { asnNum, fisYear, message: `ASN No. ${asnNum}/${fisYear} created successfully`, raw }
  },

  async persistAsn({ scheduleNo, vendor, rows, asnNum, fisYear }) {
    await saveAgreementItems({ scheduleNo, vendor, rows, asnNumber: asnNum })
    return { asnNum, fisYear, message: `ASN No. ${asnNum}/${fisYear} created successfully`, raw: {} }
  },
}

async function fetchAttachmentCsrf() {
  const res = await fetch(`${ATTACHMENT_ODATA_BASE}/`, {
    method: 'GET',
    headers: { Accept: 'application/json', 'X-CSRF-Token': 'Fetch' },
    credentials: 'include',
  })
  const token = res.headers.get('x-csrf-token')
  if (!token) throw new Error('CSRF token was not returned by SAP')
  return token
}

// Real upload (same AsnAttachementSet call as the Purchase Order app). Failures are reported per file.
export async function uploadAllAttachments({ asnNum, fisYear, generalAttachments = [], pdirAttachments = [] } = {}) {
  const all = [...generalAttachments, ...pdirAttachments]
  if (all.length === 0) return { uploaded: 0, failed: [] }

  const csrfToken = await fetchAttachmentCsrf()
  let uploaded = 0
  const failed = []

  for (const att of all) {
    if (!att._file) { failed.push({ name: att.name, error: 'no file reference' }); continue }
    try {
      const res = await fetch(`${ATTACHMENT_ODATA_BASE}/AsnAttachementSet`, {
        method: 'POST',
        headers: {
          'Content-Type': att._file.type || 'application/octet-stream',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
          slug: `${asnNum}/${fisYear}/${att._file.name}`,
          AsnNum: asnNum,
          FisYear: fisYear,
        },
        body: await att._file.arrayBuffer(),
        credentials: 'include',
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      uploaded++
    } catch (err) {
      failed.push({ name: att.name, error: err.message })
    }
  }
  return { uploaded, failed }
}

export default createAsnApi
