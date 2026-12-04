import { useEffect, useState } from 'react'
import { Search, X, RefreshCw, AlertTriangle } from 'lucide-react'

// F4 value help: loads the rows once from SAP, filters them in the browser while typing,
// row click selects. Same look as the ASN value help in Goods Movement. No sample data.
export default function ValueHelpDialog({ title, columns, load, onSelect, onClose }) {
  const [term, setTerm] = useState('')
  const [rows, setRows] = useState([])
  const [state, setState] = useState('loading') // loading | ready | error
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setState('loading')
    load()
      .then((r) => { if (alive) { setRows(r || []); setState('ready') } })
      .catch((e) => { if (alive) { setError(e.message || 'Could not load the list.'); setState('error') } })
    return () => { alive = false }
  }, [load])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const t = term.trim().toLowerCase()
  const shown = t
    ? rows.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(t)))
    : rows

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px] animate-fade-in">
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-[720px] border border-[#e5e5e5] flex flex-col animate-scale" style={{ maxHeight: '80vh' }}>
        <div className="relative px-5 py-3.5 border-b border-[#e5e5e5] bg-[#fafafa]">
          <h3 className="text-[15px] font-bold text-[#1f2937]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#64748b] hover:text-[#1f2937] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
            title="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="px-5 pt-4 pb-3">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6a6d70]" />
            <input
              autoFocus
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search"
              className="w-full h-9 pl-9 pr-3 text-[13px] border border-[#d9d9d9] rounded-lg focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/15"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto px-5 pb-5">
          {state === 'loading' && (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#6a6d70]">
              <RefreshCw size={15} className="animate-spin" /> Loading…
            </div>
          )}
          {state === 'error' && (
            <div className="flex items-start gap-2 px-3 py-2 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-[12.5px] text-[#cc1c14]">
              <AlertTriangle size={15} className="flex-shrink-0 mt-[1px]" />
              <span className="leading-snug">{error}</span>
            </div>
          )}
          {state === 'ready' && (
            shown.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#6a6d70]">No matching entries</div>
            ) : (
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] text-[#475569]">
                    {columns.map((c) => (
                      <th key={c.key} className="text-left font-semibold py-2 px-3 border-b border-[#e5e5e5] whitespace-nowrap">{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r, i) => (
                    <tr
                      key={r.id || i}
                      onClick={() => onSelect(r)}
                      className="cursor-pointer hover:bg-[#eff6ff] border-b border-[#f1f5f9]"
                    >
                      {columns.map((c) => (
                        <td key={c.key} className="py-2 px-3 text-[#334155] whitespace-nowrap">{r[c.key] || ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      </div>
    </div>
  )
}
