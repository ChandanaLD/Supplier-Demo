import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import PageLayout from '../layouts/PageLayout.jsx'
import { asnApi } from '../services/api.js'

// Same limits as Create ASN: Avl. ASN Qty can never be more than Conf. Qty - ASN Created
const maxQty = (it) => Math.max(0, (Number(it.confirmedQty) || 0) - (Number(it.asnCreatedQty) || 0))
const isQtyInvalid = (it, qty) => {
  const q = parseFloat(qty)
  return !(q > 0) || q > maxQty(it) + 0.0001
}
const trimZeros = (v) => String(v ?? '').replace(/^0+/, '')
const money = (n) => Number(n || 0).toFixed(2)

const INPUT_CLS =
  'w-full h-8 px-3 border border-[#d1d5db] rounded text-[13px] bg-white outline-none focus:border-[#0a6ed1] focus:ring-1 focus:ring-[#0a6ed1] transition-all'
const READONLY_CLS =
  'w-full h-8 px-3 border border-[#e5e7eb] rounded text-[13px] bg-[#f3f4f6] text-[#4b5563] flex items-center'
const LABEL_CLS = 'block text-[12px] sm:text-[13px] font-semibold text-[#4b5563] mb-1'

function Dialog({ title, message, tone, onClose }) {
  const isError = tone === 'error'
  return (
    <div className="fixed inset-0 bg-black/40 z-[100] flex items-center justify-center px-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className={`text-[16px] font-bold mb-2 ${isError ? 'text-[#cc1c14]' : 'text-[#107e3e]'}`}>{title}</h3>
        <p className="text-[14px] text-[#6a6d70] mb-5 break-words">{message}</p>
        <button
          onClick={onClose}
          className="w-full h-9 text-[13px] font-semibold text-white bg-[#0a6ed1] rounded-lg hover:bg-[#085caf] cursor-pointer"
        >
          {isError ? 'Close' : 'OK'}
        </button>
      </div>
    </div>
  )
}

export default function EditAsn() {
  const navigate = useNavigate()
  const { asnNum } = useParams()

  const [asn, setAsn] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState(null) // { title, message, tone, onClose? }

  const [activeTab, setActiveTab] = useState('info')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [invoiceDate, setInvoiceDate] = useState('')
  const [UnplannedCost, setUnplannedCost] = useState('')
  const [UnplannedCostText, setUnplannedCostText] = useState('')
  const [qtys, setQtys] = useState({})
  const [newFiles, setNewFiles] = useState([])

  // Fill the form from the saved ASN (also used by the Discard button)
  const populate = (data) => {
    setInvoiceNumber(data.invoice && data.invoice.toUpperCase() !== 'DRAFT' ? data.invoice : '')
    setInvoiceDate(data.invoiceDateIso || '')
    setQtys(Object.fromEntries((data.items || []).map((it) => [it.itemNo, String(it.asnAvlQty)])))
    setNewFiles([])
    const cost = Number(data.unplannedCost) || 0
    setUnplannedCost(cost ? String(cost) : '')
    // Leave auto-filled text blank so it follows a changed cost
    setUnplannedCostText(data.unplannedCostText === cost.toFixed(2) ? '' : data.unplannedCostText || '')
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    asnApi
      .getAsn(asnNum)
      .then(async (data) => {
        if (cancelled) return
        if (!data) throw new Error(`ASN ${asnNum} was not found.`)
        if (data.status !== 'Draft ASN') throw new Error(`ASN ${asnNum} is not a draft and cannot be edited.`)
        setAsn(data)
        populate(data)
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [asnNum])

  const items = asn?.items || []

  // Invoice Value (Vendor) and Invoice Amount follow the edited quantities (same rule as Create ASN:
  // value = qty x supplier net price, amount = value + taxes; saved taxes are scaled with the quantity)
  const totals = useMemo(() => {
    let value = 0
    let amount = 0
    items.forEach((it) => {
      const q = parseFloat(qtys[it.itemNo]) || 0
      const old = Number(it.asnAvlQty) || 0
      const ratio = old > 0 ? q / old : 1
      const base = q * (Number(it.supplierNetPrice || it.netPrice) || 0)
      const tax = ((Number(it.igst) || 0) + (Number(it.cgst) || 0) + (Number(it.sgstUtgst) || 0)) * ratio
      value += base
      amount += base + tax
    })
    return { value, amount }
  }, [items, qtys])

  const handleUpdate = async () => {
    const bad = items.find((it) => isQtyInvalid(it, qtys[it.itemNo]))
    if (bad) {
      setDialog({
        tone: 'error',
        title: 'Error',
        message: `Item ${trimZeros(bad.poItem)} (schedule line ${bad.scheduleItem}): Draft ASN Qty must be greater than 0 and not more than ${maxQty(bad)}.`,
      })
      return
    }
    setSaving(true)
    try {
      await asnApi.updateDraft({
        asn,
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        unplannedCost: UnplannedCost,
        unplannedCostText: UnplannedCostText,
        items: items.map((it) => ({ itemNo: it.itemNo, avlAsnQty: parseFloat(qtys[it.itemNo]) || 0 })),
      })
      for (const file of newFiles) {
        await asnApi.uploadAttachment({ asnNum: asn.asnNum, fisYear: asn.fisYear, file })
      }
      setDialog({
        tone: 'success',
        title: 'ASN Updated',
        message: `Draft ASN ${asn.displayTitle || asn.asnNum} has been updated.`,
        onClose: () => navigate(`/?asn=${encodeURIComponent(asn.asnNum)}`),
      })
    } catch (err) {
      console.error('Update ASN failed:', err)
      setDialog({ tone: 'error', title: 'Update failed', message: err.message || 'Could not update the ASN.' })
    } finally {
      setSaving(false)
    }
  }

  const currentCompany = asn
    ? `${asn.companyCode || ''}${asn.companyCodeName ? ` (${asn.companyCodeName})` : ''}`
    : undefined
  const currentSupplier = asn?.vendor || asn?.supplierName || undefined
  const currentLocation = asn?.vendorAddress || asn?.supplierLocation || undefined

  const closeDialog = () => {
    const cb = dialog?.onClose
    setDialog(null)
    if (cb) cb()
  }

  const attachments = asn?.attachments || []

  return (
    <PageLayout companyCode={currentCompany} supplierName={currentSupplier} supplierLocation={currentLocation}>
      {dialog && <Dialog {...dialog} onClose={closeDialog} />}

      <div className="bg-[#f5f6f7] flex flex-col">
        {/* Top strip: back, title, actions */}
        <div className="relative flex flex-wrap items-center justify-between px-3 sm:px-6 py-2.5 border-b border-[#e5e7eb] bg-white gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-8 h-8 rounded border-2 border-[#0a6ed1] text-[#0a6ed1] flex items-center justify-center hover:bg-[#ebf5ff] transition-all flex-shrink-0 cursor-pointer"
            title="Back"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>

          <div className="sm:absolute sm:left-1/2 sm:transform sm:-translate-x-1/2 text-center select-none">
            <h1 className="text-[16px] sm:text-[18px] font-bold text-[#0f2d59] tracking-tight whitespace-nowrap">Edit ASN</h1>
          </div>

          <div className="flex items-center gap-2 z-10 ml-auto sm:ml-0">
            <button
              type="button"
              onClick={() => asn && populate(asn)}
              disabled={!asn || saving}
              title="Discard changes"
              className="w-8 h-8 rounded border-2 border-[#0a6ed1] text-[#0a6ed1] flex items-center justify-center hover:bg-[#ebf5ff] disabled:opacity-50 cursor-pointer"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 14L4 9l5-5" />
                <path d="M4 9h10a6 6 0 010 12h-3" />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleUpdate}
              disabled={!asn || saving}
              className="flex items-center gap-1.5 px-3.5 h-8 bg-[#0a6ed1] text-white text-[12px] sm:text-[13px] font-bold rounded hover:bg-[#085caf] transition-all shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Updating…' : 'Update'}
            </button>
          </div>
        </div>

        {loading && <div className="px-6 py-16 text-center text-[14px] text-[#6a6d70]">Loading…</div>}

        {!loading && error && (
          <div className="px-6 py-16 text-center">
            <p className="text-[14px] text-[#cc1c14] mb-4">{error}</p>
            <button
              onClick={() => navigate('/')}
              className="px-4 h-9 text-[13px] font-semibold text-white bg-[#0a6ed1] rounded-lg hover:bg-[#085caf] cursor-pointer"
            >
              Back to Advance Shipment Notes
            </button>
          </div>
        )}

        {!loading && !error && asn && (
          <>
            {/* Heading */}
            <div className="px-3 sm:px-6 pt-3 sm:pt-4 pb-1 sm:pb-2 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[17px] sm:text-[19px] font-black text-[#0f2d59] tracking-tight">
                  Purchase Order : {asn.purchaseOrder}
                </h2>
                <div className="text-[12px] sm:text-[13px] text-[#4b5563] mt-0.5">
                  Plant: {asn.plantName || asn.plant || ''}
                </div>
                <div className="text-[12px] sm:text-[13px] text-[#4b5563] mt-0.5">ASN : {asn.displayTitle || asn.asnNum}</div>
              </div>
              <div className="text-[17px] sm:text-[19px] font-black text-[#0f2d59]">{money(totals.amount)}</div>
            </div>

            {/* Invoice details */}
            <div className="px-3 sm:px-6 py-2 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
              <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
                <div>
                  <label className={LABEL_CLS}>Invoice Number:</label>
                  <input type="text" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className={INPUT_CLS} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Invoice Date:</label>
                  <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className={INPUT_CLS} />
                </div>
                <div>
                  <label className={LABEL_CLS}>
                    Invoice Amount: <span className="text-[#cc1c14]">*</span>
                  </label>
                  <div className={READONLY_CLS}>{money(totals.amount)}</div>
                </div>
              </div>
              <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
                <div>
                  <label className={LABEL_CLS}>Un-Planned Cost:</label>
                  <input type="number" min="0" step="0.01" value={UnplannedCost} onChange={(e) => setUnplannedCost(e.target.value)} className={INPUT_CLS} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Un-planned Cost Text:</label>
                  <input type="text" value={UnplannedCostText} onChange={(e) => setUnplannedCostText(e.target.value)} className={INPUT_CLS} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Invoice Value(Vendor):</label>
                  <div className={READONLY_CLS}>{money(totals.amount)}</div>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="px-3 sm:px-6 pt-3 flex items-end gap-6 border-b border-[#e5e7eb] bg-white">
              {[
                { key: 'info', label: 'Items' },
                { key: 'attachments', label: `Attachments (${attachments.length + newFiles.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`pb-2.5 px-1 text-[13px] font-semibold border-b-2 cursor-pointer transition-all ${
                    activeTab === t.key ? 'border-[#0a6ed1] text-[#0a6ed1]' : 'border-transparent text-[#6a6d70] hover:text-[#32363a]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab === 'info' && (
              <div className="px-3 sm:px-6 py-4">
                <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white shadow-sm">
                  <table className="w-full text-[13px]" style={{ minWidth: '980px' }}>
                    <thead>
                      <tr className="bg-[#fafbfc] border-b border-[#e5e7eb] text-[#4b5563]">
                        {['Item No.', 'Schedule line', 'Material', 'PO Qty.', 'Conf.Qty', 'Delivered Qty', 'ASN Created', 'Draft ASN Qty', 'Net Price', 'Packing Material Type', 'Packing Material Qty', 'SPQ'].map((h) => (
                          <th key={h} className="text-left font-semibold py-3 px-3 text-[12px] whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f3f8]">
                      {items.length === 0 && (
                        <tr>
                          <td colSpan={12} className="py-8 text-center text-[#6a6d70]">No items found for this ASN.</td>
                        </tr>
                      )}
                      {items.map((it) => {
                        const invalid = isQtyInvalid(it, qtys[it.itemNo])
                        return (
                          <tr key={it.itemNo} className="hover:bg-[#fafbfc]">
                            <td className="py-3 px-3">{trimZeros(it.poItem)}</td>
                            <td className="py-3 px-3">{it.scheduleItem}</td>
                            <td className="py-3 px-3">
                              <div className="font-bold text-[#32363a]">{it.materialCode}</div>
                              <div className="text-[#6a6d70]">{it.material}</div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">{money(it.poQty)} {it.unit}</td>
                            <td className="py-3 px-3 whitespace-nowrap">{money(it.confirmedQty)} {it.unit}</td>
                            <td className="py-3 px-3 whitespace-nowrap">{money(it.deliveredQty)} {it.unit}</td>
                            <td className="py-3 px-3 whitespace-nowrap">{money(it.asnCreatedQty)} {it.unit}</td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={qtys[it.itemNo] ?? ''}
                                onChange={(e) => setQtys((prev) => ({ ...prev, [it.itemNo]: e.target.value }))}
                                className={`w-24 h-8 px-2 border rounded text-[13px] outline-none focus:ring-1 ${
                                  invalid ? 'border-[#cc1c14] focus:ring-[#cc1c14]' : 'border-[#d1d5db] focus:border-[#0a6ed1] focus:ring-[#0a6ed1]'
                                }`}
                              />{' '}
                              {it.unit}
                              {invalid && <div className="text-[11px] text-[#cc1c14] mt-0.5">Max {maxQty(it)}</div>}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">{money(it.supplierNetPrice || it.netPrice)}</td>
                            <td className="py-3 px-3">{it.packagingType}</td>
                            <td className="py-3 px-3">{it.packingQty || ''}</td>
                            <td className="py-3 px-3">{it.spq}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'attachments' && (
              <div className="px-3 sm:px-6 py-4">
                <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 sm:p-5 shadow-sm max-w-xl">
                  <label className="inline-flex items-center px-3 h-8 text-[13px] font-semibold text-[#0a6ed1] border border-[#0a6ed1] rounded cursor-pointer hover:bg-[#ebf5ff]">
                    Add attachment
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        setNewFiles((prev) => [...prev, ...Array.from(e.target.files || [])])
                        e.target.value = ''
                      }}
                    />
                  </label>
                  <ul className="mt-4 flex flex-col gap-2">
                    {attachments.map((att, i) => (
                      <li key={`saved-${i}`} className="flex items-center justify-between gap-3 text-[13px] px-3 py-2 border border-[#e5e7eb] rounded-lg">
                        <button
                          type="button"
                          onClick={() => asnApi.downloadAttachment(asn.asnNum, asn.fisYear, att).catch((err) => setDialog({ tone: 'error', title: 'Download failed', message: err.message }))}
                          className="text-[#0a6ed1] font-semibold hover:underline truncate text-left cursor-pointer"
                        >
                          {att.name}
                        </button>
                        <span className="text-[11px] text-[#6a6d70] flex-shrink-0">Saved</span>
                      </li>
                    ))}
                    {newFiles.map((file, i) => (
                      <li key={`new-${i}`} className="flex items-center justify-between gap-3 text-[13px] px-3 py-2 border border-[#e5e7eb] rounded-lg">
                        <span className="truncate">{file.name}</span>
                        <button
                          type="button"
                          onClick={() => setNewFiles((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-[12px] font-semibold text-[#cc1c14] hover:underline cursor-pointer flex-shrink-0"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                    {attachments.length + newFiles.length === 0 && (
                      <li className="text-[13px] text-[#6a6d70]">No attachments yet. At least one attachment is needed to confirm this ASN.</li>
                    )}
                  </ul>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </PageLayout>
  )
}
