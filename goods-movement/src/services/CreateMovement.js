
const SRV = '/sap/opu/odata/sap/ZSB_TRACKING'
const ASN_ODATA_SRV = '/sap/opu/odata/sap/ZSB_PURCAHSE'
const HTTP_SRV = '/sap/bc/http/sap/ZHTTP_TRACKING'

export const authConfig = { loginId: '', loginType: '' }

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
  return `${sapDate.slice(0, 4)}-${sapDate.slice(4, 6)}-${sapDate.slice(6, 8)}`
}

export const fromSapDateDisplay = (sapDate) => {
  if (!sapDate || sapDate === '00000000') return ''
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const y = sapDate.slice(0, 4)
  const m = parseInt(sapDate.slice(4, 6), 10) - 1
  const d = parseInt(sapDate.slice(6, 8), 10)
  return `${months[m]} ${String(d).padStart(2, '0')}, ${y}`
}

export function getSapTimestamp(d = new Date()) {
  const pad = (n, len = 2) => String(n).padStart(len, '0')
  const y = d.getUTCFullYear()
  const m = pad(d.getUTCMonth() + 1)
  const day = pad(d.getUTCDate())
  const h = pad(d.getUTCHours())
  const min = pad(d.getUTCMinutes())
  const s = pad(d.getUTCSeconds())
  return `${y}${m}${day}${h}${min}${s}`
}

/**
 * Preserves exact ASN string as returned by SAP backend without stripping or slicing.
 */
export function formatAsnForSap(asnId) {
  if (!asnId) return ''
  return String(asnId).trim()
}

const getHeaders = () => ({
  Accept: 'application/json',
  Loginid: authConfig.loginId,
  Logintype: authConfig.loginType,
})

async function odata(path) {
  const res = await fetch(`${SRV}${path}`, {
    headers: getHeaders(),
    credentials: 'include',
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`OData ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

async function fetchCsrfToken() {
  try {
    const res = await fetch(`${SRV}/`, {
      method: 'GET',
      headers: { ...getHeaders(), 'X-CSRF-Token': 'Fetch' },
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

// MERGE (partial update) with If-Match *, refetch the CSRF token once on 403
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

function sortAsnsDesc(list) {
  return list.sort((a, b) => {
    const asnA = String(a.asnId || '').trim()
    const asnB = String(b.asnId || '').trim()
    if (!asnA && !asnB) return 0
    if (!asnA) return 1
    if (!asnB) return -1
    return asnB.localeCompare(asnA, undefined, { numeric: true, sensitivity: 'base' })
  })
}
// Supplier of an ASN from the PO header (same source as the page header)
async function getSupplierInfo(asn) {
  const get = async (entity, filter) => {
    const res = await fetch(
      `${ASN_ODATA_SRV}/${entity}?$filter=${encodeURIComponent(filter)}&$format=json`,
      { headers: getHeaders(), credentials: 'include' }
    )
    if (!res.ok) throw new Error(`${entity} ${res.status}`)
    return (await res.json()).d?.results || []
  }

  try {
    let po = String(asn.purchaseOrder || '').split(',')[0].trim()
    // ASN head has no PO: take it from the ASN items
    if (!po && asn.asnId) {
      const items = await get('ZP_PUR_ASN_ITEM', `Asnnumber eq '${asn.asnId}'`)
      po = String(items.find((i) => String(i.Purchaseorder || '').trim())?.Purchaseorder || '').trim()
    }
    if (!po) return null

    const [row] = await get('ZCDS_PURCHASE_HEADER', `PurchaseOrder eq '${po}'`)
    if (!row) return null
    return {
      code: String(row.Supplier || '').trim().replace(/^0+/, ''),
      name: String(row.SupplierFullName || '').trim(),
      location: String(row.supplieraddress || row.SupplierAddress || '').trim(),
    }
  } catch (err) {
    console.warn('[CreateMovement] Supplier lookup failed:', err.message)
    return null
  }
}
export const createMovementApi = {
  /**
   * ASN F4: reads only ZCDS_ACTIVE_ASN (ZSB_TRACKING). Per Nidhi (8 Dec) it returns only saved,
   * active ASNs and carries PO, plant, invoice, values, date, company, supplier and Asnyear,
   * so ZP_PUR_ASN_HEAD is no longer called here and there is no fallback.
   */
  async searchAsns({ search = '' } = {}) {
    try {
      const res = await fetch(`${SRV}/ZCDS_ACTIVE_ASN?$format=json&$top=100`, {
        headers: getHeaders(),
        credentials: 'include',
      })
      if (!res.ok) throw new Error(`ZCDS_ACTIVE_ASN returned ${res.status}`)
      const data = await res.json()
      const rows = data.d?.results || []

      let results = rows
        .map((r) => ({
          asnId: String(r.Asnnumber || r.AsnNo || '').trim(),
          asnYear: String(r.Asnyear || r.AsnYear || '').trim(),
          invoiceNumber: r.Invoice || '',
          invoiceAmount: parseFloat(r.Invoiceamount || '0') || 0,
          invoiceValue: parseFloat(r.Invoicevalue || '0') || 0,
          invoiceDate: r.Invoicedate || '',
          companyCode: r.Companycode || '1810',
          supplierCode: r.Suppliercode || r.Supplier || '',
          supplierName: r.SupplierFullName || r.Supplierfullname || r.SupplierName || '',
          supplierLocation: r.SupplierLocation || r.Supplieraddress || r.supplieraddress || '',
          purchaseOrder: r.Purchaseorder || '',
          plant: r.Plant || '',
          currency: 'INR',
          isActive: r.Isactive || 'X',
        }))
        .filter((a) => a.asnId)

      if (search.trim()) {
        const q = search.trim().toLowerCase()
        results = results.filter(
          (a) =>
            (a.asnId || '').toLowerCase().includes(q) ||
            (a.invoiceNumber || '').toLowerCase().includes(q) ||
            (a.purchaseOrder || '').toLowerCase().includes(q) ||
            (a.supplierCode || '').toLowerCase().includes(q) ||
            (a.plant || '').toLowerCase().includes(q)
        )
      }
      return sortAsnsDesc(results)
    } catch (err) {
      console.warn('[CreateMovement.searchAsns] ZCDS_ACTIVE_ASN fetch error:', err.message)
      return []
    }
  },

  async getFixedBin(asnId, asnYear) {
    try {
      const cleanAsn = String(asnId).slice(0, 20)
      const filter = encodeURIComponent(`AsnNo eq '${cleanAsn}'`)
      const data = await odata(`/ZP_TRACKING_ASN?$filter=${filter}`)
      const res = (data.d?.results || []).map((raw) => ({
        asnNo: raw.AsnNo || '',
        fixedBin: 'BIN-SR-01',
        plant: 'SR01',
        warehouseNo: 'WH1',
        storageType: '001',
      }))
      if (res.length > 0) return res
    } catch (err) {
      console.warn('[CreateMovement.getFixedBin] Live fetch failed:', err.message)
    }

    return []
  },

  /**
   * Step 1: POST to custom HTTP service /sap/bc/http/sap/ZHTTP_TRACKING
   * with type='T' to generate official TrackingId from SAP backend number range
   */
  async postCreateMovementHttp(form, createdMs = Date.now()) {
    const primaryAsn = form.asnNums?.[0] || {}
    const companyCode = form.companyCode || primaryAsn.companyCode || '1810'
    const supplierCode = String(primaryAsn.supplierCode || form.supplierCode || '').trim()
    const supplierName = form.supplierName || primaryAsn.supplierName || ''
    const supplierLocation = form.supplierLocation || primaryAsn.supplierLocation || ''

    const ewayDateSap = toSapDate(form.ewayBillDate)

    const payload = {
      type: 'T',
      Type: 'T',
      head: {
        CompanyCode: companyCode,
        Supplier: supplierCode,
        SupplierName: supplierName,
        SupplierLocation: supplierLocation,
        TransportMode: form.transportMode || 'By Road',
        EwayBillNo: form.ewayBillNo || '',
        EwayBillDate: ewayDateSap,
        TransporterName: form.transporterName || '',
        DriverName: form.driverName || '',
        ContactNumber: form.contactNumber || '',
        VehicleRegNo: form.vehicleRegNo || '',
        PollutionCertFlag: !!form.pollutionCertificateApplicable,
        SafetyEquipmentFlag: !!form.safetyEquipments,
        SafetyGuardFlag: !!form.safetyGuardForMaterial,
        Status: 'Yet to Ship',
        // Creation date/time (UTC); the same moment is saved on ZP_TRACKING_HEAD below
        CreatedAt: getSapTimestamp(new Date(createdMs)),
      },
      asn: (form.asnNums || []).map((a) => ({
        Invoice: a.invoiceNumber || '',
        Companycode: a.companyCode || companyCode,
        Suppliercode: a.supplierCode || supplierCode,
        Asnnumber: a.asnId || '',
        Purchaseorder: a.purchaseOrder || '',
        Plant: a.plant || '',
        Invoicedate: toSapDate(a.invoiceDate),
        Invoiceamount: String(a.invoiceAmount || '0.00'),
        Invoicevalue: String(a.invoiceValue || a.invoiceAmount || '0.00'),
        Isactive: a.isActive || 'X',
      })),
    }

    console.log('[GoodsMovement] Calling HTTP service:', HTTP_SRV, payload)

    let res
    try {
      res = await fetch(HTTP_SRV, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Loginid: authConfig.loginId,
          Logintype: authConfig.loginType,
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
    } catch {
      // Retry without query parameter if needed
      res = await fetch('/sap/bc/http/sap/ZHTTP_TRACKING', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Loginid: authConfig.loginId,
          Logintype: authConfig.loginType,
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
    }

    const text = await res.text().catch(() => '')
    let data = {}
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { message: text }
    }

    if (!res.ok) {
      throw new Error(
        data?.message ||
        data?.error?.message?.value ||
        `HTTP service failed (${res.status}): ${text.slice(0, 200)}`
      )
    }

    const respData = data.d || data
    console.log('[GoodsMovement] HTTP service response:', respData)

    // 1. Check exact & common property variations (including lowercase 'trackingnumber' from SAP)
    let rawTrackingNumber = String(
      respData.trackingnumber ||
      respData.TRACKINGNUMBER ||
      respData.TrackingNumber ||
      respData.TRACKING_ID ||
      respData.TrackingId ||
      respData.trackingId ||
      respData.tracking_id ||
      respData.TrackingNo ||
      respData.TrackNo ||
      respData.tracking_no ||
      respData.ASNNUMBER ||
      ''
    ).trim()

    // 2. Case-insensitive key lookup across all returned properties
    if (!rawTrackingNumber && typeof respData === 'object' && respData !== null) {
      for (const [k, v] of Object.entries(respData)) {
        const lowerKey = k.toLowerCase().replace(/[^a-z0-9]/g, '')
        if (
          lowerKey === 'trackingnumber' ||
          lowerKey === 'trackingid' ||
          lowerKey === 'trackingno' ||
          lowerKey === 'trackno'
        ) {
          rawTrackingNumber = String(v || '').trim()
          if (rawTrackingNumber) break
        }
      }
    }

    // 3. Fallback regex extraction from message (e.g. "Tracking Number 0000000007 created successfully")
    if (!rawTrackingNumber && respData.message) {
      const match = String(respData.message).match(/Tracking\s+Number\s+([A-Za-z0-9_-]+)/i)
      if (match && match[1]) {
        rawTrackingNumber = match[1].trim()
      }
    }

    return {
      trackingNumber: rawTrackingNumber,
      raw: respData,
    }
  },

  /**
   * Create Movement:
   * 1. Trigger HTTP service /sap/bc/http/sap/ZHTTP_TRACKING with type='I'
   * 2. Obtain official backend-generated TrackingId
   * 3. Persist to OData ZP_TRACKING_HEAD and ZP_TRACKING_ASN
   */
  async createMovement(form) {
    const year = String(new Date().getFullYear())
    // One creation timestamp for the HTTP call, ZP_TRACKING_HEAD and ZP_TRACKING_ASN
    const createdMs = Date.now()
    const info = await getSupplierInfo(form.asnNums?.[0] || {})
    const enrichedForm = {
      ...form,
      supplierName: info?.name || form.supplierName || '',
      supplierLocation: info?.location || form.supplierLocation || '',
    }

    // 1. Call HTTP service
    let httpResult
    try {
      httpResult = await this.postCreateMovementHttp(enrichedForm, createdMs)
    } catch (httpErr) {
      console.error('[CreateMovement] HTTP service error:', httpErr)
      throw new Error(`Tracking number generation failed: ${httpErr.message}`)
    }

    const generatedTrackNo = String(httpResult.trackingNumber || '').trim().slice(0, 10)
    if (!generatedTrackNo) {
      throw new Error('HTTP service did not return a valid tracking number.')
    }

    const primaryAsn = form.asnNums?.[0] || {}
    const companyCode = form.companyCode || primaryAsn.companyCode || '1810'
    const supplierCode = String(primaryAsn.supplierCode || form.supplierCode || info?.code || '').trim()
    const supplierName = enrichedForm.supplierName || primaryAsn.supplierName || ''
    const supplierLocation = enrichedForm.supplierLocation || primaryAsn.supplierLocation || ''

    // 2. Persist to OData ZP_TRACKING_HEAD and ZP_TRACKING_ASN
    const saveErrors = []
    try {
      const token = await fetchCsrfToken()
      const headPayload = {
        TrackingId: generatedTrackNo,
        Trackingyear: year, // backend meeting 3 Dec: Trackingyear on ZP_TRACKING_HEAD
        CompanyCode: companyCode,
        // Plant of the selected ASN (ZCDS_ACTIVE_ASN); Plant added to ZP_TRACKING_HEAD 8 Dec (max 4)
        Plant: String(primaryAsn.plant || '').trim().slice(0, 4),
        Supplier: supplierCode,
        SupplierName: supplierName,
        SupplierLocation: supplierLocation,
        TransportMode: form.transportMode || 'By Road',
        EwayBillNo: form.ewayBillNo || '',
        EwayBillDate: form.ewayBillDate ? `/Date(${new Date(form.ewayBillDate).getTime()})/` : `/Date(${Date.now()})/`,
        TransporterName: form.transporterName || '',
        DriverName: form.driverName || '',
        ContactNumber: form.contactNumber || '',
        VehicleRegNo: form.vehicleRegNo || '',
        PollutionCertFlag: !!form.pollutionCertificateApplicable,
        SafetyEquipmentFlag: !!form.safetyEquipments,
        SafetyGuardFlag: !!form.safetyGuardForMaterial,
        Status: 'Yet to Ship',
        // ZP_TRACKING_HEAD-CreatedAt (Edm.DateTimeOffset); SAP does not fill it. Read by the ASN app's
        // Shipment tab (Creation Date / Creation Time) and GM's Created date
        CreatedAt: `/Date(${createdMs})/`,
      }

      const res = await fetch(`${SRV}/ZP_TRACKING_HEAD`, {
        method: 'POST',
        headers: {
          ...getHeaders(),
          'Content-Type': 'application/json',
          'X-CSRF-Token': token,
        },
        credentials: 'include',
        body: JSON.stringify(headPayload),
      })

      if (res.ok) {
        // Save ASN associations to ZP_TRACKING_ASN, with the ASN amount (invoice amount entered at
        // ASN creation) so Gate In / Gate Out can show the Total ASN Amount (backend meeting 3 Dec)
        for (const asn of form.asnNums || []) {
          const formattedAsnNo = formatAsnForSap(asn.asnId)
          try {
            const asnRes = await fetch(`${SRV}/ZP_TRACKING_ASN`, {
              method: 'POST',
              headers: {
                ...getHeaders(),
                'Content-Type': 'application/json',
                'X-CSRF-Token': token,
              },
              credentials: 'include',
              body: JSON.stringify({
                TrackingId: generatedTrackNo,
                AsnNo: formattedAsnNo,
                Asnamount: (parseFloat(asn.invoiceValue ?? asn.invoiceAmount) || 0).toFixed(2),
                CreatedBy: authConfig.loginId || '',
                CreatedAt: `/Date(${createdMs})/`,
                Iscancelled: '',
              }),
            })
            if (!asnRes.ok) {
              const errText = await asnRes.text().catch(() => '')
              saveErrors.push(`ASN ${formattedAsnNo}: HTTP ${asnRes.status} ${errText.slice(0, 200)}`)
            }
          } catch (e) {
            saveErrors.push(`ASN ${formattedAsnNo}: ${e.message}`)
          }
        }
      } else {
        const errText = await res.text().catch(() => '')
        saveErrors.push(`tracking header: HTTP ${res.status} ${errText.slice(0, 200)}`)
      }
    } catch (odataErr) {
      saveErrors.push(odataErr.message)
    }

    // The tracking number already exists in SAP: say so instead of hiding the failed save
    if (saveErrors.length) {
      console.error('[CreateMovement] OData save failed:', saveErrors)
      throw new Error(
        `Tracking number ${generatedTrackNo}/${year} was generated in SAP, but saving it failed (${saveErrors.join('; ')}). Please contact support before creating it again.`
      )
    }

    return {
      trackingId: `${generatedTrackNo}/${year}`,
      trackNo: generatedTrackNo,
      year,
      message: `Movement No. ${generatedTrackNo}/${year} created successfully`,
    }
  },

  /**
   * Edit (Yet to Ship only): MERGE the changed header fields onto the EXISTING ZP_TRACKING_HEAD row.
   * Never POSTs, so no new tracking number is created (that would give a duplicate-key error).
   * ASNs are locked in edit mode, so ZP_TRACKING_ASN is not touched.
   * Returns { changed: false } when nothing was changed.
   */
  async updateMovement(tracking, form, originalForm) {
    const rawTrackNo = String(tracking.id || tracking.trackingNo || '').split('/')[0].trim().slice(0, 10)
    const year = tracking.year || String(tracking.id || '').split('/')[1] || ''
    if (!rawTrackNo) throw new Error('Tracking number is missing.')

    const toPayload = (f) => ({
      TransportMode: f.transportMode || '',
      EwayBillNo: (f.ewayBillNo || '').trim(),
      EwayBillDate: f.ewayBillDate ? `/Date(${new Date(f.ewayBillDate).getTime()})/` : null,
      TransporterName: (f.transporterName || '').trim(),
      DriverName: (f.driverName || '').trim(),
      ContactNumber: (f.contactNumber || '').trim(),
      VehicleRegNo: (f.vehicleRegNo || '').trim(),
      PollutionCertFlag: !!f.pollutionCertificateApplicable,
      SafetyEquipmentFlag: !!f.safetyEquipments,
      SafetyGuardFlag: !!f.safetyGuardForMaterial,
    })

    const next = toPayload(form)
    const before = originalForm ? toPayload(originalForm) : {}
    const changes = {}
    for (const [k, v] of Object.entries(next)) {
      if (v !== before[k]) changes[k] = v
    }
    // A cleared date is left as it was (create always writes one)
    if (changes.EwayBillDate === null) delete changes.EwayBillDate

    const result = { trackingId: year ? `${rawTrackNo}/${year}` : rawTrackNo, trackNo: rawTrackNo, year }
    if (Object.keys(changes).length === 0) return { ...result, changed: false }

    try {
      await odataMerge(`/ZP_TRACKING_HEAD('${encodeURIComponent(rawTrackNo)}')`, changes)
    } catch (err) {
      throw new Error(`Saving tracking ${rawTrackNo} failed: ${err.message}`)
    }
    return { ...result, changed: true }
  },
}

export default createMovementApi
