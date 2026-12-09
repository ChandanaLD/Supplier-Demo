import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import PageLayout from '../layouts/PageLayout.jsx'
import ValueHelpDialog from '../components/ValueHelpDialog.jsx'
import {
  goodsReceiptApi,
  authConfig,
  validateReceipt,
  shortQtyOf,
} from '../services/GoodsReceipt.js'
import { useUser } from '../context/UserContext.jsx'
import {
  Search, X, CheckCircle2, AlertTriangle, RefreshCw, ChevronUp, ChevronDown, Info,
  Save, PackageSearch,
} from 'lucide-react'

const fmtAmount = (v) =>
  Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtQty = (v) =>
  Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
const toNum = (v) => parseFloat(String(v ?? '').replace(/,/g, '').trim()) || 0
const itemNo = (v) => String(v || '').replace(/^0+/, '') || String(v || '')

// GR status pill (same palette as Gate In / Gate Out)
const statusPill = (status) =>
  String(status).toLowerCase().includes('partial')
    ? 'bg-[#eff6ff] text-[#0a6ed1] border border-[#bfdbfe]'
    : 'bg-[#ecfdf5] text-[#107e3e] border border-[#a7f3d0]'

// ═══════════════════════════════════════════════════════════════
// ASN LOOKUP DIALOG ("Enter ASN Number")
// ═══════════════════════════════════════════════════════════════
function AsnLookupDialog({ initialValue = '', canClose, onLoaded, onCancel, onError }) {
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const inputRef = useRef(null)
  const loadAsns = useCallback(() => goodsReceiptApi.searchAsnsForGr(), [])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const submit = async (input = value) => {
    if (loading) return
    if (!String(input).trim()) {
      setError('Please enter an ASN number.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await goodsReceiptApi.getAsn(input)
      onLoaded(data)
    } catch (err) {
      setLoading(false)
      const msg = err.message || 'Could not load the ASN.'
      // Format mistakes and unknown numbers stay inline; business errors (e.g. GR already done) come as a popup
      if (/must|Please enter|does not exist/i.test(msg)) setError(msg)
      else onError(msg)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px] animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[420px] border border-[#e5e5e5] overflow-hidden animate-scale">
        {/* Header */}
        <div className="relative px-5 py-3.5 border-b border-[#e5e5e5] bg-[#fafafa] text-center">
          <h3 className="text-[15px] font-bold text-[#1f2937]">Enter ASN Number</h3>
          {canClose && !loading && (
            <button
              type="button"
              onClick={onCancel}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#64748b] hover:text-[#1f2937] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
              title="Close"
            >
              <X size={17} />
            </button>
          )}
        </div>

        {/* Body */}
        <form
          className="px-5 pt-4 pb-5 max-h-[calc(100dvh-7rem)] overflow-y-auto"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label htmlFor="gr-asn" className="block text-[12.5px] font-semibold text-[#475569] mb-1.5">
            ASN Number: <span className="text-[#cc1c14]">*</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="gr-asn"
              ref={inputRef}
              type="text"
              autoComplete="off"
              value={value}
              placeholder="ASN Number"
              onChange={(e) => {
                setValue(e.target.value)
                setError('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'F4') {
                  e.preventDefault()
                  setHelpOpen(true)
                }
              }}
              className={`w-full h-10 pl-3 pr-9 text-[14px] font-semibold tracking-wide border rounded-lg bg-white placeholder:italic placeholder:font-normal placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 transition-all ${
                error
                  ? 'border-[#cc1c14] focus:ring-[#cc1c14]/15'
                  : 'border-[#d9d9d9] focus:border-[#0a6ed1] focus:ring-[#0a6ed1]/15'
              }`}
            />
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              disabled={loading}
              aria-label="Value help"
              title="Value help (F4)"
              className="absolute right-1.5 w-7 h-7 flex items-center justify-center rounded-md text-[#64748b] hover:text-[#0a6ed1] hover:bg-[#eff6ff] transition-colors cursor-pointer"
            >
              <Search size={15} />
            </button>
          </div>
          <p className="text-[11px] text-[#6a6d70] mt-1.5">Enter the ASN number or press F4 for value help.</p>

          {error && (
            <div className="mt-3 flex items-start gap-2 px-3 py-2 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-[12.5px] text-[#cc1c14]">
              <AlertTriangle size={15} className="flex-shrink-0 mt-[1px]" />
              <span className="leading-snug">{error}</span>
            </div>
          )}

          {/* Footer */}
          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="submit"
              disabled={loading}
              className="flex items-center justify-center gap-2 min-w-[96px] px-4 h-9 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : null}
              {loading ? 'Loading…' : 'Submit'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="px-4 h-9 text-[13px] font-semibold text-[#cc1c14] bg-[#fdecef] hover:bg-[#fbd9df] rounded-lg transition-all cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>

      {helpOpen && (
        <ValueHelpDialog
          title="Select ASN Number"
          columns={[
            { key: 'id', label: 'ASN Number' },
            { key: 'tracking', label: 'Tracking Number' },
            { key: 'purchaseOrder', label: 'Purchase Order' },
            { key: 'invoice', label: 'Invoice No' },
          ]}
          load={loadAsns}
          onSelect={(row) => {
            setHelpOpen(false)
            setValue(row.id)
            submit(row.id)
          }}
          onClose={() => setHelpOpen(false)}
        />
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// CONFIRM POST DIALOG (full receipt or short GRN)
// ═══════════════════════════════════════════════════════════════
function ConfirmPostDialog({ asn, receipt, loading, onConfirm, onCancel }) {
  const short = receipt.isShort
  const tone = short
    ? { color: '#e76500', tint: '#fff7ed', border: '#fed7aa', Icon: AlertTriangle }
    : { color: '#0a6ed1', tint: '#eff6ff', border: '#bfdbfe', Icon: Save }
  const { Icon } = tone

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px] animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[460px] max-h-[calc(100dvh-2rem)] border border-[#e5e5e5] overflow-hidden flex flex-col animate-scale">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 flex-shrink-0 rounded-lg flex items-center justify-center border"
              style={{ backgroundColor: tone.tint, color: tone.color, borderColor: tone.border }}
            >
              <Icon size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-bold text-[#0f2d59] leading-tight">
                {short ? 'Short GRN' : 'Confirm Goods Receipt'}
              </h3>
              <p className="text-[11px] text-[#64748b] truncate">Goods receipt against the inbound delivery</p>
            </div>
          </div>
          {!loading && (
            <button
              type="button"
              onClick={onCancel}
              className="text-[#64748b] hover:text-[#1f2937] p-1 rounded-lg transition-colors cursor-pointer flex-shrink-0"
              title="Close"
            >
              <X size={17} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 overflow-y-auto min-h-0">
          <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#f1f5f9] rounded-lg border border-[#e2e8f0]">
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">ASN Number</span>
              <span className="text-[14px] font-extrabold text-[#0f2d59]">{asn.asnId}</span>
            </div>
            <div className="min-w-0 text-right">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">Purchase Order</span>
              <span className="text-[13px] font-bold text-[#1f2937]">{asn.purchaseOrder || '—'}</span>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#e2e8f0] p-3 text-[11.5px] leading-relaxed">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Field label="IBD Number" value={asn.ibdNumber} />
              <Field label="Gate Entry Number" value={asn.gateEntryNo} />
              <Field label="GR Qty." value={fmtQty(receipt.totalGr)} />
              <Field label="Short Supply Qty" value={fmtQty(receipt.totalShort)} danger={short} />
            </div>

            {short && (
              <div className="mt-2.5 pt-2 border-t border-[#f1f5f9] space-y-1">
                {receipt.shortLines.map((l) => (
                  <div key={l.item} className="flex items-center justify-between gap-3 text-[11.5px]">
                    <span className="min-w-0 truncate text-[#334155]">
                      <span className="font-semibold text-[#1f2937]">{l.material}</span> · Item {itemNo(l.item)}
                    </span>
                    <span className="flex-shrink-0 text-[#475569]">
                      {fmtQty(l.grQty)} / {fmtQty(l.asnQty)} {l.unit}
                      <span className="ml-1.5 font-semibold text-[#cc1c14]">-{fmtQty(l.shortQty)}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            className="flex items-start gap-2 p-2.5 rounded-lg border text-[12.5px] leading-snug text-[#334155]"
            style={{ backgroundColor: tone.tint, borderColor: tone.border }}
          >
            <Info size={14} className="flex-shrink-0 mt-[2px]" style={{ color: tone.color }} />
            <span>
              {short ? (
                <>
                  <span className="font-semibold">Short GRN, do you want to continue?</span> Only one goods receipt is posted per ASN. The short quantity becomes available again for ASN creation in Purchase Order / Schedule Release.
                </>
              ) : (
                <span className="font-semibold">Post Goods Receipt?</span>
              )}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#f8fafc] border-t border-[#e2e8f0] flex items-center justify-end gap-2.5 flex-shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-3.5 h-9 text-[12.5px] font-semibold text-[#475569] hover:bg-[#f1f5f9] rounded-lg transition-all cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="flex items-center gap-1.5 px-4 h-9 text-[12.5px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all disabled:opacity-60 cursor-pointer"
          >
            {loading ? <RefreshCw size={13} className="animate-spin" /> : <Save size={14} />}
            {loading ? 'Posting…' : short ? 'Continue' : 'Post Goods Receipt'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value, danger = false }) {
  return (
    <div className="min-w-0">
      <span className="text-[#64748b] block text-[10.5px]">{label}</span>
      <span className={`font-semibold truncate block ${danger ? 'text-[#cc1c14]' : 'text-[#1e293b]'}`} title={value || '—'}>
        {value || '—'}
      </span>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// RESULT DIALOG (Success / Error)
// ═══════════════════════════════════════════════════════════════
function ResultDialog({ type, title, message, onClose, onRetry, retrying = false }) {
  const ok = type === 'success'
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 border border-[#e5e5e5] text-center animate-scale">
        <div
          className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm ${
            ok ? 'bg-[#ecfdf5] text-[#107e3e]' : 'bg-[#fce8e6] text-[#cc1c14]'
          }`}
        >
          {ok ? <CheckCircle2 size={32} /> : <AlertTriangle size={32} />}
        </div>
        <h3 className="text-[17px] font-bold text-[#1f2937] mb-2">
          {title || (ok ? 'Processed Successfully!' : 'Action Failed')}
        </h3>
        <p className="text-[13.5px] text-[#475569] leading-relaxed mb-6 break-words">
          {message}
        </p>
        {onRetry && (
          <button
            type="button"
            disabled={retrying}
            onClick={onRetry}
            className="w-full h-10 mb-2.5 flex items-center justify-center gap-2 text-[13.5px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-60"
          >
            {retrying && <RefreshCw size={14} className="animate-spin" />}
            {retrying ? 'Saving…' : 'Retry saving'}
          </button>
        )}
        <button
          type="button"
          autoFocus
          disabled={retrying}
          onClick={onClose}
          className={`w-full h-10 text-[13.5px] font-semibold rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-60 ${
            ok
              ? 'text-white bg-[#107e3e] hover:bg-[#0d6632]'
              : onRetry
                ? 'text-[#475569] bg-[#f1f5f9] hover:bg-[#e2e8f0]'
                : 'text-white bg-[#0a6ed1] hover:bg-[#085caf]'
          }`}
        >
          {onRetry ? 'Close' : 'OK'}
        </button>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
export default function GoodsReceipt() {
  const { user, loginId, loginType } = useUser()

  authConfig.loginId = loginId
  authConfig.loginType = loginType
  authConfig.userName = user?.name || ''

  const [asn, setAsn] = useState(null)
  const [lines, setLines] = useState([]) // editable item rows
  const [recipient, setRecipient] = useState('')
  const [storageLocs, setStorageLocs] = useState([])
  const [posted, setPosted] = useState(null) // { grNumber, grYear, grStatus, message }

  const [lookupOpen, setLookupOpen] = useState(true)
  // Phones and short (landscape) screens: start with the header details collapsed
  const isCompactScreen = () => typeof window !== 'undefined' && (window.innerWidth < 640 || window.innerHeight < 800)
  const [detailsExpanded, setDetailsExpanded] = useState(true)

  const [confirmReceipt, setConfirmReceipt] = useState(null) // result of validateReceipt
  const [posting, setPosting] = useState(false)
  const [result, setResult] = useState(null) // { type, title, message, retryErr? }
  const [retrying, setRetrying] = useState(false)

  // Storage locations of the plant for the S.Loc. value help
  useEffect(() => {
    if (!asn?.plant) return
    let alive = true
    goodsReceiptApi
      .getStorageLocations(asn.plant)
      .then((list) => alive && setStorageLocs(list))
      .catch(() => alive && setStorageLocs([]))
    return () => {
      alive = false
    }
  }, [asn?.plant])

  const handleLoaded = (data) => {
    setAsn(data)
    setLines(data.items.map((it) => ({ ...it, grQtyInput: '' })))
    setRecipient(data.recipient || '')
    setPosted(null)
    setLookupOpen(false)
    // Start collapsed on small screens so the items are visible without scrolling
    setDetailsExpanded(true)
  }

  const updateLine = (item, patch) =>
    setLines((prev) => prev.map((l) => (l.item === item ? { ...l, ...patch } : l)))

  // Totals row (like reference)
  const totals = useMemo(() => {
    const t = { asn: 0, gr: 0, physical: 0, short: 0, packaging: 0 }
    for (const l of lines) {
      t.asn += l.asnQty
      t.gr += toNum(l.grQtyInput)
      t.physical += l.physicalQty
      t.short += shortQtyOf(l.asnQty, l.grQtyInput)
      t.packaging += l.packagingQty
    }
    return t
  }, [lines])

  const handlePostClick = () => {
    const receipt = validateReceipt(
      asn,
      lines.map((l) => ({ ...l, grQty: l.grQtyInput })),
    )
    if (receipt.error) {
      setResult({ type: 'error', title: 'Error', message: receipt.error })
      return
    }
    setConfirmReceipt(receipt)
  }

  const handleConfirm = async () => {
    if (!asn || !confirmReceipt || posting) return
    setPosting(true)
    try {
      const res = await goodsReceiptApi.postGoodsReceipt(asn, confirmReceipt, recipient)
      setConfirmReceipt(null)
      setPosted(res)
      setResult({ type: 'success', title: 'Goods Receipt Completed!', message: res.message })
    } catch (err) {
      console.error('[GoodsReceipt.post]', err)
      setConfirmReceipt(null)
      // GR posted in SAP but the table update failed: lock the screen, offer "Retry saving"
      if (err.done) setPosted(err.done)
      setResult({
        type: 'error',
        title: 'Error',
        message: err.message || 'Something went wrong. Please try again.',
        retryErr: err.pending ? err : null,
      })
    } finally {
      setPosting(false)
    }
  }

  const handleRetrySave = async () => {
    if (!result?.retryErr || retrying) return
    setRetrying(true)
    try {
      const res = await goodsReceiptApi.retryPending(result.retryErr, asn)
      setResult({ type: 'success', title: 'Goods Receipt Completed!', message: res?.message || 'Saved successfully.' })
    } catch (err) {
      setResult((r) => ({ ...r, message: err.message, retryErr: err.pending ? err : r.retryErr }))
    } finally {
      setRetrying(false)
    }
  }

  // Back: from a loaded ASN to the ASN popup (next ASN); with none loaded → portal
  const handleBack = () => {
    setAsn(null)
    setPosted(null)
    setLookupOpen(true)
  }

  const a = asn
  const locked = !!posted
  const personResponsible = user?.name || a?.personResponsible || ''

  const headerActions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setLookupOpen(true)}
        className="w-8 h-8 flex items-center justify-center rounded-full text-[#374151] hover:bg-[#f3f4f6] hover:text-[#0a6ed1] transition-colors cursor-pointer"
        title="Search ASN number"
        aria-label="Search ASN number"
      >
        <Search size={18} />
      </button>
    </div>
  )

  return (
    <PageLayout
      companyCode={a?.headerCompany || ''}
      supplierName={a?.headerSupplier || ''}
      supplierLocation={a?.headerLocation || ''}
      headerActions={headerActions}
      onBack={a ? handleBack : undefined}
    >
      <div className="bg-[#f3f6fb] flex-1 flex flex-col h-full min-h-0 overflow-hidden font-sans">
        {a ? (
          <main className="flex-1 flex flex-col min-h-0 h-full w-full bg-white overflow-hidden">
            {/* Title strip (like reference) */}
            <div className="flex-shrink-0 px-4 py-2 border-b border-[#e4e9f1] bg-white text-center text-[12.5px] sm:text-[13.5px] font-semibold text-[#1f2937] truncate">
              ASN - {a.asnId}
            </div>

            {/* Everything above the footer scrolls together */}
            <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
              {/* ═══════════════ Purchase order header ═══════════════ */}
              <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-4 border-b border-[#e4e9f1] bg-white flex-shrink-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5c6880] mb-0.5">
                      Purchase Order
                    </span>
                    <h1 className="text-[20px] sm:text-[24px] font-extrabold text-[#0f2d59] tracking-tight leading-tight">
                      Purchase Order - {a.purchaseOrder}
                    </h1>
                    <div className="text-[12px] sm:text-[13px] text-[#475569] font-medium mt-1 break-words" title={a.vendor}>
                      Vendor - <span className="text-[#1f2937] font-semibold">{a.vendor}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 flex-shrink-0">
                    {posted && (
                      <span className={`hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11.5px] font-bold whitespace-nowrap ${statusPill(posted.grStatus)}`}>
                        {posted.grStatus}
                      </span>
                    )}
                    <div className="text-right whitespace-nowrap leading-tight">
                      <span className="text-[20px] sm:text-[24px] font-extrabold text-[#107e3e]">{fmtAmount(a.asnValue)}</span>{' '}
                      <span className="text-[11px] font-bold text-[#5c6880] uppercase">{a.currency}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailsExpanded((p) => !p)}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-[#0a6ed1] bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe]/60 transition-all cursor-pointer active:scale-95"
                      title={detailsExpanded ? 'Expand details' :'Collapse details' }
                      aria-label={detailsExpanded ? 'Expand details' :'Collapse details'}
                    >
                      {detailsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>
                {posted && (
                  <span className={`sm:hidden mt-2 inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusPill(posted.grStatus)}`}>
                    {posted.grStatus}
                  </span>
                )}

                {/* Collapsible metadata */}
                <div
                  className={`transition-all duration-300 ease-in-out overflow-hidden ${
                    detailsExpanded ? 'max-h-[900px] opacity-100 mt-3 pt-3 border-t border-[#f1f5f9]' : 'max-h-0 opacity-0'
                  }`}
                >
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-4 sm:gap-x-8 gap-y-2 sm:gap-y-1 text-[11.5px] sm:text-[12.5px] text-[#4b5563]">
                    <div className="contents lg:block lg:space-y-1 min-w-0">
                      <Meta label="Plant" value={a.plantDisplay} />
                      <Meta label="Invoice No." value={a.invoiceNumber} />
                      <Meta label="Invoice Date" value={a.invoiceDate} />
                      <Meta label="Movement Type" value="(105)" />
                    </div>
                    <div className="contents lg:block lg:space-y-1 min-w-0">
                      <Meta label="Tracking Number" value={a.trackingId} />
                      <Meta label="Shipment Date" value={a.shipmentDate} />
                      <Meta label="Gate Entry Date" value={a.gateEntryDate} />
                      <Meta label="Tax Mismatch" value={a.taxMismatch ? 'Yes' : 'No'} strong />
                    </div>
                    <div className="contents lg:block lg:space-y-1 min-w-0">
                      <Meta label="Gate Entry Number" value={a.gateEntryNo} />
                      <Meta label="Invoice Amount" value={fmtAmount(a.invoiceAmount)} />
                      <Meta label="Invoice Value(Vendor)" value={fmtAmount(a.invoiceValue)} valueClass="text-[#cc1c14]" />
                    </div>
                  </div>
                </div>
              </div>

              {/* ═══════════════ Header Details (Modern Card) ═══════════════ */}
              <section className="px-4 sm:px-6 lg:px-8 pt-4 pb-2 bg-white flex-shrink-0">
                <div className="rounded-xl border border-[#e4e9f1] bg-[#f8fafc]/70 p-4">
                  <h2 className="text-[14px] font-bold text-[#0f2d59] mb-3">
                    Header Details
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <FormRow label="Eway Bill" htmlFor="gr-eway">
                      <input
                        id="gr-eway"
                        type="text"
                        readOnly
                        value={a.ewayBill || '—'}
                        className="w-full h-9 px-3 text-[12.5px] font-medium text-[#475569] bg-white border border-[#e2e8f0] rounded-lg cursor-not-allowed focus:outline-none"
                      />
                    </FormRow>
                    <FormRow label="Person Responsible" htmlFor="gr-person">
                      <input
                        id="gr-person"
                        type="text"
                        readOnly
                        value={personResponsible || '—'}
                        className="w-full h-9 px-3 text-[12.5px] font-medium text-[#475569] bg-white border border-[#e2e8f0] rounded-lg cursor-not-allowed focus:outline-none"
                      />
                    </FormRow>
                    <FormRow label="Recipient Name" htmlFor="gr-recipient">
                      <input
                        id="gr-recipient"
                        type="text"
                        value={recipient}
                        disabled={locked}
                        maxLength={40}
                        placeholder="Enter recipient name"
                        onChange={(e) => setRecipient(e.target.value)}
                        className="w-full h-9 px-3 text-[12.5px] font-medium text-[#1f2937] bg-white border border-[#cbd5e1] rounded-lg placeholder:text-[#94a3b8] placeholder:font-normal focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/15 disabled:bg-[#f8fafc] disabled:border-[#e2e8f0] disabled:text-[#64748b]"
                      />
                    </FormRow>
                  </div>
                </div>
              </section>

              {/* ═══════════════ Items ═══════════════ */}
              <section className="flex-1 bg-white">
                <div className="px-4 sm:px-6 lg:px-8 pt-4 pb-2.5 flex items-center gap-2">
                  <h2 className="text-[14px] font-bold text-[#0f2d59]">Items</h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#eff6ff] text-[#0a6ed1] border border-[#bfdbfe]/60">
                    {lines.length}
                  </span>
                </div>

                {/* Table (lg and up) */}
                <div className="hidden lg:block px-4 sm:px-6 lg:px-8 pb-6">
                  <div className="overflow-x-auto gr-scroll rounded-xl border border-[#e4e9f1] bg-white shadow-xs">
                    <table className="w-full text-[13px] border-collapse whitespace-nowrap">
                      <thead>
                        <tr className="bg-[#f8fafc] border-b border-[#e4e9f1] text-[#475569] text-left align-bottom">
                          <th className="py-3 px-3 font-semibold">Material</th>
                          <th className="py-3 px-3 font-semibold">Description</th>
                          <th className="py-3 px-3 font-semibold">ASN Qty.</th>
                          <th className="py-3 px-3 font-semibold">GR Qty.</th>
                          <th className="py-3 px-3 font-semibold whitespace-normal leading-tight min-w-[120px]">Physical verification Qty</th>
                          <th className="py-3 px-3 font-semibold">Short supply Qty</th>
                          <th className="py-3 px-3 font-semibold">Confirm Packaging Qty</th>
                          <th className="py-3 px-3 font-semibold whitespace-normal leading-tight min-w-[80px]">Storage Bin Location</th>
                          <th className="py-3 px-3 font-semibold">S.Loc.</th>
                          <th className="py-3 px-3 font-semibold">HSN/SAC</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((l) => {
                          const gr = toNum(l.grQtyInput)
                          const over = gr > l.asnQty + 1e-9
                          const short = shortQtyOf(l.asnQty, l.grQtyInput)
                          return (
                            <tr key={l.item} className="border-b border-[#f1f5f9] hover:bg-[#f8fafc] transition-colors">
                              <td className="py-2.5 px-3 font-bold text-[#1f2937]">{l.material}</td>
                              <td className="py-2.5 px-3 text-[#334155] whitespace-normal min-w-[120px] max-w-[180px] leading-snug">{l.materialDesc}</td>
                              <td className="py-2.5 px-3">
                                <span className="font-bold text-[#1f2937]">{fmtQty(l.asnQty)}</span>{' '}
                                <span className="text-[#64748b]">{l.unit}</span>
                              </td>
                              <td className="py-2.5 px-3">
                                <QtyInput
                                  value={l.grQtyInput}
                                  unit={l.unit}
                                  invalid={over}
                                  disabled={locked}
                                  title={over ? `Cannot be more than the ASN quantity ${fmtQty(l.asnQty)}` : ''}
                                  onChange={(v) => updateLine(l.item, { grQtyInput: v })}
                                />
                              </td>
                              <td className="py-2.5 px-3"><QtyValue value={l.physicalQty} unit={l.unit} /></td>
                              <td className="py-2.5 px-3"><QtyValue value={short} unit={l.unit} danger={short < 0} /></td>
                              <td className="py-2.5 px-3"><QtyValue value={l.packagingQty} unit={l.unit} /></td>
                              <td className="py-2.5 px-3">
                                {l.storageBin ? (
                                  <span className="inline-block px-2 py-0.5 rounded bg-[#eff6ff] text-[#0a6ed1] font-semibold text-[12px] border border-[#bfdbfe]/60">
                                    {l.storageBin}
                                  </span>
                                ) : (
                                  <span className="text-[#94a3b8]">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <SlocSelect
                                  value={l.storageLoc}
                                  options={storageLocs}
                                  disabled={locked}
                                  onChange={(v) => updateLine(l.item, { storageLoc: v })}
                                />
                              </td>
                              <td className="py-2.5 px-3 text-[#334155]">{l.hsnCode || '—'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#f8fafc] border-t border-[#cbd5e1] font-bold text-[#1f2937]">
                          <td className="py-2.5 px-3">{lines.length}</td>
                          <td className="py-2.5 px-3" />
                          <td className="py-2.5 px-3">{fmtQty(totals.asn)}</td>
                          <td className="py-2.5 px-3">{fmtQty(totals.gr)}</td>
                          <td className="py-2.5 px-3">{fmtQty(totals.physical)}</td>
                          <td className="py-2.5 px-3">{fmtQty(totals.short)}</td>
                          <td className="py-2.5 px-3">{fmtQty(totals.packaging)}</td>
                          <td className="py-2.5 px-3" colSpan={3} />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Cards (phones and tablets) */}
                <div className={`lg:hidden px-4 sm:px-6 pb-4 grid grid-cols-1 gap-3 ${lines.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                  {lines.map((l) => {
                    const gr = toNum(l.grQtyInput)
                    const over = gr > l.asnQty + 1e-9
                    const short = shortQtyOf(l.asnQty, l.grQtyInput)
                    return (
                      <div key={l.item} className="bg-white rounded-lg border border-[#e4e9f1] shadow-xs p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-bold text-[13px] text-[#1f2937]">{l.material}</div>
                            <div className="text-[11.5px] text-[#64748b] leading-snug">{l.materialDesc}</div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <span className="block text-[10.5px] text-[#64748b]">ASN Qty.</span>
                            <span className="font-bold text-[13px] text-[#1f2937]">{fmtQty(l.asnQty)}</span>{' '}
                            <span className="text-[11.5px] text-[#64748b]">{l.unit}</span>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[11.5px]">
                          <div className="min-w-0">
                            <span className="block text-[10.5px] text-[#64748b] mb-1">GR Qty.</span>
                            <QtyInput
                              value={l.grQtyInput}
                              unit={l.unit}
                              invalid={over}
                              disabled={locked}
                              onChange={(v) => updateLine(l.item, { grQtyInput: v })}
                              full
                            />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10.5px] text-[#64748b] mb-1">Short supply Qty</span>
                            <QtyValue value={short} unit={l.unit} danger={short < 0} full />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10.5px] text-[#64748b] mb-1">S.Loc.</span>
                            <SlocSelect
                              value={l.storageLoc}
                              options={storageLocs}
                              disabled={locked}
                              onChange={(v) => updateLine(l.item, { storageLoc: v })}
                              full
                            />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10.5px] text-[#64748b] mb-1">Storage Bin Location</span>
                            <span className="block h-8 leading-8 font-semibold text-[#0f2d59] truncate">{l.storageBin || '—'}</span>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10.5px] text-[#64748b] mb-1">Physical verification Qty</span>
                            <QtyValue value={l.physicalQty} unit={l.unit} full />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10.5px] text-[#64748b] mb-1">Confirm Packaging Qty</span>
                            <QtyValue value={l.packagingQty} unit={l.unit} full />
                          </div>
                          <Field label="HSN/SAC" value={l.hsnCode} />
                        </div>
                        {over && (
                          <div className="mt-2 text-[11px] text-[#cc1c14]">Cannot be more than the ASN quantity {fmtQty(l.asnQty)}</div>
                        )}
                      </div>
                    )
                  })}

                  {/* Totals (like reference) */}
                  <div className="col-span-full rounded-lg border border-[#e4e9f1] bg-[#f8fafc] px-3.5 py-2.5 grid grid-cols-2 min-[420px]:grid-cols-3 md:grid-cols-6 gap-x-3 gap-y-2 text-[11.5px]">
                    <Field label="Items" value={String(lines.length)} />
                    <Field label="ASN Qty." value={fmtQty(totals.asn)} />
                    <Field label="GR Qty." value={fmtQty(totals.gr)} />
                    <Field label="Short supply Qty" value={fmtQty(totals.short)} />
                    <Field label="Physical verification" value={fmtQty(totals.physical)} />
                    <Field label="Confirm Packaging" value={fmtQty(totals.packaging)} />
                  </div>
                </div>
              </section>
            </div>

            {/* ═══════════════ Pinned bottom action bar ═══════════════ */}
            {!locked && (
              <div className="flex-shrink-0 px-4 sm:px-6 lg:px-8 pt-3 safe-bottom border-t border-[#e4e9f1] bg-white flex flex-wrap items-center justify-end gap-2 sm:gap-3 shadow-[0_-2px_10px_rgba(0,0,0,0.04)] z-20">
                <button
                  type="button"
                  onClick={handlePostClick}
                  className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  <Save size={15} /> Post Goods Receipt
                </button>
              </div>
            )}
          </main>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#6a6d70]">
            <PackageSearch size={48} className="mb-3 opacity-30" strokeWidth={1.5} />
            <span className="text-[14px] mb-4">Enter an ASN number to post goods receipt</span>
            <button
              type="button"
              onClick={() => setLookupOpen(true)}
              className="flex items-center gap-2 px-4 h-9 rounded-lg bg-[#0a6ed1] hover:bg-[#085caf] text-white font-semibold text-[13px] shadow-sm cursor-pointer"
            >
              <Search size={15} /> Enter ASN Number
            </button>
          </div>
        )}

        {/* ═══════════════ Dialogs ═══════════════ */}
        {lookupOpen && (
          <AsnLookupDialog
            canClose
            onLoaded={handleLoaded}
            onCancel={() => setLookupOpen(false)}
            onError={(message) => setResult({ type: 'error', title: 'Error', message })}
          />
        )}

        {confirmReceipt && a && (
          <ConfirmPostDialog
            asn={a}
            receipt={confirmReceipt}
            loading={posting}
            onConfirm={handleConfirm}
            onCancel={() => setConfirmReceipt(null)}
          />
        )}

        {result && (
          <ResultDialog
            type={result.type}
            title={result.title}
            message={result.message}
            onRetry={result.retryErr ? handleRetrySave : undefined}
            retrying={retrying}
            onClose={() => setResult(null)}
          />
        )}
      </div>
    </PageLayout>
  )
}

// ═══════════════════════════════════════════════════════════════
// SMALL PRESENTATIONAL PIECES
// ═══════════════════════════════════════════════════════════════
function Meta({ label, value, strong = false, valueClass = '' }) {
  return (
    <div className="min-w-0 truncate" title={`${label}: ${value || '—'}`}>
      <span className="text-[#6a6d70] block sm:inline text-[10.5px] sm:text-[12.5px]">
        {label}
        <span className="hidden sm:inline">:</span>
      </span>{' '}
      <span className={`block sm:inline truncate ${strong ? 'font-bold' : 'font-medium'} ${valueClass || 'text-[#1f2937]'}`}>
        {value || '—'}
      </span>
    </div>
  )
}

function FormRow({ label, htmlFor, children }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="block text-[11.5px] font-semibold text-[#475569] mb-1">
        {label}
      </label>
      {children}
    </div>
  )
}

function QtyInput({ value, unit, invalid, disabled, onChange, title = '', full = false }) {
  const handleChange = (e) => {
    const v = e.target.value.replace(/[^\d.]/g, '')
    if (/^\d*\.?\d{0,3}$/.test(v)) onChange(v)
  }
  const handleBlur = () => {
    if (value !== '' && !Number.isNaN(Number(value))) onChange(Number(value).toFixed(3))
  }
  if (full) {
    return (
      <div
        className={`flex items-center w-full h-8 rounded-lg border bg-white focus-within:ring-2 transition-all ${
          disabled ? 'bg-[#f8fafc]' : ''
        } ${
          invalid
            ? 'border-[#cc1c14] focus-within:ring-[#cc1c14]/15'
            : `border-[#cbd5e1] focus-within:border-[#0a6ed1] focus-within:ring-[#0a6ed1]/15 ${disabled ? 'border-[#e2e8f0]' : ''}`
        }`}
      >
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder="0.000"
          disabled={disabled}
          title={title}
          onChange={handleChange}
          onBlur={handleBlur}
          className={`flex-1 min-w-0 h-full pl-2 pr-1 text-[13px] text-right font-semibold bg-transparent rounded-lg placeholder:text-[#94a3b8] placeholder:font-normal focus:outline-none disabled:text-[#475569] ${
            invalid ? 'text-[#cc1c14]' : 'text-[#1f2937]'
          }`}
        />
        <span className="pr-2 text-[11.5px] text-[#64748b] flex-shrink-0">{unit}</span>
      </div>
    )
  }
  return (
    <div className={`flex items-center gap-1.5 ${full ? 'w-full' : ''}`}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        placeholder="0.000"
        disabled={disabled}
        title={title}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d.]/g, '')
          if (/^\d*\.?\d{0,3}$/.test(v)) onChange(v)
        }}
        onBlur={() => {
          if (value !== '' && !Number.isNaN(Number(value))) onChange(Number(value).toFixed(3))
        }}
        className={`h-8 px-2 text-[13px] text-right font-semibold rounded-lg border bg-white placeholder:text-[#94a3b8] placeholder:font-normal focus:outline-none focus:ring-2 transition-all disabled:bg-[#f8fafc] disabled:text-[#475569] ${
          full ? 'flex-1 min-w-0' : 'w-[96px]'
        } ${
          invalid
            ? 'border-[#cc1c14] text-[#cc1c14] focus:ring-[#cc1c14]/15'
            : 'border-[#cbd5e1] text-[#1f2937] focus:border-[#0a6ed1] focus:ring-[#0a6ed1]/15 disabled:border-[#e2e8f0]'
        }`}
      />
      <span className="text-[12px] text-[#64748b] flex-shrink-0">{unit}</span>
    </div>
  )
}

function QtyValue({ value, unit, danger = false, full = false }) {
  if (full) {
    return (
      <div className="flex items-center justify-end gap-1 w-full h-8 px-2 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] text-[13px]">
        <span className={`truncate ${danger ? 'text-[#cc1c14]' : 'text-[#94a3b8]'}`}>{fmtQty(value)}</span>
        <span className="text-[11.5px] text-[#94a3b8] flex-shrink-0">{unit}</span>
      </div>
    )
  }
  return (
    <div className={`flex items-center gap-1.5 ${full ? 'w-full' : ''}`}>
      <span
        className={`h-8 px-2 inline-flex items-center justify-end text-[13px] rounded-lg border border-[#e2e8f0] bg-[#f8fafc] ${
          full ? 'flex-1 min-w-0' : 'w-[96px]'
        } ${danger ? 'text-[#cc1c14]' : 'text-[#94a3b8]'}`}
      >
        {fmtQty(value)}
      </span>
      <span className="text-[12px] text-[#94a3b8] flex-shrink-0">{unit}</span>
    </div>
  )
}

function SlocSelect({ value, options, disabled, onChange, full = false }) {
  const list = options.some((o) => o.code === value) || !value ? options : [{ code: value, description: '' }, ...options]
  return (
    <div className={`relative ${full ? 'w-full' : 'w-[110px]'}`}>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-8 pl-2.5 pr-7 text-[13px] text-[#1f2937] border border-[#cbd5e1] rounded-lg bg-white appearance-none cursor-pointer focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/15 disabled:bg-[#f8fafc] disabled:border-[#e2e8f0] disabled:text-[#475569] disabled:cursor-not-allowed"
      >
        {!value && <option value="">Select</option>}
        {list.map((o) => (
          <option key={o.code} value={o.code} title={o.description}>
            {o.code}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748b] pointer-events-none" />
    </div>
  )
}
