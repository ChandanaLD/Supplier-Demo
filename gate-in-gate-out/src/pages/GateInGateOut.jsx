import { useState, useEffect, useRef, useCallback } from 'react'
import PageLayout from '../layouts/PageLayout.jsx'
import ValueHelpDialog from '../components/ValueHelpDialog.jsx'
import {
  gateInGateOutApi,
  authConfig,
  getStatusBadgeStyle,
  canGateReport,
  canGateIn,
  canGateOut,
  isAwaitingGr,
  isGateCompleted,
} from '../services/GateInGateOut.js'
import { getAsnAppUrl } from '../config/app.js'
import { useUser } from '../context/UserContext.jsx'
import {
  FilePlus, Truck, ClipboardCheck, LogIn, PackageCheck, LogOut, Clock, Barcode, ListChecks,
  Search, X, CheckCircle2, AlertTriangle, RefreshCw, ChevronUp, ChevronDown, Info,
  ExternalLink, Hourglass,
} from 'lucide-react'

// ═══════════════════════════════════════════════════════════════
// TIMELINE DEFINITION (6 STEPS)
// ═══════════════════════════════════════════════════════════════
const TIMELINE_ICONS = {
  created: FilePlus,
  shipped: Truck,
  gate_reporting: ClipboardCheck,
  gate_entry_in: LogIn,
  goods_received: PackageCheck,
  gate_entry_out: LogOut,
}

// ═══════════════════════════════════════════════════════════════
// TABS: Timeline | ASN | Summary
// ═══════════════════════════════════════════════════════════════
const TABS = [
  { key: 'timeline', label: 'Timeline', Icon: Clock, color: '#0a6ed1', tint: '#e8f2fc' },
  { key: 'asn', label: 'ASN', Icon: Barcode, color: '#107e3e', tint: '#e7f6f0' },
  { key: 'summary', label: 'Summary', Icon: ListChecks, color: '#e76500', tint: '#fff3e8' },
]

// ═══════════════════════════════════════════════════════════════
// ACTION DEFINITIONS (confirm dialog text per action)
// ═══════════════════════════════════════════════════════════════
const ACTIONS = {
  gateReporting: {
    title: 'Confirm Gate Reporting',
    subtitle: 'The vehicle has reported at the gate',
    button: 'Gate Reporting',
    confirm: 'Confirm Gate Reporting',
    Icon: ClipboardCheck,
    color: '#0a6ed1',
    hover: '#085caf',
    tint: '#eff6ff',
    border: '#bfdbfe',
    note: 'Only the status changes to "Gate Reported". No document is posted in SAP.',
  },
  gateIn: {
    title: 'Confirm Gate In',
    subtitle: 'Gate entry + material document',
    button: 'Gate In',
    confirm: 'Confirm Gate In',
    Icon: LogIn,
    color: '#107e3e',
    hover: '#0d6632',
    tint: '#ecfdf5',
    border: '#a7f3d0',
    note: 'A gate entry number and material document are generated against the inbound delivery. The ASN header is updated with the gate entry number and document number. This cannot be undone.',
  },
  gateOut: {
    title: 'Confirm Gate Out',
    subtitle: 'The empty vehicle leaves the premises',
    button: 'Gate Out',
    confirm: 'Confirm Gate Out',
    Icon: LogOut,
    color: '#cc1c14',
    hover: '#a61710',
    tint: '#fef2f2',
    border: '#fecaca',
    note: 'Only the status changes to "Completed". Any open (short supplied) quantity stays on the ASN.',
  },
}

const fmtAmount = (v) =>
  Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtQty = (v) =>
  Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })

// ═══════════════════════════════════════════════════════════════
// TRACKING LOOKUP DIALOG ("Gate Entry")
// ═══════════════════════════════════════════════════════════════
function TrackingLookupDialog({ initialValue = '', canClose, onLoaded, onCancel }) {
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const inputRef = useRef(null)
  const loadTrackings = useCallback(() => gateInGateOutApi.searchTrackings(), [])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const submit = async (input = value) => {
    if (loading) return
    if (!String(input).trim()) {
      setError('Please enter a tracking number.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await gateInGateOutApi.getTracking(input)
      onLoaded(data)
    } catch (err) {
      setError(err.message || 'Could not load the tracking number.')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px] animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[420px] border border-[#e5e5e5] overflow-hidden animate-scale">
        {/* Header */}
        <div className="relative px-5 py-3.5 border-b border-[#e5e5e5] bg-[#fafafa] text-center">
          <h3 className="text-[15px] font-bold text-[#1f2937]">Gate Entry</h3>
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
          <label htmlFor="gig-tracking" className="block text-[12.5px] font-semibold text-[#475569] mb-1.5">
            Tracking Number: <span className="text-[#cc1c14]">*</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="gig-tracking"
              ref={inputRef}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={value}
              placeholder="Number/Year"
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
          <p className="text-[11px] text-[#6a6d70] mt-1.5">Format: TrackingNumber/Year, e.g. 1000001293/2026. Press F4 for value help.</p>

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
          title="Select Tracking Number"
          columns={[
            { key: 'id', label: 'Tracking Number' },
            { key: 'vehicle', label: 'Truck Number' },
            { key: 'supplierName', label: 'Vendor' },
            { key: 'status', label: 'Status' },
          ]}
          load={loadTrackings}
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
// ASN ITEMS DIALOG (click on an ASN number)
// ═══════════════════════════════════════════════════════════════
function AsnItemsDialog({ asn, onClose }) {
  const [items, setItems] = useState(asn.items || [])
  const [loading, setLoading] = useState(!(asn.items && asn.items.length))

  useEffect(() => {
    if (asn.items && asn.items.length) return
    gateInGateOutApi
      .getAsnItems(asn.asnNum, asn.asnYear)
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }, [asn])

  const total = items.reduce((s, i) => s + i.value, 0)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/40 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-[720px] max-h-[88dvh] sm:max-h-[80dvh] rounded-t-2xl sm:rounded-xl shadow-2xl border border-[#e5e5e5] flex flex-col overflow-hidden animate-slide-up sm:animate-scale"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#e2e8f0] bg-[#f8fafc] flex items-start justify-between gap-3 flex-shrink-0">
          <div className="min-w-0">
            <span className="block text-[10.5px] font-bold uppercase tracking-wider text-[#64748b]">ASN Details</span>
            <h3 className="text-[16px] font-extrabold text-[#0f2d59] leading-tight truncate">{asn.asnId}</h3>
            <div className="text-[11.5px] text-[#64748b] mt-0.5">
              Invoice {asn.invoiceNumber || '—'} · {asn.invoiceDate || '—'}
              {asn.purchaseOrder ? ` · PO ${asn.purchaseOrder}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex-shrink-0 flex items-center justify-center rounded-lg text-[#64748b] hover:text-[#1f2937] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
            title="Close"
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {loading ? (
            <div className="py-12 flex flex-col items-center text-[13px] text-[#6a6d70]">
              <RefreshCw size={18} className="animate-spin text-[#0a6ed1] mb-2" /> Loading…
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[#6a6d70]">No items found</div>
          ) : (
            <>
              {/* Table (sm and up) */}
              <div className="hidden sm:block overflow-x-auto gig-scroll">
                <table className="w-full text-[13px] border-collapse whitespace-nowrap">
                  <thead>
                    <tr className="bg-[#f8fafc] border-b border-[#e4e9f1] text-[#475569] text-left">
                      <th className="py-2.5 px-4 font-semibold">Item</th>
                      <th className="py-2.5 px-4 font-semibold">Material</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Quantity</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Net Price / Unit</th>
                      <th className="py-2.5 px-4 font-semibold">HSN Code</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it, i) => (
                      <tr key={i} className="border-b border-[#f1f5f9] last:border-b-0">
                        <td className="py-3 px-4 text-[#64748b]">{it.item}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#1f2937]">{it.materialDesc}</div>
                          <div className="text-[11.5px] text-[#64748b]">{it.material}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-[#1f2937]">
                          {fmtQty(it.quantity)} <span className="font-normal text-[#64748b]">{it.unit}</span>
                        </td>
                        <td className="py-3 px-4 text-right text-[#334155]">
                          {fmtAmount(it.netPrice)} <span className="text-[11px] text-[#64748b]">{it.currency}</span>
                        </td>
                        <td className="py-3 px-4 text-[#334155]">{it.hsnCode || '—'}</td>
                        <td className="py-3 px-4 text-right font-semibold text-[#1f2937]">{fmtAmount(it.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Cards (mobile) */}
              <div className="sm:hidden divide-y divide-[#f1f5f9]">
                {items.map((it, i) => (
                  <div key={i} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[13px] text-[#1f2937] truncate">{it.materialDesc}</div>
                        <div className="text-[11.5px] text-[#64748b]">{it.material} · Item {it.item}</div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="font-bold text-[13px] text-[#1f2937]">{fmtQty(it.quantity)} <span className="font-normal text-[#64748b] text-[11.5px]">{it.unit}</span></div>
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-[#475569]">
                      <span>{fmtAmount(it.netPrice)} {it.currency} / unit · HSN {it.hsnCode || '—'}</span>
                      <span className="font-semibold text-[#1f2937]">{fmtAmount(it.value)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#e2e8f0] bg-[#f8fafc] flex items-center justify-between gap-3 flex-shrink-0 safe-bottom">
          <a
            href={getAsnAppUrl(asn.asnNum)}
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0a6ed1] hover:underline"
          >
            Open in ASN app <ExternalLink size={13} />
          </a>
          <div className="text-[12.5px] text-[#475569]">
            Total: <span className="font-bold text-[#0f2d59]">{fmtAmount(total)} INR</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// CONFIRM ACTION DIALOG
// ═══════════════════════════════════════════════════════════════
function ConfirmActionDialog({ action, tracking, loading, onConfirm, onCancel }) {
  const a = ACTIONS[action]
  const { Icon } = a
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px] animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[460px] border border-[#e5e5e5] overflow-hidden animate-scale">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 flex-shrink-0 rounded-lg flex items-center justify-center border"
              style={{ backgroundColor: a.tint, color: a.color, borderColor: a.border }}
            >
              <Icon size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-bold text-[#0f2d59] leading-tight">{a.title}</h3>
              <p className="text-[11px] text-[#64748b] truncate">{a.subtitle}</p>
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
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#f1f5f9] rounded-lg border border-[#e2e8f0]">
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">Tracking Number</span>
              <span className="text-[14px] font-extrabold text-[#0f2d59]">{tracking.id}</span>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold flex-shrink-0 ${getStatusBadgeStyle(tracking.status).classes}`}>
              {tracking.status}
            </span>
          </div>

          <div className="bg-white rounded-lg border border-[#e2e8f0] p-3 text-[11.5px] leading-relaxed">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Field label="Truck Number" value={tracking.vehicleRegNo} />
              <Field label="Transporter" value={tracking.transporter} />
              <Field label="IBD Number" value={[...new Set((tracking.asns || []).map((a) => a.ibdNumber).filter(Boolean))].join(', ') || tracking.ibdNumber} />
              <Field label="Total ASN Amount" value={`${fmtAmount(tracking.totalAsnAmount)} INR`} />
              {action === 'gateOut' && <Field label="Gate Entry No." value={tracking.gateEntryNo} />}
              {action === 'gateOut' && <Field label="Document Number" value={tracking.docNumber} />}
            </div>
            <div className="mt-2.5 pt-2 border-t border-[#f1f5f9] flex items-center gap-1.5 flex-wrap">
              <span className="text-[10.5px] text-[#64748b] font-medium">ASNs:</span>
              {tracking.asns.map((x) => (
                <span key={x.asnId} className="px-1.5 py-0.5 rounded bg-[#eff6ff] text-[#0a6ed1] font-semibold text-[11px] border border-[#bfdbfe]/60">
                  {x.asnId}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2 p-2.5 rounded-lg border text-[11.5px] leading-snug" style={{ backgroundColor: a.tint, borderColor: a.border, color: '#334155' }}>
            <Info size={14} className="flex-shrink-0 mt-[1px]" style={{ color: a.color }} />
            <span>{a.note}</span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#f8fafc] border-t border-[#e2e8f0] flex items-center justify-end gap-2.5">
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
            className="flex items-center gap-1.5 px-4 h-9 text-[12.5px] font-semibold text-white rounded-lg shadow-sm transition-all disabled:opacity-60 cursor-pointer"
            style={{ backgroundColor: a.color }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = a.hover }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = a.color }}
          >
            {loading ? <RefreshCw size={13} className="animate-spin" /> : <Icon size={14} />}
            {loading ? 'Processing…' : a.confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <span className="text-[#64748b] block text-[10.5px]">{label}</span>
      <span className="font-semibold text-[#1e293b] truncate block" title={value || '—'}>{value || '—'}</span>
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
export default function GateInGateOut() {
  const { loginId, loginType } = useUser()

  authConfig.loginId = loginId
  authConfig.loginType = loginType

  const [tracking, setTracking] = useState(null)
  const [lookupOpen, setLookupOpen] = useState(true)
  const [activeTab, setActiveTab] = useState('timeline')
  // Phones and short (landscape) screens: start with the header details collapsed
  const isCompactScreen = () => typeof window !== 'undefined' && (window.innerWidth < 640 || window.innerHeight < 800)
  const [detailsExpanded, setDetailsExpanded] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [asnDialog, setAsnDialog] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null) // 'gateReporting' | 'gateIn' | 'gateOut'
  const [actionLoading, setActionLoading] = useState(false)
  const [result, setResult] = useState(null) // { type, title, message, pendingUpdate? }
  const [retrying, setRetrying] = useState(false)
  const [toastMsg, setToastMsg] = useState('')

  // Auto-hide toast
  useEffect(() => {
    if (!toastMsg) return
    const t = setTimeout(() => setToastMsg(''), 4000)
    return () => clearTimeout(t)
  }, [toastMsg])

  const handleLoaded = (data) => {
    setTracking(data)
    setLookupOpen(false)
    setActiveTab('timeline')
    // Start collapsed on small screens so the timeline and actions are visible without scrolling
    setDetailsExpanded(true)
  }

  const refresh = async (current = tracking) => {
    if (!current) return null
    setRefreshing(true)
    try {
      const fresh = await gateInGateOutApi.refreshTracking(current)
      if (fresh) setTracking(fresh)
      return fresh
    } catch (err) {
      console.error('[GateInGateOut.refresh] failed:', err)
      return null
    } finally {
      setRefreshing(false)
    }
  }

  // Run the confirmed action
  const handleConfirm = async () => {
    if (!tracking || !confirmAction || actionLoading) return
    setActionLoading(true)
    const action = confirmAction
    try {
      let res
      if (action === 'gateReporting') res = await gateInGateOutApi.processGateReporting(tracking)
      if (action === 'gateIn') res = await gateInGateOutApi.processGateIn(tracking)
      if (action === 'gateOut') res = await gateInGateOutApi.processGateOut(tracking)
      setConfirmAction(null)
      await refresh(tracking)
      if (action === 'gateOut') {
        setToastMsg(res?.message || 'Gate Out was processed successfully.')
      } else {
        const successTitle = action === 'gateReporting' ? 'Gate Reporting Completed!' : 'Gate In Completed!'
        setResult({ type: 'success', title: successTitle, message: res?.message || 'Processed successfully.' })
      }
      if (action === 'gateIn') setActiveTab('asn')
    } catch (err) {
      console.error(`[GateInGateOut.${action}]`, err)
      setConfirmAction(null)
      setResult({
        type: 'error',
        message: err.message || 'Something went wrong. Please try again.',
        pendingUpdate: err.pendingUpdate || null,
      })
    } finally {
      setActionLoading(false)
    }
  }

  // Gate In posted in SAP but the tracking update failed: repeat only the table update
  const handleRetrySave = async () => {
    if (!result?.pendingUpdate || retrying) return
    setRetrying(true)
    try {
      const res = await gateInGateOutApi.retryPendingUpdate(result.pendingUpdate)
      await refresh(tracking)
      setActiveTab('asn')
      setResult({ type: 'success', title: 'Gate In Completed!', message: res?.message || 'Processed successfully.' })
    } catch (err) {
      setResult((r) => ({ ...r, message: `Saving failed again: ${err.message}` }))
    } finally {
      setRetrying(false)
    }
  }

  // Back: from a loaded tracking to the tracking popup (next truck); with none loaded → portal
  const handleBack = () => {
    setTracking(null)
    setLookupOpen(true)
  }

  const t = tracking
  const showGateReport = canGateReport(t)
  const showGateIn = canGateIn(t)
  const showGateOut = canGateOut(t)
  const awaitingGr = isAwaitingGr(t)
  const completed = isGateCompleted(t)

  // Steps for the timeline
  const steps = (t?.timeline || []).map((s) => ({ ...s, Icon: TIMELINE_ICONS[s.key] || Clock }))
  const nextIdx = steps.findIndex((s) => !s.completed)

  const headerActions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setLookupOpen(true)}
        className="w-8 h-8 flex items-center justify-center rounded-full text-[#374151] hover:bg-[#f3f4f6] hover:text-[#0a6ed1] transition-colors cursor-pointer"
        title="Search tracking number"
        aria-label="Search tracking number"
      >
        <Search size={18} />
      </button>
    </div>
  )

  return (
    <PageLayout
      companyCode={t?.headerCompany || ''}
      supplierName={t?.headerSupplier || ''}
      supplierLocation={t?.headerLocation || ''}
      headerActions={headerActions}
      onBack={t ? handleBack : undefined}
    >
      <div className="bg-[#f3f6fb] flex-1 flex flex-col h-full min-h-0 overflow-hidden font-sans">
        {t ? (
          <main className="flex-1 flex flex-col min-h-0 h-full w-full bg-white overflow-hidden">
            {/* Title strip (like reference) */}
            <div className="flex-shrink-0 px-4 py-2 border-b border-[#e4e9f1] bg-white text-center text-[12.5px] sm:text-[13.5px] font-semibold text-[#1f2937] truncate">
              Tracking Number - {t.id}
            </div>

            {/* Everything above the footer scrolls together on small screens */}
            <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
              {/* ═══════════════ Tracking header ═══════════════ */}
              <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-4 border-b border-[#e4e9f1] bg-white flex-shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <h1 className="text-[20px] sm:text-[24px] font-extrabold text-[#0f2d59] tracking-tight leading-tight">
                    {t.id}
                  </h1>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold whitespace-nowrap ${getStatusBadgeStyle(t.status).classes}`}>
                      {t.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => refresh()}
                      disabled={refreshing}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-[#0a6ed1] bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe]/60 transition-all cursor-pointer active:scale-95 disabled:opacity-60"
                      title="Refresh"
                      aria-label="Refresh"
                    >
                      <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailsExpanded((p) => !p)}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-[#0a6ed1] bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe]/60 transition-all cursor-pointer active:scale-95"
                      title={detailsExpanded ? 'Expand details' : 'Collapse details' }
                      aria-label={detailsExpanded ? 'Expand details' : 'Collapse details'}
                    >
                      {detailsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {/* Collapsible metadata */}
                <div
                  className={`transition-all duration-300 ease-in-out overflow-hidden ${
                    detailsExpanded ? 'max-h-[900px] opacity-100 mt-3 pt-3 border-t border-[#f1f5f9]' : 'max-h-0 opacity-0'
                  }`}
                >
                  <div className="grid grid-cols-2 gap-x-4 sm:gap-x-8 gap-y-2 sm:gap-y-1 text-[11.5px] sm:text-[12.5px] text-[#4b5563]">
                    <div className="space-y-1.5 sm:space-y-1 min-w-0">
                      <Meta label="Transporter" value={t.transporter} />
                      <Meta label="Name" value={t.driverName} />
                      <Meta label="Contact" value={t.contact} />
                      <Meta label="Vendor" value={t.vendor} />
                      <Meta label="Pollution Cert" value={t.pollutionCertApplicable} />
                      <Meta label="Safety Equipments" value={t.safetyEquipments} />
                      <Meta label="Safety Guard" value={t.safetyGuardForMaterial} />
                    </div>
                    <div className="space-y-1.5 sm:space-y-1 min-w-0 sm:text-right">
                      <Meta label="Mode" value={t.transportMode} />
                      <Meta label="Date" value={t.date} />
                      <Meta label="Truck Number" value={t.vehicleRegNo} />
                      <Meta label="Eway Bill" value={t.ewayBillNo} />
                      <Meta label="Eway Bill Date" value={t.ewayBillDate} />
                      <div className="min-w-0 truncate" title={`Total ASN Amount: ${fmtAmount(t.totalAsnAmount)} INR`}>
                        <span className="text-[#6a6d70] block sm:inline text-[10.5px] sm:text-[12.5px]">Total ASN Amount<span className="hidden sm:inline">:</span></span>{' '}
                        <span className="text-[#0f2d59] font-bold block sm:inline truncate">{fmtAmount(t.totalAsnAmount)} INR</span>
                      </div>
                    </div>
                  </div>

                  {t.consignmentWarehouse && (
                    <div className="mt-3 max-w-full sm:max-w-[360px]">
                      <label className="block text-[11.5px] font-semibold text-[#64748b] mb-1">Consignment Warehouse</label>
                      <div className="relative">
                        <select
                          disabled
                          value={t.consignmentWarehouse}
                          className="w-full h-8 pl-3 pr-8 text-[12.5px] text-[#475569] border border-[#e2e8f0] rounded bg-[#f8fafc] appearance-none cursor-not-allowed"
                        >
                          <option value={t.consignmentWarehouse}>{t.consignmentWarehouse}</option>
                        </select>
                        <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94a3b8] pointer-events-none" />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* ═══════════════ Circular tabs ═══════════════ */}
              <div className="sticky top-0 z-10 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-0 border-b border-[#e4e9f1] bg-white flex items-center gap-6 sm:gap-8 overflow-x-auto gig-scroll flex-shrink-0">
                {TABS.map(({ key, label, Icon, color, tint }) => {
                  const active = activeTab === key
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveTab(key)}
                      className="flex flex-col items-center pb-2.5 border-b-2 transition-all cursor-pointer flex-shrink-0"
                      style={{ borderBottomColor: active ? color : 'transparent' }}
                    >
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center mb-1.5 shadow-sm transition-transform ${active ? 'scale-105' : ''}`}
                        style={{ backgroundColor: active ? color : tint, color: active ? '#fff' : color }}
                      >
                        <Icon size={19} strokeWidth={2.2} />
                      </div>
                      <span className="text-[13px] font-semibold" style={{ color: active ? color : '#6a6d70' }}>
                        {label}
                      </span>
                    </button>
                  )
                })}
              </div>

              {/* ═══════════════ Tab content ═══════════════ */}
              <div key={activeTab} className="flex-1 p-4 sm:p-6 lg:p-8 bg-white animate-fade-in">
                {/* TIMELINE */}
                {activeTab === 'timeline' && (
                  <>
                    {/* Horizontal scrollable timeline on all screen sizes */}
                    <div className="py-3 sm:py-4 overflow-x-auto gig-scroll">
                      <div className="flex items-center w-full min-w-[600px] md:min-w-0">
                        <div className="hidden lg:block w-1 h-5 bg-[#94a3b8] rounded mr-3 flex-shrink-0" />
                        <div className="flex-1 min-w-0 flex items-start justify-between">
                          {steps.map((step, idx) => {
                            const { Icon } = step
                            const isNext = idx === nextIdx
                            return (
                              <div key={step.key} className="flex items-start flex-1 last:flex-none min-w-0">
                                <div className="flex flex-col items-center flex-shrink-0 w-[78px] lg:w-[110px]">
                                  <div
                                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border-2 bg-white transition-all ${
                                      step.completed
                                        ? 'border-[#107e3e] text-[#107e3e] shadow-[0_0_0_3px_rgba(16,126,62,0.12)]'
                                        : isNext
                                          ? 'border-[#0a6ed1] text-[#0a6ed1] shadow-[0_0_0_3px_rgba(10,110,209,0.12)]'
                                          : 'border-[#94a3b8] text-[#64748b]'
                                    }`}
                                  >
                                    <Icon size={19} strokeWidth={2} />
                                  </div>
                                  <div className={`text-[11px] sm:text-[11.5px] font-semibold mt-2 text-center leading-tight ${step.completed ? 'text-[#1f2937]' : isNext ? 'text-[#0a6ed1]' : 'text-[#64748b]'}`}>
                                    {step.label}
                                  </div>
                                </div>
                                {idx < steps.length - 1 && (
                                  <div
                                    className={`flex-1 min-w-[20px] overflow-hidden flex justify-center pt-[14px] sm:pt-[15px] text-[11px] lg:text-[13px] tracking-[0.12em] lg:tracking-widest font-bold select-none ${
                                      steps[idx + 1].completed ? 'text-[#107e3e]' : 'text-[#94a3b8]'
                                    }`}
                                  >
                                    &gt;&gt;&gt;
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                        <div className="hidden lg:block w-1 h-5 bg-[#94a3b8] rounded ml-3 flex-shrink-0" />
                      </div>
                    </div>

                    {/* Status hint */}
                    <StatusHint tracking={t} awaitingGr={awaitingGr} completed={completed} />
                  </>
                )}

                {/* ASN */}
                {activeTab === 'asn' && (
                  <>
                    {/* Table (md and up) */}
                    <div className="hidden md:block overflow-x-auto gig-scroll rounded-lg border border-[#e4e9f1] bg-white shadow-xs">
                      <table className="w-full text-[13px] border-collapse whitespace-nowrap">
                        <thead>
                          <tr className="bg-[#f8fafc] border-b border-[#e4e9f1] text-[#475569] text-left">
                            <th className="py-3 px-4 font-semibold">ASN</th>
                            <th className="py-3 px-4 font-semibold">Total Line Items</th>
                            <th className="py-3 px-4 font-semibold">IBD Number</th>
                            <th className="py-3 px-4 font-semibold">Document Number</th>
                            <th className="py-3 px-4 font-semibold">Plant</th>
                            <th className="py-3 px-4 font-semibold">Invoice Number</th>
                            <th className="py-3 px-4 font-semibold">Invoice Date</th>
                            <th className="py-3 px-4 font-semibold">Shift</th>
                          </tr>
                        </thead>
                        <tbody>
                          {t.asns.map((asn) => (
                            <tr key={asn.asnId} className="border-b border-[#f1f5f9] last:border-b-0 hover:bg-[#f8fafc] transition-colors">
                              <td className="py-3.5 px-4">
                                <button
                                  type="button"
                                  onClick={() => setAsnDialog(asn)}
                                  className="font-semibold text-[#0a6ed1] hover:underline hover:text-[#085caf] cursor-pointer"
                                  title="Show ASN items"
                                >
                                  {asn.asnId}
                                </button>
                              </td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.totalLineItems}</td>
                              <td className="py-3.5 px-4 font-semibold text-[#0f2d59]">{asn.ibdNumber || '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.docNumber || ''}</td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.plant || '—'}</td>
                              <td className="py-3.5 px-4">
                                <span className="inline-block px-2 py-0.5 rounded border-l-[3px] border-l-[#107e3e] border border-[#e2e8f0] bg-[#f0fdf4] text-[#1f2937] font-medium text-[12.5px]">
                                  {asn.invoiceNumber || '—'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.invoiceDate || '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.shift || ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Cards (mobile) */}
                    <div className="md:hidden space-y-3">
                      {t.asns.map((asn) => (
                        <button
                          key={asn.asnId}
                          type="button"
                          onClick={() => setAsnDialog(asn)}
                          className="w-full text-left bg-white rounded-lg border border-[#e4e9f1] shadow-xs p-3.5 active:bg-[#f8fafc] cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">ASN</span>
                              <span className="font-bold text-[14px] text-[#0a6ed1]">{asn.asnId}</span>
                            </div>
                            <span className="flex-shrink-0 px-2 py-0.5 rounded border-l-[3px] border-l-[#107e3e] border border-[#e2e8f0] bg-[#f0fdf4] text-[#1f2937] font-medium text-[11.5px]">
                              {asn.invoiceNumber || '—'}
                            </span>
                          </div>
                          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px]">
                            <Field label="IBD Number" value={asn.ibdNumber} />
                            <Field label="Line Items" value={String(asn.totalLineItems)} />
                            <Field label="Document Number" value={asn.docNumber} />
                            <Field label="Plant" value={asn.plant} />
                            <Field label="Invoice Date" value={asn.invoiceDate} />
                            <Field label="Shift" value={asn.shift} />
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* SUMMARY */}
                {activeTab === 'summary' && (
                  <>
                    {/* Table (md and up) */}
                    <div className="hidden md:block overflow-x-auto gig-scroll rounded-lg border border-[#e4e9f1] bg-white shadow-xs">
                      <table className="w-full text-[13px] border-collapse">
                        <thead>
                          <tr className="bg-[#f8fafc] border-b border-[#e4e9f1] text-[#475569] text-left">
                            <th className="py-3 px-4 font-semibold">Material</th>
                            <th className="py-3 px-4 font-semibold">Quantity</th>
                            <th className="py-3 px-4 font-semibold">Price (Unit Price)</th>
                            <th className="py-3 px-4 font-semibold">HSN Code</th>
                          </tr>
                        </thead>
                        <tbody>
                          {t.summaryItems.length === 0 ? (
                            <tr><td colSpan={4} className="py-10 text-center text-[#6a6d70]">No items</td></tr>
                          ) : t.summaryItems.map((it, i) => (
                            <tr key={i} className="border-b border-[#f1f5f9] last:border-b-0 hover:bg-[#f8fafc] transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-[#1f2937]">{it.materialDesc}</div>
                                <div className="text-[11.5px] text-[#64748b] mt-0.5">{it.material}</div>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span className="font-bold text-[#1f2937]">{fmtQty(it.quantity)}</span>{' '}
                                <span className="text-[#64748b]">{it.unit}</span>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span className="px-1.5 py-0.5 rounded bg-[#f1f5f9] text-[#334155] text-[12px] font-medium">
                                  {fmtAmount(it.netPrice)} {it.currency}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-[#334155]">{it.hsnCode || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Cards (mobile) */}
                    <div className="md:hidden space-y-3">
                      {t.summaryItems.map((it, i) => (
                        <div key={i} className="bg-white rounded-lg border border-[#e4e9f1] shadow-xs p-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="font-bold text-[13px] text-[#1f2937]">{it.materialDesc}</div>
                              <div className="text-[11.5px] text-[#64748b]">{it.material}</div>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <div className="font-bold text-[14px] text-[#1f2937]">{fmtQty(it.quantity)}</div>
                              <div className="text-[11px] text-[#64748b]">{it.unit}</div>
                            </div>
                          </div>
                          <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11.5px]">
                            <Field label="Unit Price" value={`${fmtAmount(it.netPrice)} ${it.currency}`} />
                            <Field label="HSN Code" value={it.hsnCode} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* ═══════════════ Pinned bottom action bar ═══════════════ */}
            <div className="flex-shrink-0 px-4 sm:px-6 lg:px-8 pt-3 safe-bottom border-t border-[#e4e9f1] bg-white flex flex-wrap items-center justify-end gap-2 sm:gap-3 shadow-[0_-2px_10px_rgba(0,0,0,0.04)] z-20">
              {showGateReport && (
                <ActionButton action="gateReporting" onClick={() => setConfirmAction('gateReporting')} />
              )}
              {showGateIn && <ActionButton action="gateIn" onClick={() => setConfirmAction('gateIn')} />}
              {awaitingGr && (
                <button
                  type="button"
                  disabled
                  title="Gate Out is possible after goods receipt"
                  className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-white bg-[#cc1c14] rounded-lg opacity-40 cursor-not-allowed"
                >
                  <LogOut size={15} /> Gate Out
                </button>
              )}
              {showGateOut && <ActionButton action="gateOut" onClick={() => setConfirmAction('gateOut')} />}
            </div>
          </main>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#6a6d70]">
            <Truck size={48} className="mb-3 opacity-30" strokeWidth={1.5} />
            <span className="text-[14px] mb-4">Enter a tracking number to start gate entry</span>
            <button
              type="button"
              onClick={() => setLookupOpen(true)}
              className="flex items-center gap-2 px-4 h-9 rounded-lg bg-[#0a6ed1] hover:bg-[#085caf] text-white font-semibold text-[13px] shadow-sm cursor-pointer"
            >
              <Search size={15} /> Enter Tracking Number
            </button>
          </div>
        )}

        {/* ═══════════════ Dialogs ═══════════════ */}
        {lookupOpen && (
          <TrackingLookupDialog
            canClose
            onLoaded={handleLoaded}
            onCancel={() => setLookupOpen(false)}
          />
        )}

        {asnDialog && <AsnItemsDialog asn={asnDialog} onClose={() => setAsnDialog(null)} />}

        {confirmAction && t && (
          <ConfirmActionDialog
            action={confirmAction}
            tracking={t}
            loading={actionLoading}
            onConfirm={handleConfirm}
            onCancel={() => setConfirmAction(null)}
          />
        )}

        {result && (
          <ResultDialog
            type={result.type}
            title={result.title}
            message={result.message}
            onRetry={result.pendingUpdate ? handleRetrySave : undefined}
            retrying={retrying}
            onClose={() => setResult(null)}
          />
        )}

        {/* Toast (Gate Out) */}
        {toastMsg && (
          <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[70] flex items-center gap-2 bg-[#1f2937] text-white px-4 py-2.5 rounded-lg shadow-xl text-[13px] font-medium animate-slide-up max-w-[calc(100vw-2rem)]">
            <CheckCircle2 size={16} className="text-[#4ade80] flex-shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}
      </div>
    </PageLayout>
  )
}

// ═══════════════════════════════════════════════════════════════
// SMALL PRESENTATIONAL PIECES
// ═══════════════════════════════════════════════════════════════
function Meta({ label, value }) {
  return (
    <div className="min-w-0 truncate" title={`${label}: ${value || '—'}`}>
      <span className="text-[#6a6d70] block sm:inline text-[10.5px] sm:text-[12.5px]">
        {label}
        <span className="hidden sm:inline">:</span>
      </span>{' '}
      <span className="text-[#1f2937] font-medium block sm:inline truncate">{value || '—'}</span>
    </div>
  )
}

function ActionButton({ action, onClick }) {
  const a = ACTIONS[action]
  const { Icon } = a
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-white rounded-lg shadow-sm transition-all cursor-pointer"
      style={{ backgroundColor: a.color }}
      onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = a.hover }}
      onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = a.color }}
    >
      <Icon size={15} /> {a.button}
    </button>
  )
}

function StatusHint({ tracking, awaitingGr, completed }) {
  let tone = { bg: '#eff6ff', border: '#bfdbfe', text: '#0a6ed1' }
  let Icon = Info
  let msg = ''
  const f = tracking.flags

  if (completed) {
    tone = { bg: '#ecfdf5', border: '#a7f3d0', text: '#107e3e' }
    Icon = CheckCircle2
    msg = 'Gate Out is done. This tracking is completed.'
  } else if (!f.gateReporting) {
    msg = 'Vehicle is in transit. When it reaches the gate, do Gate Reporting.'
  } else if (!f.gateEntry) {
    msg = 'Vehicle has reported at the gate. Gate In will generate the gate entry number and document number.'
  } else if (awaitingGr) {
    tone = { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' }
    Icon = Hourglass
    msg = `Gate entry ${tracking.gateEntryNo} is done. Goods Receipt is posted against the ASN in the Goods Receipt app. Gate Out is enabled after that.`
  } else if (f.goodsReceived) {
    tone = { bg: '#ecfdf5', border: '#a7f3d0', text: '#107e3e' }
    Icon = PackageCheck
    msg = 'Goods receipt is posted for all ASNs. The empty vehicle can now do Gate Out.'
  }
  if (!msg) return null

  return (
    <div
      className="mt-6 w-full flex items-start gap-2 px-3 py-2.5 rounded-lg border text-[12.5px] leading-snug text-[#334155]"
      style={{ backgroundColor: tone.bg, borderColor: tone.border }}
    >
      <Icon size={15} className="flex-shrink-0 mt-[1px]" style={{ color: tone.text }} />
      <span>{msg}</span>
    </div>
  )
}
