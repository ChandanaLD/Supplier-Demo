import { jsPDF } from 'jspdf'
import JsBarcode from 'jsbarcode'
import { sapMs, fromSapTimeDisplay, getDocTypes } from './GoodsMovement.js'

// Shipment Note (challan) printed from Goods Movement. Layout follows the reference Shipment Note:
// title + Report Gate No. / Unloading Point, tracking box, vendor box, ASN barcodes (2 per row).

function barcodeDataUrl(text, opts = {}) {
  const canvas = document.createElement('canvas')
  try {
    JsBarcode(canvas, text, {
      format: 'CODE128',
      width: opts.width || 2,
      height: opts.height || 50,
      displayValue: false,
      margin: 0,
      background: '#ffffff',
      lineColor: '#000000',
    })
    return canvas.toDataURL('image/png')
  } catch (err) {
    console.error('Barcode generation failed for:', text, err)
    return null
  }
}

const p2 = (n) => String(n).padStart(2, '0')
const isX = (v) => String(v || '').trim().toUpperCase() === 'X'

// SAP date (Edm.DateTime /Date(ms)/ at UTC midnight, or YYYYMMDD) -> dd.mm.yyyy
const fmtSapDate = (v) => {
  const s = String(v || '').trim()
  if (!s || s === '00000000') return ''
  if (/^\d{8}$/.test(s)) return `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)}`
  const ms = sapMs(s)
  if (!ms) return ''
  const d = new Date(ms)
  return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`
}

// Timestamp (CreatedAt, Edm.DateTimeOffset) -> dd.mm.yyyy/HH:MM:SS in the user's local time (IST)
const fmtTimestamp = (v) => {
  const ms = sapMs(v)
  if (!ms) return ''
  const d = new Date(ms)
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}/${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
}

export async function generateShipmentNote(tracking) {
  if (!tracking) throw new Error('No tracking data')
  if (String(tracking.status || '').toLowerCase().includes('cancel') || tracking.isCancelled) {
    throw new Error('Cancelled tracking: no Shipment Note')
  }

  // Open the tab now, while still inside the click (a tab opened after the lookups below would be blocked)
  const newTab = window.open('', '_blank')

  const asns = (tracking.asns || []).filter((a) => !isX(a.isCancelled))

  // Document type per PO (interim lookup until the backend sends it on the ASN)
  const needTypes = asns.filter((a) => !a.docType).map((a) => a.poNumber)
  let docTypes = new Map()
  try {
    if (needTypes.length) docTypes = await getDocTypes(needTypes)
  } catch (err) {
    console.warn('Document type lookup failed:', err)
  }
  const docTypeOf = (a) => {
    if (a.docType) return a.docType
    const first = String(a.poNumber || '').split(',').map((x) => x.trim()).find((x) => docTypes.has(x))
    return first ? docTypes.get(first) : ''
  }

  // All positions below (mm, A4) are measured from the reference SAP form /SHIV/SUPP_PORTAL_SHIPMENT_N.
  // jsPDF text y = baseline.
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const BLACK = [0, 0, 0]
  const PT = 25.4 / 72 // 1 pt in mm

  const setFont = (style = 'normal', size = 10) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.setTextColor(...BLACK)
  }
  const drawBox = (x, y, w, h, lineWidthPt) => {
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(lineWidthPt * PT)
    doc.rect(x, y, w, h)
  }

  const trackingNo = tracking.id || ''
  const createdOn = fmtTimestamp(tracking.createdAtRaw)
  const shipDay = fmtSapDate(tracking.shipDateRaw)
  const shipTime = fromSapTimeDisplay(tracking.shipTimeRaw)
  const shipmentDate = shipDay ? (shipTime ? `${shipDay}/${shipTime}` : shipDay) : ''
  const eta = fmtSapDate(tracking.etaRaw)

  // Not in the backend yet: printed blank until ZSB_TRACKING / the ASN sends them
  const reportGateNo = tracking.reportGateNo || asns.map((a) => a.reportGateNo).find(Boolean) || ''
  const unloadingPoint = tracking.unloadingPoint || asns.map((a) => a.unloadingPoint).find(Boolean) || ''

  const vendorCode = String(tracking.supplier || '').trim()
  const vendorName = String(tracking.supplierName || '').trim()
  const vendorDisplay = vendorName ? (vendorCode ? `${vendorName} (${vendorCode})` : vendorName) : vendorCode
  // Supplier address is one text on the tracking head. Like the reference: line 1 and line 2 are the first two
  // comma-separated parts (with their comma), the rest (city, region-PIN) stays together on line 3.
  const addrParts = String(tracking.supplierAddress || '').split(',').map((x) => x.trim()).filter(Boolean)
  const addrLines = addrParts.length <= 2
    ? addrParts.map((x, i) => (i < addrParts.length - 1 ? `${x},` : x))
    : [`${addrParts[0]},`, `${addrParts[1]},`, addrParts.slice(2).join(', ')]

  // ── Title, Report Gate No. (number in a circle), Unloading Point ──
  setFont('bold', 23)
  doc.text('SHIPMENT NOTE', 71.6, 14.2)

  setFont('normal', 12)
  doc.text('Report Gate No.:', 155.5, 7.2)
  doc.setDrawColor(...BLACK)
  doc.setLineWidth(0.35)
  doc.circle(193.8, 7.3, 4.2)
  if (reportGateNo) {
    setFont('normal', 14)
    doc.text(reportGateNo, 193.8, 9.0, { align: 'center' })
  }
  setFont('bold', 10)
  doc.text(`Unloading Point: ${unloadingPoint}`, 154.0, 16.1)

  // ── Tracking box (left) ──
  drawBox(3, 25, 100, 45, 0.75)
  const trackImg = trackingNo ? barcodeDataUrl(trackingNo, { width: 2, height: 40 }) : null
  if (trackImg) doc.addImage(trackImg, 'PNG', 22.9, 31.4, 37.9, 6.3)

  const fields = [
    ['Tracking Number:', trackingNo],
    ['Created On:', createdOn],
    ['Shipment Date:', shipmentDate],
    ['ETA:', eta],
    ['ASNs Tagged:', String(asns.length)],
  ]
  setFont('normal', 10)
  fields.forEach(([label, value], i) => {
    const y = 44.7 + i * 5.08
    doc.text(label, 5.0, y)
    if (value) doc.text(value, 40.0, y)
  })

  // ── Vendor box (right) ──
  drawBox(107, 25, 100, 45, 0.75)
  setFont('normal', 12)
  doc.text('Vendor Details', 157.0, 29.2, { align: 'center' })
  setFont('normal', 10)
  let vy = 36.7
  ;[vendorDisplay, ...addrLines].filter(Boolean).forEach((part) => {
    doc.splitTextToSize(part, 96).forEach((line) => {
      if (vy < 69) {
        doc.text(line, 109.0, vy)
        vy += 4.7
      }
    })
  })

  // ── ASN barcodes: thin box to the bottom of the page, 2 per row, 4 rows per page ──
  setFont('normal', 12)
  doc.text('ASN BARCODES', 105.0, 77.3, { align: 'center' })

  const BOX_BOTTOM = 281
  const ROW_PITCH = 45
  const COL_CENTER = [53.9, 155.9]
  const BAR_X = [33.9, 135.8]
  const BAR_W = 37.9, BAR_H = 6.3
  const LINE_STEP = 4.23
  let boxTop = 80
  drawBox(3, boxTop, 204, BOX_BOTTOM - boxTop, 0.05)
  let rowY = boxTop + 19.1 // barcode top of the current row

  asns.forEach((asn, idx) => {
    const col = idx % 2
    if (col === 0 && idx > 0) rowY += ROW_PITCH
    if (col === 0 && rowY + 37 > BOX_BOTTOM) {
      doc.addPage()
      boxTop = 10
      drawBox(3, boxTop, 204, BOX_BOTTOM - boxTop, 0.05)
      rowY = boxTop + 19.1
    }

    const asnText = `${asn.asnId}${asn.asnYear ? '/' + asn.asnYear : ''}`
    const img = barcodeDataUrl(asnText, { width: 2, height: 35 })
    if (img) doc.addImage(img, 'PNG', BAR_X[col], rowY, BAR_W, BAR_H)

    const typeSloc = [docTypeOf(asn), asn.storageLocation].filter(Boolean).join('/')
    const lines = [
      `IBD:${asn.ibdNumber || ''}`,
      `ASN:${asnText}`,
      `PO:${asn.poNumber || ''}`,
      `Inv#:${asn.invoiceNumber || ''}`,
      `Inv Date:${fmtSapDate(asn.invoiceDateRaw)}`,
      typeSloc,
      `PLANT:${asn.plant || ''}`,
    ]
    setFont('normal', 9)
    lines.forEach((line, i) => {
      if (line) doc.text(line, COL_CENTER[col], rowY + 10.5 + i * LINE_STEP, { align: 'center' })
    })
  })

  // ── Open in a new tab (download if pop-ups are blocked) ──
  const filename = `Tracking_Number_${trackingNo.replace(/\//g, '_')}.pdf`
  const blobUrl = URL.createObjectURL(doc.output('blob'))
  if (newTab && !newTab.closed) {
    newTab.location.href = blobUrl
  } else {
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)

  return { filename, blobUrl }
}

export default generateShipmentNote
