import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import PageLayout from '../layouts/PageLayout.jsx'
import { purchaseOrderApi } from '../services/PurchaseOrder.js'
import StatusBadge from '../components/StatusBadge.jsx'

// ─── DATE HELPERS ──────────────────────────────────────────────
export const toStandardIso = (s) => {
  if (!s) return ''
  const str = String(s).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str

  // Handle DD.MM.YYYY
  if (str.includes('.')) {
    const parts = str.split('.')
    if (parts.length === 3 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
    }
  }

  // Handle Month Name e.g. "Oct 26, 2026"
  const dt = new Date(str + ' 12:00:00')
  if (!isNaN(dt)) {
    const y = dt.getFullYear()
    const m = String(dt.getMonth() + 1).padStart(2, '0')
    const d = String(dt.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  return ''
}

// ─── BUTTON LOGIC ──────────────────────────────────────────────
// Create ASN is enabled only while at least one CONFIRMED line still has ASN quantity left.
// eligibleAsnCount is computed from persisted SAP data (ZP_PO_CONFIRM + ZP_PUR_ASN_ITEM) in getPoDetail,
// so it is correct after refresh and drops to 0 once every eligible line has been processed.
const asnDisabled = (agreement) => !agreement || !(agreement.eligibleAsnCount > 0)
const canConfirm = (items = []) =>
  items.length > 0 &&
  items.some(i => i.status === 'Partially Confirmed' || i.status === 'Confirmation Required')

// ═══════════════════════════════════════════════════════════════
// F4 SUPPLIER PICKER
// ═══════════════════════════════════════════════════════════════
function F4SupplierPicker({ onSelect, onClose }) {
  const [suppliers, setSuppliers] = useState([])
  const [loading,   setLoading]   = useState(true)
  const [error,     setError]     = useState('')
  const [search,    setSearch]    = useState('')

  useEffect(() => {
    let cancelled = false
    purchaseOrderApi.fetchAllSuppliers()
      .then(list => { if (!cancelled) { setSuppliers(list); setLoading(false) } })
      .catch(err  => { if (!cancelled) { setError(err.message || 'Failed to load suppliers'); setLoading(false) } })
    return () => { cancelled = true }
  }, [])

  const filtered = suppliers.filter(s => {
    const q = search.toLowerCase()
    return (s.lifnr || '').toLowerCase().includes(q) || (s.name || '').toLowerCase().includes(q)
  })

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center px-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-[480px] overflow-hidden flex flex-col"
        style={{ maxHeight: '75vh', animation: 'modalIn .2s ease-out both' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#0a6ed1] to-[#085caf] px-5 py-4 flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="text-[15px] font-bold text-white">Select Supplier</h3>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/20 transition-all"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <div className="px-4 py-3 border-b border-[#e5e5e5] flex-shrink-0 bg-[#fafbfc]">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9e9e9e]" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
            </svg>
            <input
              autoFocus
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by code or name…"
              className="w-full h-9 pl-9 pr-3 text-[13px] border border-[#d9d9d9] rounded-lg bg-white focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/15 transition-all"
            />
          </div>
        </div>

        <div className="flex items-center px-4 py-2 bg-[#f5f6f7] border-b border-[#e5e5e5] flex-shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6a6d70] w-[110px]">Supplier Code</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6a6d70] flex-1">Supplier Name</span>
        </div>

        <div className="overflow-y-auto flex-1">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#6a6d70]">
              <div className="w-4 h-4 border-2 border-[#0a6ed1]/30 border-t-[#0a6ed1] rounded-full animate-spin" />
              Loading suppliers…
            </div>
          )}
          {!loading && error && (
            <div className="flex items-center justify-center py-10 text-[13px] text-[#cc1c14]">{error}</div>
          )}
          {!loading && !error && filtered.length === 0 && (
            <div className="flex items-center justify-center py-10 text-[13px] text-[#9e9e9e]">No suppliers found</div>
          )}
          {!loading && !error && filtered.map((s, idx) => (
            <button
              key={s.lifnr}
              onClick={() => onSelect(s.lifnr)}
              className={`w-full flex items-center px-4 py-3 text-left transition-colors hover:bg-[#ebf5ff] active:bg-[#d6ecff]
                ${idx !== 0 ? 'border-t border-[#f0f0f0]' : ''}`}
            >
              <span className="w-[110px] flex-shrink-0">
                <span className="inline-block px-2 py-0.5 rounded-md bg-[#ebf5ff] text-[#0a6ed1] text-[12px] font-bold tracking-wider">
                  {s.lifnr}
                </span>
              </span>
              <span className="flex-1 text-[13px] text-[#32363a] font-medium truncate">{s.name}</span>
              <svg className="ml-2 flex-shrink-0 text-[#c0c2c4]" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M9 18l6-6-6-6"/>
              </svg>
            </button>
          ))}
        </div>

        {!loading && !error && (
          <div className="px-4 py-2.5 border-t border-[#e5e5e5] bg-[#fafbfc] flex-shrink-0">
            <span className="text-[11px] text-[#9e9e9e]">
              {filtered.length} of {suppliers.length} supplier{suppliers.length !== 1 ? 's' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// CONFIRM VIEW
// ═══════════════════════════════════════════════════════════════
function ConfirmView({ agreement, onBack, onSuccess }) {
  const [rows,           setRows]           = useState([])
  const [loading,        setLoading]        = useState(false)
  const [error,          setError]          = useState(null)
  const [selected,       setSelected]       = useState(new Set())
  const [submitting,     setSubmitting]     = useState(false)
  const [result,         setResult]         = useState(null)   // { asnNum, fisYear, count } — set ONLY after ZP_PO_CONFIRM was saved
  const [partial,        setPartial]        = useState(null)   // ASN created, ZP_PO_CONFIRM save incomplete
  const [confirmModal,   setConfirmModal]   = useState(false)
  const [materialFilter, setMaterialFilter] = useState('')
  const submitLock = useRef(false)

  // All lines are loaded on open and on "Go". No date filter is sent or applied here.
  const fetchData = async () => {
    setLoading(true); setError(null)
    try {
      const data = await purchaseOrderApi.getConfirmData(agreement.id)
      setRows(data); setSelected(new Set())
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchData() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const filteredRows = useMemo(() => {
    if (!materialFilter.trim()) return rows
    const terms = materialFilter.trim().toUpperCase().split(/\s+/)
    return rows.filter(r =>
      terms.some(t =>
        (r.materialNo   || '').toUpperCase().includes(t) ||
        (r.materialDesc || '').toUpperCase().includes(t)
      )
    )
  }, [rows, materialFilter])

  // Only rows that are not already confirmed in the backend can be selected
  const selectableIdx = useMemo(
    () => filteredRows.map((r, i) => (r.alreadyConfirmed ? null : String(i))).filter(i => i !== null),
    [filteredRows]
  )

  const allSelected = selectableIdx.length > 0 && selectableIdx.every(k => selected.has(k))
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(selectableIdx))

  const toggleRow = (key) => {
    const row = filteredRows[Number(key)]
    if (row?.alreadyConfirmed) return
    const s = new Set(selected)
    s.has(key) ? s.delete(key) : s.add(key)
    setSelected(s)
  }

  const handleSubmitClick = () => { if (selected.size === 0 || submitting) return; setConfirmModal(true) }

  // ZHTTP_ASN_CREATE (STATUS must be SUCCESS) → ZP_PO_CONFIRM happens inside purchaseOrderApi.submitConfirm.
  // The success popup is shown only after ZP_PO_CONFIRM was written for every selected line.
  const runConfirm = async (rowsToSend, resume = null) => {
    if (submitLock.current) return              // synchronous guard against repeated clicks
    submitLock.current = true
    setSubmitting(true); setError(null)
    try {
      const res = (await purchaseOrderApi.submitConfirm(
        agreement.id, rowsToSend, agreement.vendorNo, agreement, resume
      )) || {}
      const failed = res.failed || []
      await fetchData()                         // re-read persisted state from SAP
      if (failed.length) {
        setPartial({ asnNum: res.asnNum, fisYear: res.fisYear, message: res.message, failedRows: failed.flatMap(f => f.rows) })
        const asnTxt = res.asnNum ? `ASN ${res.asnNum}${res.fisYear ? '/' + res.fisYear : ''}` : 'The ASN request'
        setError(`${asnTxt} succeeded, but item(s) ${failed.map(f => f.itemNo).join(', ')} could not be saved in SAP (${failed[0].error}). Use "Retry saving" — do not submit again.`)
      } else {
        setPartial(null)
        setResult({ asnNum: res.asnNum, fisYear: res.fisYear, message: res.message, count: res.confirmedCount ?? rowsToSend.length })
      }
    } catch (e) {
      setError(e.message)                       // ZHTTP failed / STATUS not SUCCESS → nothing was persisted
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  const handleSubmit = () => {
    setConfirmModal(false)
    runConfirm(filteredRows.filter((r, idx) => selected.has(String(idx)) && !r.alreadyConfirmed))
  }

  const handleRetry = () =>
      partial && runConfirm(partial.failedRows, { asnNum: partial.asnNum, fisYear: partial.fisYear, message: partial.message })

  return (
    <main className="bg-white anim-fade" style={{ minHeight: 'calc(100vh - 120px)' }}>
      <div className="px-4 sm:px-6 lg:px-10 py-5 border-b border-[#e5e5e5] bg-gradient-to-b from-[#fafbfc] to-white">
        <button onClick={onBack} className="flex items-center gap-1.5 text-[14px] text-[#0a6ed1] hover:underline mb-4 hover:-translate-x-0.5 transition-transform">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
          Back to Items
        </button>
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#6a6d70] font-semibold mb-1">Purchase Order</div>
            <h2 className="text-[22px] font-bold text-[#0a6ed1]">{agreement.id}</h2>
            <div className="text-[13px] text-[#6a6d70] mt-1">{agreement.vendor} · {agreement.plantDesc} ({agreement.plant})</div>
          </div>
          <div className="text-[13px] text-[#6a6d70] bg-white border border-[#e5e5e5] px-3 py-2 rounded-lg shadow-sm">{agreement.date}</div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-10 py-4 border-b border-[#e5e5e5] bg-[#fafbfc]">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6a6d70] mb-1.5">Enter Materials (space-separated)</label>
            <div className="relative">
              <input type="text" value={materialFilter} onChange={e => setMaterialFilter(e.target.value)}
                placeholder="Materials (Separated by Space)"
                className="h-9 pl-3 pr-9 text-[13px] border border-[#d9d9d9] rounded-lg bg-white focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/20 transition-all w-[260px]"
              />
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" className="absolute right-3 top-2.5">
                <circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>
              </svg>
            </div>
          </div>
          <button onClick={fetchData} disabled={loading || submitting}
            className="h-9 px-5 text-[13px] font-semibold text-white bg-[#0a6ed1] rounded-lg hover:bg-[#085caf] transition-all shadow-sm disabled:opacity-50 flex items-center gap-2">
            {loading && <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"/>}
            Go
          </button>
          {materialFilter && (
            <button onClick={() => setMaterialFilter('')} className="h-9 px-4 text-[13px] font-semibold text-[#cc1c14] bg-[#fce8e6] rounded-lg hover:bg-[#fad6d3] transition-all">Clear</button>
          )}
        </div>
        {error && (
          <div className="mt-3 flex items-center gap-2 text-[13px] text-[#cc1c14] bg-[#fce8e6] px-3 py-2 rounded-lg">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
            {error}
          </div>
        )}
        {partial && (
          <button onClick={handleRetry} disabled={submitting}
            className="mt-2 h-9 px-4 text-[13px] font-semibold text-white bg-[#0a6ed1] rounded-lg disabled:opacity-50">
            Retry saving
          </button>
        )}
      </div>

      <div className="px-4 sm:px-6 lg:px-10 py-5 flex-1">
        <div className="rounded-xl border border-[#e5e5e5] shadow-sm overflow-x-auto">
          <table className="w-full text-[13px]" style={{ minWidth: '760px', borderCollapse: 'collapse' }}>
            <thead>
              <tr className="bg-gradient-to-b from-[#fafbfc] to-[#f5f6f7] border-b border-[#e5e5e5] text-[#6a6d70]">
                <th className="py-3 px-3 w-10">
                  <input type="checkbox" checked={allSelected} disabled={selectableIdx.length === 0}
                    onChange={toggleAll} className="w-4 h-4 accent-[#0a6ed1] cursor-pointer disabled:cursor-not-allowed"/>
                </th>
                {['Item', 'Material', 'PO Qty', 'Conf. Qty', 'Del. Qty', 'ASN Qty', 'Conf. Date', 'Ship Date'].map(h => (
                  <th key={h} className="text-left font-semibold py-3 px-3 text-[11px] uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="py-12 text-center">
                  <div className="flex items-center justify-center gap-2 text-[13px] text-[#6a6d70]">
                    <div className="w-5 h-5 border-2 border-[#e5e5e5] border-t-[#0a6ed1] rounded-full animate-spin"/>Loading…
                  </div>
                </td></tr>
              ) : filteredRows.length === 0 ? (
                <tr><td colSpan={9} className="py-12 text-center text-[13px] text-[#6a6d70]">No lines pending confirmation</td></tr>
              ) : filteredRows.map((r, idx) => {
                const key = String(idx)
                const isSelected = selected.has(key)
                return (
                  <tr key={key} onClick={() => toggleRow(key)}
                    className={`border-b border-[#f0f0f0] last:border-b-0 transition-colors
                      ${r.alreadyConfirmed ? 'bg-[#f5f6f7] opacity-60 cursor-not-allowed'
                        : isSelected ? 'bg-[#ebf5ff] cursor-pointer' : 'hover:bg-[#fafbfc] cursor-pointer'}`}>
                    <td className="py-3 px-3" onClick={e => { e.stopPropagation(); toggleRow(key) }}>
                      <input type="checkbox" checked={isSelected} disabled={r.alreadyConfirmed}
                        onChange={() => toggleRow(key)} className="w-4 h-4 accent-[#0a6ed1] cursor-pointer disabled:cursor-not-allowed"/>
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#32363a]">
                      {r.itemNo || '—'}
                      {r.alreadyConfirmed && (
                        <span className="ml-2 text-[10px] font-bold text-[#16a34a] bg-[#e8f5e9] px-1.5 py-0.5 rounded">Confirmed</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#0a6ed1] text-[12px]">{r.materialNo || '—'}</div>
                      <div className="text-[#6a6d70] text-[11px] truncate max-w-[160px]">{r.materialDesc || ''}</div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#32363a]">{r.poQty || '—'} {r.deliveryUnit}</td>
                    <td className="py-3 px-3 text-[#32363a]">{r.confirmedQty || '—'} {r.deliveryUnit}</td>
                    <td className="py-3 px-3 text-[#32363a]">{r.delQty || '—'} {r.deliveryUnit}</td>
                    <td className="py-3 px-3 text-[#32363a]">{r.asnQty || '—'} {r.deliveryUnit}</td>
                    <td className="py-3 px-3 text-[#32363a]">{r.confDateDisplay || '—'}</td>
                    <td className="py-3 px-3 text-[#32363a]">{r.shipDateDisplay || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-3"
          style={{ background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)' }}
          onClick={() => setConfirmModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[420px] overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-6 pt-6 pb-4 flex items-start gap-4">
              <div className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 bg-[#ebf5ff]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0a6ed1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
                </svg>
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <h3 className="text-[18px] font-bold text-[#32363a]">Confirm selected lines?</h3>
                <p className="text-[13.5px] text-[#6a6d70] mt-1 leading-relaxed">
                  You are about to confirm <strong>{selected.size}</strong> line{selected.size !== 1 ? 's' : ''} for PO <strong>{agreement.id}</strong>.
                </p>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#e5e5e5] flex justify-end gap-2 bg-[#fafbfc]">
              <button onClick={() => setConfirmModal(false)} className="h-10 px-5 text-[14px] font-semibold text-[#32363a] bg-white border border-[#d9d9d9] rounded-lg hover:bg-[#f5f6f7] transition-all">Cancel</button>
              <button onClick={handleSubmit} disabled={submitting} className="h-10 px-5 text-[14px] font-semibold text-white bg-[#0a6ed1] rounded-lg hover:bg-[#085caf] transition-all shadow-md disabled:opacity-50">OK</button>
            </div>
          </div>
        </div>
      )}

      {/* Success popup — rendered only after the lines were saved in ZP_PO_CONFIRM */}
      {result && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-3"
          style={{ background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)' }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[420px] p-6 text-center">
            <div className="w-14 h-14 rounded-full bg-[#e8f5e9] flex items-center justify-center mx-auto mb-3">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2e7d32" strokeWidth="2.5">
                <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
              </svg>
            </div>
            <div className="text-[16px] font-semibold text-[#2e7d32]">{result.message || 'Confirmed successfully'}</div>
            <div className="text-[13.5px] text-[#6a6d70] mt-1">
              {result.asnNum && (
                <>ASN No. <strong className="text-[#0a6ed1]">{result.asnNum}{result.fisYear ? '/' + result.fisYear : ''}</strong>{' '}</>
              )}
              {result.count} line{result.count !== 1 ? 's' : ''} confirmed and saved in SAP.
            </div>
            <button onClick={onSuccess} className="mt-5 px-6 h-10 text-[14px] font-semibold text-white bg-[#0a6ed1] rounded-lg hover:bg-[#085caf] transition-all shadow-md">
              OK
            </button>
          </div>
        </div>
      )}

      <div className="px-4 sm:px-6 lg:px-10 py-4 border-t border-[#e5e5e5] flex items-center justify-between bg-white shadow-[0_-2px_8px_rgba(0,0,0,0.04)]">
        <span className="text-[13px] text-[#6a6d70]">{selected.size} of {selectableIdx.length} selectable</span>
        <button onClick={handleSubmitClick} disabled={selected.size === 0 || submitting || !!partial || !!result}
          className="flex items-center gap-2 px-6 h-10 text-[14px] font-semibold text-white bg-[#0a6ed1] rounded-lg hover:bg-[#085caf] transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed">
          {submitting && <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"/>}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
          </svg>
          Submit
        </button>
      </div>
    </main>
  )
}

// ═══════════════════════════════════════════════════════════════
// SIDEBAR CONTENT
// ═══════════════════════════════════════════════════════════════
function SidebarContent({
  searchQuery, setSearchQuery,
  filteredAgreements, agreements,
  selectedAgreementId, handleSelectAgreement,
  listLoading, listError,
  filterRef, filterOpen, setFilterOpen,
  selectedPlants,
  plants, togglePlant,
  selectedBtnRef,
  activeSupplier, handleChangeSupplier,
}) {
  return (
    <>
      <div className="px-4 py-4 border-b border-[#e5e5e5] flex-shrink-0">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-semibold text-[#32363a]">Purchase Orders</h3>
          <span className="text-[12px] text-[#6a6d70] bg-[#f5f6f7] px-2.5 py-1 rounded-full font-medium">
            {filteredAgreements.length} of {agreements.length}
          </span>
        </div>

        <div className="flex flex-col gap-3">
          {activeSupplier && (
            <div className="flex items-center justify-between bg-[#ebf5ff] border border-[#0a6ed1]/30 rounded-lg px-3 py-2">
              <div>
                <div className="text-[10px] uppercase font-bold text-[#0a6ed1]/70 mb-0.5">Supplier Filter</div>
                <div className="text-[13px] font-semibold text-[#0a6ed1]">{activeSupplier}</div>
              </div>
              <button
                onClick={handleChangeSupplier}
                className="text-[12px] font-semibold text-[#0a6ed1] hover:bg-[#d9ecff] px-2 py-1 rounded transition-colors cursor-pointer"
              >
                Change
              </button>
            </div>
          )}
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const firstMatch = filteredAgreements[0]
                  if (firstMatch) handleSelectAgreement(firstMatch.id || firstMatch.poNo)
                }
              }}
              placeholder="Search by ID or plant"
              className="w-full h-10 pl-3.5 pr-16 text-[14px] border border-[#d9d9d9] rounded-lg bg-white focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/20 transition-all"
            />
            <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="w-7 h-7 flex items-center justify-center text-[#6a6d70] hover:text-[#cc1c14] rounded transition-all cursor-pointer">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const firstMatch = filteredAgreements[0]
                  if (firstMatch) handleSelectAgreement(firstMatch.id || firstMatch.poNo)
                }}
                className="w-7 h-7 flex items-center justify-center text-[#6a6d70] hover:text-[#0a6ed1] rounded transition-all cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0">
        {listLoading && agreements.length === 0 && (
          <div className="px-4 py-12 text-center text-[13px] text-[#6a6d70]">
            <div className="w-8 h-8 border-2 border-[#0a6ed1] border-t-transparent rounded-full animate-spin mx-auto mb-2"/>
            Loading…
          </div>
        )}
        {listError && (
          <div className="px-4 py-3 text-[13px] text-[#cc1c14] bg-[#fce8e6] border-b border-[#fad6d3]">{listError}</div>
        )}
        {!listLoading && !listError && (
          <>
            {filteredAgreements.map(a => {
              const isSelected = a.id === selectedAgreementId
              return (
                <button key={a.id} ref={isSelected ? selectedBtnRef : null}
                  onClick={() => handleSelectAgreement(a.id)}
                  className={`w-full text-left px-4 py-3.5 border-b border-[#e5e5e5] transition-all border-l-[3px] cursor-pointer ${isSelected ? 'bg-[#ebf5ff] border-l-[#0a6ed1]' : 'hover:bg-[#f5f6f7] border-l-transparent'}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[14px] font-bold text-[#0a6ed1]">{a.id}</span>
                    <span className="text-[11px] text-[#6a6d70] bg-[#f0f0f0] px-2 py-0.5 rounded font-medium">{a.type}</span>
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-[#6a6d70]">
                    <span className="truncate pr-2">
                      {a.plantName
                        ? (a.plantName.includes(a.plant) ? a.plantName : `${a.plantName} (${a.plant || ''})`)
                        : (a.plant || '—')}
                    </span>
                    <span className="flex-shrink-0">{a.date}</span>
                  </div>
                </button>
              )
            })}
            {filteredAgreements.length === 0 && (
              <div className="px-4 py-12 text-center text-[13px] text-[#6a6d70] anim-fade">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto mb-2 opacity-40">
                  <circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>
                </svg>
                No purchase orders found
              </div>
            )}
          </>
        )}
      </div>

      <div className="border-t border-[#e5e5e5] px-3 py-2.5 flex items-center justify-between flex-shrink-0" ref={filterRef}>
        <div className="relative">
          <button onClick={() => setFilterOpen(o => !o)}
            className={`relative w-9 h-9 flex items-center justify-center rounded-lg transition-all ${selectedPlants.length > 0 ? 'bg-[#ebf5ff] text-[#0a6ed1]' : 'text-[#0a6ed1] hover:bg-[#f0f7ff]'}`}
            title="Filter by plant">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 9v6l-4-2v-4L3 4z"/></svg>
            {selectedPlants.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] bg-[#cc1c14] text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">
                {selectedPlants.length}
              </span>
            )}
          </button>
          {filterOpen && (
            <div className="absolute bottom-11 left-0 w-60 bg-white border border-[#d9d9d9] rounded-lg shadow-xl z-50 anim-scale">
              <div className="px-3.5 py-2.5 border-b border-[#e5e5e5] flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#32363a]">Filter by Plant</span>
                {selectedPlants.length > 0 && (
                  <button onClick={() => togglePlant('CLEAR_ALL')} className="text-[12px] text-[#0a6ed1] hover:underline">Clear</button>
                )}
              </div>
              <div className="max-h-60 overflow-y-auto py-1">
                {plants.map(p => (
                  <label key={p.code} className="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-[#f5f6f7] cursor-pointer text-[13px] transition-colors">
                    <input type="checkbox" checked={selectedPlants.includes(p.code)} onChange={() => togglePlant(p.code)} className="accent-[#0a6ed1] w-4 h-4"/>
                    <span className="text-[#32363a]"><span className="font-medium">{p.code}</span> — <span className="text-[#6a6d70]">{p.name}</span></span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
export default function PurchaseOrder() {
  const navigate = useNavigate()

  const [activeSupplier, setActiveSupplier] = useState('')
  const [showF4, setShowF4] = useState(false)

  const [agreements,          setAgreements]          = useState([])
  const [listLoading,         setListLoading]         = useState(false)
  const [listError,           setListError]           = useState(null)
  const [selectedAgreementId, setSelectedAgreementId] = useState(() => sessionStorage.getItem('po_selected_id') || null)
  const [agreement,           setAgreement]           = useState(null)
  const [detailLoading,       setDetailLoading]       = useState(false)
  const [detailError,         setDetailError]         = useState(null)
  const [showConfirmView,     setShowConfirmView]     = useState(false)
  const [searchQuery,         setSearchQuery]         = useState('')
  const [selectedPlants,      setSelectedPlants]      = useState([])
  const [filterOpen,          setFilterOpen]          = useState(false)
  const [fromDate,            setFromDate]            = useState('')
  const [toDate,              setToDate]              = useState('')
  const filterRef      = useRef(null)
  const selectedBtnRef = useRef(null)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  // Load PO headers directly
  useEffect(() => {
    let cancelled = false
    setListLoading(true)
    setListError(null)
    purchaseOrderApi.listHeaders({ vendorNo: activeSupplier })
      .then(data => { if (!cancelled) setAgreements(data) })
      .catch(err  => { if (!cancelled) setListError(err.message) })
      .finally(()  => { if (!cancelled) setListLoading(false) })
    return () => { cancelled = true }
  }, [activeSupplier])

  useEffect(() => {
    if (!selectedAgreementId && agreements.length > 0) {
      const saved = sessionStorage.getItem('po_selected_id')
      const exists = saved && agreements.some(a => a.id === saved)
      const id = exists ? saved : agreements[0].id
      setSelectedAgreementId(id)
    }
  }, [agreements, selectedAgreementId])

  useEffect(() => {
    if (selectedAgreementId) sessionStorage.setItem('po_selected_id', selectedAgreementId)
  }, [selectedAgreementId])

  useEffect(() => {
    let cancelled = false
    if (!selectedAgreementId) { setAgreement(null); return }
    setDetailLoading(true); setDetailError(null)
    purchaseOrderApi.getPoDetail(selectedAgreementId, activeSupplier)
      .then(data => { if (!cancelled) setAgreement(data) })
      .catch(err  => { if (!cancelled) setDetailError(err.message) })
      .finally(()  => { if (!cancelled) setDetailLoading(false) })
    return () => { cancelled = true }
  }, [selectedAgreementId, activeSupplier])

  useEffect(() => {
    if (selectedBtnRef.current) {
      selectedBtnRef.current.scrollIntoView({ block: 'nearest', behavior: agreements.length > 0 ? 'smooth' : 'auto' })
    }
  }, [selectedAgreementId, agreements])

  useEffect(() => {
    const handler = (e) => { if (filterRef.current && !filterRef.current.contains(e.target)) setFilterOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (!mobileSidebarOpen) return
    const handler = (e) => {
      if (!e.target.closest('[data-sidebar]') && !e.target.closest('[data-sidebar-toggle]'))
        setMobileSidebarOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [mobileSidebarOpen])

  const plants = useMemo(() => {
    const map = new Map()
    agreements.forEach(a => { if (a.plant) map.set(a.plant, a.plantName) })
    return Array.from(map, ([code, name]) => ({ code, name }))
  }, [agreements])

  const filteredAgreements = useMemo(() => {
  return agreements
    .filter(a => {
      const q = searchQuery.trim().toLowerCase()
      const matchSearch = !q ||
        (a.id || '').toLowerCase().includes(q) ||
        (a.poNo || '').toLowerCase().includes(q) ||
        (a.plantName || '').toLowerCase().includes(q) ||
        (a.plant || '').toLowerCase().includes(q) ||
        (a.vendor || '').toLowerCase().includes(q) ||
        (a.vendorNo || '').toLowerCase().includes(q)

      const matchPlant = selectedPlants.length === 0 ||
        selectedPlants.includes(a.plant)

      return matchSearch && matchPlant
    })
    .sort((a, b) =>
      String(b.poNo || b.id || '').localeCompare(
        String(a.poNo || a.id || ''),
        undefined,
        { numeric: true }
      )
    )
}, [agreements, searchQuery, selectedPlants])

  const dateError = useMemo(() => {
    if (!fromDate || !toDate) return null
    const fIso = toStandardIso(fromDate)
    const tIso = toStandardIso(toDate)
    if (!fIso || !tIso) return null
    return fIso > tIso ? 'From Date must be earlier than To Date' : null
  }, [fromDate, toDate])

  const filteredItems = useMemo(() => {
    if (!agreement?.items) return []
    const fromIso = toStandardIso(fromDate)
    const toIso = toStandardIso(toDate)

    if (!fromIso && !toIso) return agreement.items

    return agreement.items.filter(item => {
      const itemIso = item.deliveryDateIso || toStandardIso(item.deliveryDate)
      // If item has no delivery date, keep it visible
      if (!itemIso) return true

      if (fromIso && itemIso < fromIso) return false
      if (toIso && itemIso > toIso) return false
      return true
    })
  }, [agreement, fromDate, toDate])

  const handleSelectAgreement = useCallback((id) => {
    setSelectedAgreementId(id)
    setShowConfirmView(false)
    setMobileSidebarOpen(false)
  }, [])

  const togglePlant = useCallback((plant) => {
    if (plant === 'CLEAR_ALL') { setSelectedPlants([]); return }
    setSelectedPlants(prev => prev.includes(plant) ? prev.filter(p => p !== plant) : [...prev, plant])
  }, [])

  // Create ASN works on CONFIRMED items only (the Create ASN page re-reads ZP_PO_CONFIRM / ZP_PUR_ASN_ITEM itself)
  const handleCreateAsn = async () => {
    if (!agreement || asnDisabled(agreement)) return
    const poNum = agreement.poNo || agreement.id
    const eligibleItems = (agreement.items || []).filter(
      i => i.status === 'Confirmed' || i.status === 'Partially Confirmed'
    )
    try {
      const pdirRefs = await purchaseOrderApi.getPdirRefs(poNum)
      navigate('/create-asn', { state: { agreement: { ...agreement, poNo: poNum, items: eligibleItems }, pdirRefs } })
    } catch (err) {
      console.error('Create ASN error:', err)
      navigate('/create-asn', { state: { agreement: { ...agreement, poNo: poNum, items: eligibleItems }, pdirRefs: [] } })
    }
  }

  const handleConfirm = () => setShowConfirmView(true)

  // Re-fetches the PO detail from SAP, which recomputes statuses and the Create ASN button state
  const handleConfirmSuccess = () => {
    setShowConfirmView(false)
    const id = selectedAgreementId
    setSelectedAgreementId(null)
    setTimeout(() => setSelectedAgreementId(id), 0)
  }

  const handleItemClick = (item) => {
    navigate('/po-lineitem', { state: { poNo: agreement.poNo || agreement.id, agreement, item } })
  }

  const sidebarProps = {
    searchQuery, setSearchQuery,
    filteredAgreements, agreements, selectedAgreementId, handleSelectAgreement,
    listLoading, listError, filterRef, filterOpen, setFilterOpen,
    selectedPlants, setSelectedPlants, plants, togglePlant,
    selectedBtnRef,
    activeSupplier, handleChangeSupplier: () => setShowF4(true),
  }

  const currentCompany = agreement
    ? `${agreement.companyCode}${agreement.companyCodeName ? ` (${agreement.companyCodeName})` : ''}`
    : undefined

  // const currentSupplier = agreement
  //   ? (agreement.vendor ? `${agreement.vendor}${agreement.vendorNo && !agreement.vendor.includes(agreement.vendorNo) ? ` (${agreement.vendorNo})` : ''}` : agreement.vendorNo)
  //   : activeSupplier || undefined
 const currentSupplier = agreement
  ? (agreement.vendor
      ? `${agreement.vendor}${agreement.vendorNo && !agreement.vendor.includes(agreement.vendorNo) ? ` (${agreement.vendorNo})` : ''}`
      : agreement.vendorNo)
  : activeSupplier || undefined

  const currentLocation = agreement?.vendorAddress || agreement?.plantDesc || undefined

  return (
    <PageLayout
      companyCode={currentCompany}
      supplierName={currentSupplier}
      supplierLocation={currentLocation}
    >
      <div className="bg-[#f5f6f7] h-full">
        {showF4 && (
          <F4SupplierPicker
            onClose={() => setShowF4(false)}
            onSelect={(code) => {
              setActiveSupplier(code)
              setShowF4(false)
            }}
          />
        )}

        {showConfirmView && agreement && (
          <ConfirmView agreement={agreement} onBack={() => setShowConfirmView(false)} onSuccess={handleConfirmSuccess}/>
        )}

        {!showConfirmView && (
          <div className="flex h-full">

            {mobileSidebarOpen && (
              <div className="fixed inset-0 bg-black/40 z-40 md:hidden" onClick={() => setMobileSidebarOpen(false)}/>
            )}

            <aside data-sidebar
              className={`fixed top-0 left-0 h-full w-[300px] bg-white border-r border-[#e5e5e5] flex flex-col z-50 md:hidden ${mobileSidebarOpen ? 'flex' : 'hidden'}`}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#e5e5e5] bg-[#fafbfc]">
                <span className="text-[14px] font-semibold text-[#32363a]">Purchase Orders</span>
                <button onClick={() => setMobileSidebarOpen(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-[#6a6d70] hover:text-[#cc1c14] hover:bg-[#fce8e6] transition-all cursor-pointer">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <path d="M18 6L6 18M6 6l12 12"/>
                  </svg>
                </button>
              </div>
              <SidebarContent {...sidebarProps}/>
            </aside>

            <aside data-sidebar
              className="hidden md:flex overflow-hidden flex-col bg-white border-r border-[#e5e5e5] flex-shrink-0 h-full w-[300px] lg:w-[340px]">
              <SidebarContent {...sidebarProps}/>
            </aside>

            <main className="flex-1 bg-white overflow-y-auto h-full flex flex-col min-w-0">
              {detailLoading && (
                <div className="flex-1 flex items-center justify-center py-20">
                  <div className="w-10 h-10 border-2 border-[#0a6ed1] border-t-transparent rounded-full animate-spin"/>
                </div>
              )}

              {!detailLoading && detailError && (
                <div className="flex-1 flex flex-col items-center justify-center py-20 text-[#cc1c14] gap-2">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
                  </svg>
                  <p className="text-[14px]">{detailError}</p>
                </div>
              )}

              {!detailLoading && !detailError && !agreement && (
                <div className="flex-1 flex flex-col items-center justify-center py-20 text-[#6a6d70] gap-3">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="opacity-30">
                    <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                  </svg>
                  <p className="text-[14px]">Select a purchase order</p>
                </div>
              )}

              {!detailLoading && !detailError && agreement && (
                <>
                  {/* PO Header - Fully responsive for mobile, tablet/iPad, and desktop */}
                  <div className="px-4 sm:px-6 lg:px-10 pt-4 sm:pt-6 pb-4 sm:pb-5 border-b border-[#e5e5e5] bg-gradient-to-b from-[#fafbfc] to-white flex-shrink-0">
                    <div className="flex items-center justify-between mb-4 flex-wrap gap-2.5">
                      <div className="flex items-center gap-3">
                        {/* Mobile-only sleek button to select PO (hidden on desktop) */}
                        <button
                          type="button"
                          onClick={() => setMobileSidebarOpen(prev => !prev)}
                          className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#0a6ed1]/30 bg-[#eff6ff] text-[#0a6ed1] hover:bg-[#dbeafe] transition-all shadow-xs cursor-pointer select-none text-[12px] font-bold"
                          title="Select Purchase Order"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <path d="M9 3v18" />
                          </svg>
                          <span>POs</span>
                        </button>
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-[#6a6d70] font-semibold">Purchase Order</div>
                          <h2 className="text-[18px] sm:text-[22px] font-bold text-[#0a6ed1] tracking-tight">{agreement.poNo}</h2>
                        </div>
                      </div>
                      <span className="text-[12px] sm:text-[13px] text-[#6a6d70] bg-white px-3 py-1.5 rounded-lg border border-[#e5e5e5] shadow-sm whitespace-nowrap ml-auto sm:ml-0">
                        {agreement.date}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[14px]">
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-[#6a6d70] font-semibold mb-1">Vendor</div>
                        <div className="text-[#32363a] font-medium">{agreement.vendor || '—'}</div>
                        {/* <div className="text-[#32363a] font-medium">{agreement.vendorName || '—'}</div> */}
                      </div>
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-[#6a6d70] font-semibold mb-1">Plant</div>
                        <div className="text-[#32363a] font-medium">
                          {agreement.plantDesc?.includes(agreement.plant)
                            ? agreement.plantDesc
                            : `${agreement.plantDesc || ''} (${agreement.plant || ''})`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Tab indicator */}
                  <div className="px-4 sm:px-6 lg:px-10 pt-5 flex-shrink-0">
                    <div className="inline-flex flex-col items-center pb-2.5 border-b-2 border-[#0a6ed1]">
                      <div className="w-10 h-10 rounded-full bg-[#0a6ed1] flex items-center justify-center mb-1.5 shadow-md">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
                          <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                        </svg>
                      </div>
                      <span className="text-[13px] text-[#0a6ed1] font-semibold">Items</span>
                    </div>
                  </div>

                  {/* Date filters */}
                  <div className="px-4 sm:px-6 lg:px-10 py-4 border-b border-[#e5e5e5] flex-shrink-0">
                    <div className="flex flex-wrap gap-3 items-end">
                      <div>
                        <label className="block text-[12px] text-[#6a6d70] mb-1.5 font-semibold">Delivery From Date</label>
                        <input
                          type="date"
                          value={fromDate}
                          onChange={e => setFromDate(e.target.value)}
                          className={`w-full h-9 pl-3 pr-2 text-[13px] border rounded-lg bg-white focus:outline-none focus:ring-2 transition-all ${dateError ? 'border-[#cc1c14] focus:ring-[#cc1c14]/20' : 'border-[#d9d9d9] focus:border-[#0a6ed1] focus:ring-[#0a6ed1]/20'}`}
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] text-[#6a6d70] mb-1.5 font-semibold">To Date</label>
                        <input
                          type="date"
                          value={toDate}
                          onChange={e => setToDate(e.target.value)}
                          className={`w-full h-9 pl-3 pr-2 text-[13px] border rounded-lg bg-white focus:outline-none focus:ring-2 transition-all ${dateError ? 'border-[#cc1c14] focus:ring-[#cc1c14]/20' : 'border-[#d9d9d9] focus:border-[#0a6ed1] focus:ring-[#0a6ed1]/20'}`}
                        />
                      </div>
                      <button onClick={() => { setFromDate(''); setToDate('') }}
                        className="h-9 px-4 text-[13px] font-semibold text-[#cc1c14] bg-[#fce8e6] rounded-lg hover:bg-[#fad6d3] transition-all self-end cursor-pointer">
                        Clear
                      </button>
                    </div>
                    {dateError && (
                      <div className="mt-2 flex items-center gap-1.5 text-[13px] text-[#cc1c14]">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
                        </svg>
                        {dateError}
                      </div>
                    )}
                  </div>

                  {/* Items table */}
                  <div className="px-4 sm:px-6 lg:px-10 pt-4 pb-6 overflow-hidden flex flex-col flex-1">
                    <div className="rounded-xl border border-[#e5e5e5] shadow-sm overflow-auto w-full max-h-full">
                      <table className="w-full text-[13px]" style={{ minWidth: '760px', borderCollapse: 'collapse' }}>
                        <thead className="sticky top-0 z-10">
                          <tr className="bg-gradient-to-b from-[#fafbfc] to-[#f5f6f7] border-b border-[#e5e5e5] text-[#6a6d70]">
                            {['Item No', 'Material', 'HSN Code', 'Storage Location', 'PO Qty', 'Confirmed Qty', 'Delivered Qty', 'Unit Price (INR)', 'Status', ''].map((h, i) => (
                              <th key={i} className={`font-semibold py-3.5 px-4 text-[12px] ${i === 9 ? 'w-10' : 'text-left'}`}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredItems.length === 0 ? (
                            <tr><td colSpan={10} className="py-12 text-center text-[13px] text-[#6a6d70]">No items found</td></tr>
                          ) : filteredItems.map((item, idx) => (
                            <tr key={`${item.itemNo}-${idx}`} onClick={() => handleItemClick(item)}
                              className="border-b border-[#f0f0f0] last:border-b-0 hover:bg-[#ebf5ff] cursor-pointer transition-colors group">

                              <td className="py-3.5 px-4 font-semibold text-[#32363a]">{item.itemNo}</td>

                              <td className="py-3.5 px-4">
                                <div className="text-[#32363a] font-semibold text-[13px]">{item.materialName}</div>
                                <div className="text-[#0a6ed1] text-[12px] font-bold mt-0.5 hover:underline">{item.materialNumber}</div>
                              </td>

                              <td className="py-3.5 px-4 text-[#32363a]">{item.hsnCode || '—'}</td>

                              <td className="py-3.5 px-4 text-[#32363a] font-medium">{item.storageLocation || '—'}</td>

                              <td className="py-3.5 px-4">
                                <span className="font-bold text-[#1f2937]">{item.poQty}</span>{' '}
                                <span className="text-[#4b5563] text-[12px]">{item.deliveryUnit || 'NO'}</span>
                              </td>

                              <td className="py-3.5 px-4">
                                <span className="font-bold text-[#1f2937]">{item.confirmQty}</span>{' '}
                                <span className="text-[#4b5563] text-[12px]">{item.deliveryUnit || 'NO'}</span>
                              </td>

                              <td className="py-3.5 px-4">
                                <span className="font-bold text-[#1f2937]">{item.deliveredQty}</span>{' '}
                                <span className="text-[#4b5563] text-[12px]">{item.deliveryUnit || 'NO'}</span>
                              </td>

                              <td className="py-3.5 px-4 font-medium text-[#1f2937]">
                                {item.unitPrice && item.unitPrice !== '0.00' ? item.unitPrice : '—'}
                              </td>

                              <td className="py-3.5 px-4 font-semibold">
                                <StatusBadge status={item.status} />
                              </td>

                              <td className="py-3.5 px-3">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
                                  className="text-[#0a6ed1] group-hover:translate-x-1 transition-transform">
                                  <path d="M9 18l6-6-6-6"/>
                                </svg>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Footer actions — Always visible, no role gating */}
                  <div className="px-4 sm:px-6 lg:px-10 py-4 border-t border-[#e5e5e5] flex items-center justify-between gap-3 flex-shrink-0 bg-white shadow-[0_-2px_8px_rgba(0,0,0,0.04)]">
                    <div className="relative group">
                      <button onClick={asnDisabled(agreement) ? undefined : handleCreateAsn}
                        disabled={asnDisabled(agreement)}
                        className={`flex items-center gap-2 px-4 sm:px-5 h-11 text-[14px] font-semibold text-[#0a6ed1] bg-[#ebf5ff] border border-[#0a6ed1] rounded-lg transition-all select-none ${asnDisabled(agreement) ? 'opacity-45 cursor-not-allowed grayscale-[0.3]' : 'hover:bg-[#d9ecff] hover:scale-[1.02] active:scale-[0.98]'}`}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                          <path d="M12 5v14M5 12h14"/>
                        </svg>
                        Create ASN
                      </button>
                      {asnDisabled(agreement) && (
                        <div className="absolute bottom-full left-0 mb-2 px-3 py-1.5 bg-[#32363a] text-white text-[12px] rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 shadow-lg">
                          {agreement.asnStateUnavailable
                            ? 'Could not read confirmation status from SAP'
                            : 'No confirmed items available for ASN creation'}
                          <div className="absolute top-full left-4 border-4 border-transparent border-t-[#32363a]"/>
                        </div>
                      )}
                    </div>
                    <button onClick={canConfirm(agreement.items) ? handleConfirm : undefined}
                      disabled={!canConfirm(agreement.items)}
                      className={`flex items-center gap-2 px-4 sm:px-6 h-11 text-[14px] font-semibold text-white bg-[#0a6ed1] border border-[#0a6ed1] rounded-lg transition-all shadow-md ${canConfirm(agreement.items) ? 'hover:bg-[#085caf] hover:scale-[1.02] active:scale-[0.98]' : 'opacity-40 cursor-not-allowed'}`}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                      </svg>
                      Confirm
                    </button>
                  </div>
                </>
              )}
            </main>
          </div>
        )}
      </div>
    </PageLayout>
  )
}