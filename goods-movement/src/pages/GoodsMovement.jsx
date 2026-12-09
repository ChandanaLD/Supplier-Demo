import { useState, useMemo, useEffect, useRef } from 'react'
import PageLayout from '../layouts/PageLayout.jsx'
import CreateMovement from './createMovement.jsx'
import { goodsMovementApi, authConfig, compareTrackings, getStatusBadgeStyle } from '../services/GoodsMovement.js'
import { useNavigate } from 'react-router-dom'
import { generateShipmentNote } from '../services/generateShipmentNote.js'
import { getAsnAppUrl } from '../config/app.js'
import {
  FilePlus, Truck, Clock, ChevronRight, RefreshCw, X, Printer, Search,
  Car, ShieldCheck, HardHat, CalendarDays, Phone, User, Hash, Banknote,
  Edit3, Barcode, CheckCircle2, ChevronLeft, Files, LogIn, PackageCheck,
  Building, PlayCircle, AlertTriangle, Menu, SlidersHorizontal, ChevronUp, ChevronDown, Check
} from 'lucide-react'
import { useUser } from '../context/UserContext.jsx'

// ═══════════════════════════════════════════════════════════════
// TIMELINE DEFINITION (6 STEPS TOTAL)
// ═══════════════════════════════════════════════════════════════
const TIMELINE_STEPS = [
  { key: 'created',        label: 'Created',         Icon: FilePlus     },
  { key: 'shipped',        label: 'Shipped',         Icon: Truck        },
  { key: 'gate_reporting', label: 'Gate Reporting',  Icon: Clock        },
  { key: 'gate_entry',     label: 'Gate Entry (IN)', Icon: LogIn        },
  { key: 'goods_received', label: 'Goods Received',  Icon: PackageCheck },
  { key: 'completed',      label: 'Completed',       Icon: Building     },
]

// Link from the ASN app: ?tracking=0000000047&year=2026 ("0000000047/2026" also accepted; old name ?track=)
function readTrackingParam() {
  const params = new URLSearchParams(window.location.search)
  const [no, yearInPath] = String(params.get('tracking') || params.get('track') || '').split('/')
  const trackingNo = String(no || '').trim()
  if (!trackingNo) return null
  return { trackingNo, year: String(params.get('year') || yearInPath || '').trim() }
}

const stripZeros = (v) => String(v ?? '').trim().replace(/^0+/, '')

export default function GoodsMovement() {
  const { loginId, loginType } = useUser()

  authConfig.loginId = loginId
  authConfig.loginType = loginType

  const navigate = useNavigate()
  const [trackings, setTrackings] = useState([])
  const [tracking, setTracking] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  // Tracking from the link, waiting to be selected once the sidebar list has loaded.
  const pendingTrackRef = useRef(undefined)
  if (pendingTrackRef.current === undefined) pendingTrackRef.current = readTrackingParam()
  // A linked tracking number starts in the sidebar search, so the list shows that tracking.
  const [searchQuery, setSearchQuery] = useState(() => pendingTrackRef.current?.trackingNo || '')
  const [activeTab, setActiveTab] = useState('timeline') // 'timeline' | 'asn'
  const [timelinePage, setTimelinePage] = useState(0) // 0: Page 1, 1: Page 2
  const [showCreateMovement, setShowCreateMovement] = useState(false)
  const [editTrackingData, setEditTrackingData] = useState(null)
  const [printLoading, setPrintLoading] = useState(false)

  // Edit Details Modal State
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editForm, setEditForm] = useState({
    asn: '',
    vehicleNumber: '',
    invoiceNumber: '',
  })
  const [editSaving, setEditSaving] = useState(false)
  const [editSuccessMsg, setEditSuccessMsg] = useState('')
  const [editError, setEditError] = useState('')
  // Values filled in when the ASN was picked, so only changed values are saved
  const [editOriginal, setEditOriginal] = useState({ vehicleNumber: '', invoiceNumber: '' })

  // Select ASN Value Help Modal State
  const [asnHelpOpen, setAsnHelpOpen] = useState(false)
  const [asnHelpSearch, setAsnHelpSearch] = useState('')
  const [asnHelpList, setAsnHelpList] = useState([])

  // Cancel Movement Modal State
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelLoading, setCancelLoading] = useState(false)
  const [cancelError, setCancelError] = useState(null)
  const [cancelSuccess, setCancelSuccess] = useState(false)

  // Start Shipment State
  const [shipmentLoading, setShipmentLoading] = useState(false)
  const [confirmShipmentOpen, setConfirmShipmentOpen] = useState(false)
  const [shipmentModalOpen, setShipmentModalOpen] = useState(false)
  const [shipmentModalMsg, setShipmentModalMsg] = useState('')
  const [shipmentError, setShipmentError] = useState(null)
  // Shipment Details popup (Date read-only today, Time, ETA) and Retry saving after a failed table write
  const [shipForm, setShipForm] = useState({ date: '', time: '', eta: '' })
  const [shipFormError, setShipFormError] = useState('')
  const [shipmentPending, setShipmentPending] = useState(null)
  const [shipmentRetrying, setShipmentRetrying] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  // Sort, filter & collapsible header states
  const [detailsExpanded, setDetailsExpanded] = useState(true)
  const [sortBy, setSortBy] = useState('latest') // 'latest' | 'oldest'
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | 'yet_to_ship' | 'in_transit'
  const [filterMenuOpen, setFilterMenuOpen] = useState(false)
  const filterMenuRef = useRef(null)

  // Close filter menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target)) {
        setFilterMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Processed, filtered and sorted tracking list
  const processedTrackings = useMemo(() => {
    let list = [...trackings]

    // 1. Status Filter
    if (statusFilter === 'yet_to_ship') {
      list = list.filter((t) => String(t.status || '').toLowerCase().includes('yet to ship'))
    } else if (statusFilter === 'in_transit') {
      list = list.filter((t) => String(t.status || '').toLowerCase().includes('in transit'))
    }

    // 2. Sorting by Date (latest first) & SAP Tracking Sequence Number
    list.sort((a, b) => compareTrackings(a, b, sortBy))

    return list
  }, [trackings, sortBy, statusFilter])

  // Load tracking list
  useEffect(() => {
    let cancelled = false
    goodsMovementApi.listTrackings({ search: searchQuery })
      .then((data) => {
        if (!cancelled) {
          setTrackings(data)
          const pending = pendingTrackRef.current
          if (pending) {
            // Linked tracking: pick the matching row (leading zeros ignored, year if given; list is newest first)
            pendingTrackRef.current = null
            const url = new URL(window.location.href)
            url.searchParams.delete('tracking'); url.searchParams.delete('track'); url.searchParams.delete('year')
            window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
            const match = data.find((t) =>
              stripZeros(t.trackingNo) === stripZeros(pending.trackingNo) &&
              (!pending.year || !t.year || String(t.year) === pending.year))
            if (match) {
              setSelectedId(match.id)
              requestAnimationFrame(() => {
                document.querySelector(`[data-track-id="${CSS.escape(match.id)}"]`)?.scrollIntoView({ block: 'nearest' })
              })
            }
            // No match: search stays filled and the sidebar shows its usual empty state
          } else if (data.length && !selectedId) {
            setSelectedId(data[0].id)
          }
        }
      })
      .catch((err) => console.error(err))
    return () => { cancelled = true }
  }, [searchQuery])

  // Load detail on selection
  useEffect(() => {
    let cancelled = false
    if (!selectedId) {
      setTracking(null)
      return
    }
    // Always auto-expand header details when switching between tracking numbers
    setDetailsExpanded(true)
    goodsMovementApi.getTracking(selectedId)
      .then((data) => {
        if (!cancelled && data) {
          setTracking(data)
          setTimelinePage(0)
        }
      })
      .catch((err) => console.error(err))
    return () => { cancelled = true }
  }, [selectedId])

  // Open Edit Details popup (In Transit only): the user picks the ASN first, then vehicle/invoice fill in
  const handleOpenEditDetails = () => {
    if (!tracking) return
    setEditForm({ asn: '', vehicleNumber: '', invoiceNumber: '' })
    setEditOriginal({ vehicleNumber: '', invoiceNumber: '' })
    setEditError('')
    setEditModalOpen(true)
  }

  // ASN value help: only the (not cancelled) ASNs of this tracking
  const handleOpenAsnHelp = () => {
    if (!tracking) return
    const list = (tracking.asns || [])
      .filter((a) => String(a.isCancelled || '').trim().toUpperCase() !== 'X')
      .map((a) => ({ asnId: a.asnId, invoiceNumber: a.invoiceNumber || '' }))
    setAsnHelpSearch('')
    setAsnHelpList(list)
    setAsnHelpOpen(true)
  }

  const filteredAsnHelpList = useMemo(() => {
    const q = asnHelpSearch.trim().toLowerCase()
    if (!q) return asnHelpList
    return asnHelpList.filter(
      (a) => a.asnId.toLowerCase().includes(q) || a.invoiceNumber.toLowerCase().includes(q)
    )
  }, [asnHelpList, asnHelpSearch])

  // Select ASN: vehicle number from the tracking header, invoice number from that ASN
  const handleSelectAsn = (selected) => {
    const filled = {
      vehicleNumber: tracking?.vehicleRegNo || tracking?.vehicleNo || '',
      invoiceNumber: selected.invoiceNumber || '',
    }
    setEditForm({ asn: selected.asnId, ...filled })
    setEditOriginal(filled)
    setEditError('')
    setAsnHelpOpen(false)
  }

  // Save Edit Details: MERGE the changed values (ZP_TRACKING_HEAD / ZP_TRACKING_ASN)
  const handleSaveEditDetails = async () => {
    if (!tracking) return
    if (!editForm.asn) {
      setEditError('Select an ASN first.')
      return
    }
    if (!editForm.vehicleNumber.trim()) {
      setEditError('Vehicle Number is required.')
      return
    }
    setEditSaving(true)
    setEditError('')
    try {
      const result = await goodsMovementApi.updateTransitDetails(
        tracking,
        editForm.asn,
        { vehicleNumber: editForm.vehicleNumber /* , invoiceNumber: editForm.invoiceNumber */ },
        editOriginal
      )
      if (!result.changed) {
        setEditError('No changes to save.')
        return
      }
      setEditModalOpen(false)
      setEditSuccessMsg('Tracking details updated successfully')
      setTimeout(() => setEditSuccessMsg(''), 4000)
    } catch (err) {
      console.error('Update failed:', err)
      setEditError(err.message || 'Failed to save the changes. Please try again.')
    } finally {
      setEditSaving(false)
    }
    // Reload from SAP so the screen shows what was saved
    try {
      const [refreshed, list] = await Promise.all([
        goodsMovementApi.getTracking(tracking.id),
        goodsMovementApi.listTrackings({ search: searchQuery }),
      ])
      if (refreshed) setTracking(refreshed)
      setTrackings(list)
    } catch (err) {
      console.error('Refresh after edit failed:', err)
    }
  }

  // Print Tracking
  const handlePrint = async () => {
    if (!tracking || printLoading) return
    // No challan for a cancelled tracking
    if (String(tracking.status || '').toLowerCase().includes('cancel') || tracking.isCancelled) return
    setPrintLoading(true)
    try {
      await generateShipmentNote(tracking)
    } catch (err) {
      console.error('Print failed:', err)
    } finally {
      setPrintLoading(false)
    }
  }

  // Confirm Cancel Movement
  const handleConfirmCancelMovement = async () => {
    if (!tracking) return
    setCancelLoading(true)
    setCancelError(null)
    try {
      await goodsMovementApi.cancelTracking(tracking.id, tracking.asns || [])
      tracking.status = 'Cancelled'
      tracking.statusColor = 'red'
      if (tracking.asns) {
        tracking.asns.forEach((a) => { a.isCancelled = 'X' })
      }
      setTracking({ ...tracking })
      setCancelSuccess(true)
      goodsMovementApi.listTrackings({ search: searchQuery }).then(setTrackings)
    } catch (err) {
      setCancelError(err.message || 'Failed to cancel movement. Please try again.')
    } finally {
      setCancelLoading(false)
    }
  }

  // Open the Shipment Details popup: Date = today (read-only), Time = now, ETA defaults to today
  const openShipmentDetails = () => {
    const now = new Date()
    const p = (n) => String(n).padStart(2, '0')
    const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
    setShipForm({ date: today, time: `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`, eta: today })
    setShipFormError('')
    setShipmentError(null)
    setShipmentPending(null)
    setConfirmShipmentOpen(true)
  }

  // Reload the tracking and the list from SAP after Start Shipment
  const reloadAfterShipment = async (id) => {
    try {
      const [freshTracking, freshList] = await Promise.all([
        goodsMovementApi.getTracking(id),
        goodsMovementApi.listTrackings({ search: searchQuery }),
      ])
      if (freshTracking) setTracking(freshTracking)
      if (freshList) setTrackings(freshList)
    } catch (err) {
      console.error('Refresh after start shipment failed:', err)
    }
  }

  // Submit on the Shipment Details popup: IBDs (ZHTTP_SHIPMENT), then save status, IBDs, date, time, ETA
  const handleStartShipment = async () => {
    if (!tracking || shipmentLoading) return
    if (!shipForm.date || !shipForm.time || !shipForm.eta) {
      setShipFormError('Date, Time and ETA (Delivery Date) are required.')
      return
    }
    if (shipForm.eta < shipForm.date) {
      setShipFormError('ETA (Delivery Date) cannot be before the shipment date.')
      return
    }
    setShipFormError('')
    setShipmentLoading(true)
    setShipmentError(null)
    try {
      const result = await goodsMovementApi.startShipment(tracking, shipForm)
      await reloadAfterShipment(tracking.id)
      setShipmentModalMsg(result?.message || `Tracking number ${tracking.id} has been shipped successfully`)
      setConfirmShipmentOpen(false)
      setShipmentModalOpen(true)
    } catch (err) {
      setConfirmShipmentOpen(false)
      if (err.shipmentStarted && err.pendingUpdate) {
        // The shipment is started in SAP; only some details weren't saved: normal success dialog
        // plus a small note with Retry under the header (no second ZHTTP_SHIPMENT)
        console.warn('[GoodsMovement] Shipment started, details not saved:', err.message)
        setShipmentPending({ ...err.pendingUpdate, error: err.message })
        await reloadAfterShipment(tracking.id)
        setShipmentModalMsg(err.sapMessage || `Tracking number ${tracking.id} has been shipped successfully`)
        setShipmentModalOpen(true)
      } else {
        setShipmentError(err.message || 'Failed to start shipment.')
      }
    } finally {
      setShipmentLoading(false)
    }
  }

  // Repeat only the table writes of a Start Shipment whose IBDs were already created
  const handleRetryShipmentSave = async () => {
    if (!shipmentPending || shipmentRetrying || !tracking) return
    setShipmentRetrying(true)
    try {
      await goodsMovementApi.retryShipmentUpdate(shipmentPending)
      setShipmentPending(null)
      await reloadAfterShipment(tracking.id)
      setEditSuccessMsg('Shipment details saved')
      setTimeout(() => setEditSuccessMsg(''), 4000)
    } catch (err) {
      console.warn('[GoodsMovement] Retry saving failed:', err.message)
      setShipmentPending((prev) => (prev ? { ...prev, error: err.message } : prev))
    } finally {
      setShipmentRetrying(false)
    }
  }

  // OK on the success dialog
  const handleShipmentModalConfirm = () => {
    setShipmentModalOpen(false)
  }

  // Navigate to ASN in Advance Shipment Notes App
  const handleNavigateToAsn = (asnId) => {
    if (!asnId || asnId === '—') return
    const targetUrl = getAsnAppUrl(asnId)
    window.location.href = targetUrl
  }

  const isYetToShip = String(tracking?.status || '').toLowerCase().includes('yet to ship')
  // Cancelled = status text says so, or the head carries a cancellation (CancelledAt / CancelledBy)
  const isCancelled = String(tracking?.status || '').toLowerCase().includes('cancel') || !!tracking?.isCancelled
  // Edit Details only when SAP says 'In Transit' (no tab for a blank status)
  const isInTransit = String(tracking?.status || '').toLowerCase() === 'in transit'

  if (showCreateMovement) {
    return (
      <CreateMovement
        editData={editTrackingData}
        onBack={(newTrackingId) => {
          const editedId = editTrackingData?.id
          setShowCreateMovement(false)
          setEditTrackingData(null)
          goodsMovementApi.listTrackings({ search: searchQuery }).then(setTrackings)
          if (newTrackingId) {
            setSelectedId(newTrackingId)
          }
          // After an edit, reload the same tracking so the header shows the saved values
          if (editedId && (!newTrackingId || newTrackingId === editedId)) {
            goodsMovementApi.getTracking(editedId)
              .then((data) => { if (data) setTracking(data) })
              .catch((err) => console.error(err))
          }
        }}
      />
    )
  }

  // Slice timeline according to active page (Page 1 = 0..5, Page 2 = 1..6)
  const visibleSteps = timelinePage === 0 ? TIMELINE_STEPS.slice(0, 5) : TIMELINE_STEPS.slice(1, 6)

  return (
    <PageLayout
        companyCode={tracking?.headerCompany || ''}
        supplierName={tracking?.headerSupplier || ''}
        supplierLocation={tracking?.headerLocation || ''}
      >
      <div className="bg-[#f3f6fb] flex-1 flex flex-col h-full min-h-0 overflow-hidden font-sans">
        {/* Mobile Backdrop */}
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/40 z-40 md:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
        )}

        {/* Mobile Drawer */}
        <aside
          className={`fixed top-0 left-0 h-full w-[300px] sm:w-[320px] bg-white border-r border-[#e4e9f1] flex flex-col z-50 md:hidden shadow-2xl transition-transform duration-200 ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 py-3 border-b border-[#e4e9f1] bg-[#fafbfc] flex items-center justify-between flex-shrink-0">
            <h3 className="text-[14px] font-bold text-[#0f2d59]">Tracking Number List</h3>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-[#5c6880] hover:text-[#cc1c14] hover:bg-[#fce8e6] transition-all cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
          {/* Search Bar */}
          <div className="p-3 border-b border-[#e4e9f1] bg-white flex-shrink-0">
            <div className="relative flex items-center">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="w-full h-8 pl-3 pr-20 text-[13px] border border-[#d9d9d9] rounded focus:outline-none focus:border-[#0a6ed1]"
              />
              <div className="absolute right-2 flex items-center gap-2 text-[#6a6d70]">
                <Search size={14} className="hover:text-[#0a6ed1]" />
                <RefreshCw
                  size={13}
                  className="cursor-pointer hover:text-[#0a6ed1]"
                  onClick={() => {
                    goodsMovementApi.listTrackings({ search: searchQuery }).then(setTrackings)
                  }}
                  title="Refresh list"
                />
                <button
                  type="button"
                  onClick={() => setFilterMenuOpen((prev) => !prev)}
                  className={`p-1 rounded hover:text-[#0a6ed1] transition-colors cursor-pointer flex items-center justify-center relative ${
                    filterMenuOpen || statusFilter !== 'all' || sortBy !== 'latest'
                      ? 'text-[#0a6ed1] bg-[#eff6ff]'
                      : 'text-[#6a6d70]'
                  }`}
                  title="Sort and filter"
                >
                  <SlidersHorizontal size={13} />
                  {(statusFilter !== 'all' || sortBy !== 'latest') && (
                    <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-[#0a6ed1] rounded-full" />
                  )}
                </button>
              </div>
            </div>
          </div>
          {/* List of Trackings */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {processedTrackings.map((t) => {
              const isSelected = t.id === selectedId

              return (
                <button
                  key={t.id}
                  data-track-id={t.id}
                  onClick={() => {
                    setSelectedId(t.id)
                    setMobileSidebarOpen(false)
                  }}
                  className={`w-full text-left px-4 py-3 border-b border-[#e4e9f1] transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#ebf5ff] border-l-4 border-l-[#0a6ed1]'
                      : 'hover:bg-[#f9fafb] border-l-4 border-l-transparent'
                  }`}
                >
                  <div className="font-bold text-[14px] text-[#0f2d59] mb-1">{t.id}</div>
                  <div className="flex items-center justify-between text-[12px] text-[#6a6d70] mb-0.5">
                    <span>{t.transportMode || 'By Road'}</span>
                    <span>{t.date}</span>
                  </div>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[#6a6d70]">Plant: {t.plant}</span>
                    {t.status && (
                    <span
                      className={`font-semibold px-2 py-0.5 rounded-full text-[11px] ${getStatusBadgeStyle(t.status).classes}`}
                    >
                      {t.status}
                    </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
          {/* Bottom Create Button inside Mobile Drawer */}
          <div className="p-3 border-t border-[#e4e9f1] bg-white flex justify-end flex-shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditTrackingData(null)
                setShowCreateMovement(true)
                setMobileSidebarOpen(false)
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded transition-all shadow-sm cursor-pointer"
            >
              <span className="text-[16px] leading-none">+</span> Create
            </button>
          </div>
        </aside>

        {/* Main Flex Body: Desktop Sidebar + Right Panel */}
        <div className="flex flex-1 h-full min-h-0 border-t border-[#e4e9f1] overflow-hidden">
          {/* ═══════════════════════════════════════════════════════ */}
          {/* DESKTOP SIDEBAR: TRACKING NUMBER LIST */}
          {/* ═══════════════════════════════════════════════════════ */}
          <aside className="hidden md:flex w-[300px] lg:w-[330px] bg-white border-r border-[#e4e9f1] flex-col flex-shrink-0 h-full min-h-0 overflow-hidden">
            {/* Sidebar Title */}
            <div className="px-4 py-3 border-b border-[#e4e9f1] bg-[#fafbfc] flex items-center justify-between flex-shrink-0">
              <h3 className="text-[14px] font-bold text-[#0f2d59]">Tracking Number List</h3>
              <span className="text-[11.5px] font-bold text-[#5c6880] bg-[#f0f4f8] px-2 py-0.5 rounded-full">
                {trackings.length}
              </span>
            </div>

            {/* Search Bar with Search, Refresh and Filter */}
            <div className="p-3 border-b border-[#e4e9f1] bg-white flex-shrink-0">
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search"
                  className="w-full h-8 pl-3 pr-20 text-[13px] border border-[#d9d9d9] rounded focus:outline-none focus:border-[#0a6ed1]"
                />
                <div className="absolute right-2 flex items-center gap-2 text-[#6a6d70]">
                  <Search size={14} className="hover:text-[#0a6ed1]" />
                  <RefreshCw
                    size={13}
                    className="cursor-pointer hover:text-[#0a6ed1]"
                    onClick={() => {
                      goodsMovementApi.listTrackings({ search: searchQuery }).then(setTrackings)
                    }}
                    title="Refresh list"
                  />
                  {/* Filter / Sort Button */}
                  <div className="relative" ref={filterMenuRef}>
                    <button
                      type="button"
                      onClick={() => setFilterMenuOpen((prev) => !prev)}
                      className={`p-1 rounded hover:text-[#0a6ed1] transition-colors cursor-pointer flex items-center justify-center relative ${
                        filterMenuOpen || statusFilter !== 'all' || sortBy !== 'latest'
                          ? 'text-[#0a6ed1] bg-[#eff6ff]'
                          : 'text-[#6a6d70]'
                      }`}
                      title="Sort and filter"
                    >
                      <SlidersHorizontal size={13} />
                      {(statusFilter !== 'all' || sortBy !== 'latest') && (
                        <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-[#0a6ed1] rounded-full" />
                      )}
                    </button>

                    {/* Compact Popover Dropdown Box */}
                    {filterMenuOpen && (
                      <div className="absolute right-0 top-full mt-2 w-48 bg-white border border-[#e4e9f1] rounded-lg shadow-xl z-50 py-1.5 text-[12px] anim-fade">
                        <div className="px-3 py-1 font-bold text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                          Sort By
                        </div>
                        <button
                          type="button"
                          onClick={() => { setSortBy('latest'); setFilterMenuOpen(false) }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#f8fafc] text-left cursor-pointer ${
                            sortBy === 'latest' ? 'text-[#0a6ed1] font-semibold bg-[#eff6ff]/60' : 'text-[#334155]'
                          }`}
                        >
                          <span>Latest on Top</span>
                          {sortBy === 'latest' && <Check size={12} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setSortBy('oldest'); setFilterMenuOpen(false) }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#f8fafc] text-left cursor-pointer ${
                            sortBy === 'oldest' ? 'text-[#0a6ed1] font-semibold bg-[#eff6ff]/60' : 'text-[#334155]'
                          }`}
                        >
                          <span>Oldest on Top</span>
                          {sortBy === 'oldest' && <Check size={12} />}
                        </button>

                        <div className="my-1 border-t border-[#f1f5f9]" />

                        <div className="px-3 py-1 font-bold text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                          Filter Status
                        </div>
                        <button
                          type="button"
                          onClick={() => { setStatusFilter('all'); setFilterMenuOpen(false) }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#f8fafc] text-left cursor-pointer ${
                            statusFilter === 'all' ? 'text-[#0a6ed1] font-semibold bg-[#eff6ff]/60' : 'text-[#334155]'
                          }`}
                        >
                          <span>All Movements</span>
                          {statusFilter === 'all' && <Check size={12} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setStatusFilter('yet_to_ship'); setFilterMenuOpen(false) }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#f8fafc] text-left cursor-pointer ${
                            statusFilter === 'yet_to_ship' ? 'text-[#cc1c14] font-semibold bg-[#fef2f2]/60' : 'text-[#334155]'
                          }`}
                        >
                          <span>Yet to Ship</span>
                          {statusFilter === 'yet_to_ship' && <Check size={12} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setStatusFilter('in_transit'); setFilterMenuOpen(false) }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#f8fafc] text-left cursor-pointer ${
                            statusFilter === 'in_transit' ? 'text-[#0a6ed1] font-semibold bg-[#eff6ff]/60' : 'text-[#334155]'
                          }`}
                        >
                          <span>In Transit</span>
                          {statusFilter === 'in_transit' && <Check size={12} />}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* List of Trackings (Independent Scrollable Area) */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {processedTrackings.map((t) => {
                const isSelected = t.id === selectedId

                return (
                  <button
                    key={t.id}
                    data-track-id={t.id}
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left px-4 py-3 border-b border-[#e4e9f1] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#ebf5ff] border-l-4 border-l-[#0a6ed1]'
                        : 'hover:bg-[#f9fafb] border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="font-bold text-[14px] text-[#0f2d59] mb-1">{t.id}</div>
                    <div className="flex items-center justify-between text-[12px] text-[#6a6d70] mb-0.5">
                      <span>{t.transportMode || 'By Road'}</span>
                      <span>{t.date}</span>
                    </div>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#6a6d70]">Plant: {t.plant}</span>
                      {t.status && (
                      <span
                        className={`font-semibold px-2 py-0.5 rounded-full text-[11px] ${getStatusBadgeStyle(t.status).classes}`}
                      >
                        {t.status}
                      </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Bottom Action inside Sidebar (+ Create button) */}
            <div className="p-3 border-t border-[#e4e9f1] bg-white flex justify-end flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditTrackingData(null)
                  setShowCreateMovement(true)
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded transition-all shadow-sm cursor-pointer"
              >
                <span className="text-[16px] leading-none">+</span> Create
              </button>
            </div>
          </aside>

          {/* ═══════════════════════════════════════════════════════ */}
          {/* MAIN CONTENT: DETAILS PANEL */}
          {/* ═══════════════════════════════════════════════════════ */}
          <main className="flex-1 bg-[#f3f6fb] flex flex-col min-w-0 h-full overflow-hidden">
            {tracking ? (
              <div className="flex-1 flex flex-col min-h-0 h-full overflow-hidden">
                {/* Tracking ID Header & Status Banner (flex-shrink-0) */}
                <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-4 border-b border-[#e4e9f1] bg-white flex-shrink-0">
                  {/* Mobile Sidebar Toggle Button */}
                  <div className="flex items-center gap-3 mb-3 md:hidden">
                    <button
                      type="button"
                      onClick={() => setMobileSidebarOpen(true)}
                      className="w-9 h-9 flex items-center justify-center rounded-lg border border-[#d9d9d9] text-[#5c6880] hover:text-[#0a6ed1] hover:border-[#0a6ed1] hover:bg-[#f0f7ff] transition-all cursor-pointer shadow-xs"
                      title="Open Tracking List"
                    >
                      <Menu size={18} />
                    </button>
                    <span className="text-[13px] font-bold text-[#0f2d59]">Tracking List ({trackings.length})</span>
                  </div>

                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#5c6880]">Tracking Number</span>
                      <h1 className="text-[20px] sm:text-[24px] font-extrabold text-[#0f2d59] tracking-tight leading-tight">
                        {tracking.id}
                      </h1>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {tracking.status && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold ${getStatusBadgeStyle(tracking.status).classes}`}
                      >
                        {tracking.status}
                      </span>
                      )}
                      {/* Single Top-Right Icon-Only Collapse / Expand Toggle Button */}
                      <button
                        type="button"
                        onClick={() => setDetailsExpanded((prev) => !prev)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-[#0a6ed1] bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe]/60 transition-all cursor-pointer shadow-xs active:scale-95"
                        title={detailsExpanded ? 'Collapse details' : 'Expand details'}
                        aria-label={detailsExpanded ? 'Collapse details' : 'Expand details'}
                      >
                        {detailsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    </div>
                  </div>

                  {/* 2-Column Side-by-Side Metadata Grid with smooth collapsible animation */}
                  <div
                    className={`transition-all duration-300 ease-in-out overflow-hidden ${
                      detailsExpanded
                        ? 'max-h-[350px] opacity-100 pt-2 border-t border-[#f1f5f9]'
                        : 'max-h-0 opacity-0 pt-0 border-t-0'
                    }`}
                  >
                    <div className="grid grid-cols-2 gap-x-4 sm:gap-x-8 gap-y-1 text-[11.5px] sm:text-[12.5px] text-[#4b5563]">
                      {/* Left Column (6 items) */}
                      <div className="space-y-1">
                        <div className="truncate"><span className="text-[#6a6d70]">Transporter:</span> <span className="text-[#1f2937] font-medium">{tracking.transporter || '—'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Driver Name:</span> <span className="text-[#1f2937] font-medium">{tracking.driverName || '—'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Contact:</span> <span className="text-[#1f2937] font-medium">{tracking.contact || '—'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Mode:</span> <span className="text-[#1f2937] font-medium">{tracking.transportationMode || 'By Road'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Pollution Cert:</span> <span className="text-[#1f2937] font-medium">{tracking.pollutionCertificateApplicable || 'Yes'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Total Amount:</span> <span className="text-[#1f2937] font-medium">{Number(tracking.totalAsnAmount || 0).toFixed(2)}</span></div>
                      </div>

                      {/* Right Column (6 items) */}
                      <div className="space-y-1 sm:text-right">
                        <div className="truncate"><span className="text-[#6a6d70]">ETA Date:</span> <span className="text-[#1f2937] font-medium">{tracking.etaDate || '—'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Eway Bill No:</span> <span className="text-[#1f2937] font-medium">{tracking.ewayBillNo || '—'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Eway Date:</span> <span className="text-[#1f2937] font-medium">{tracking.ewayBillDate || '—'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Safety Equip:</span> <span className="text-[#1f2937] font-medium">{tracking.safetyEquipments || 'Yes'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Safety Guard:</span> <span className="text-[#1f2937] font-medium">{tracking.safetyGuardForMaterial || 'Yes'}</span></div>
                        <div className="truncate"><span className="text-[#6a6d70]">Vehicle / Docket:</span> <span className="text-[#1f2937] font-medium">{tracking.vehicleRegNo || '—'}</span></div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Small note when the shipment started but some details weren't saved */}
                {shipmentPending && shipmentPending.trackingId === tracking.id && (
                  <div className="px-4 sm:px-6 lg:px-8 py-1.5 bg-[#fffbeb] border-b border-[#fde68a] text-[12px] text-[#92400e] flex items-center gap-2 flex-shrink-0">
                    <span className="truncate" title={shipmentPending.error || ''}>Some shipment details weren&apos;t saved.</span>
                    <button
                      type="button"
                      onClick={handleRetryShipmentSave}
                      disabled={shipmentRetrying}
                      className="font-semibold underline underline-offset-2 hover:text-[#78350f] cursor-pointer disabled:opacity-60 flex-shrink-0"
                    >
                      {shipmentRetrying ? 'Saving…' : 'Retry'}
                    </button>
                  </div>
                )}

                {/* ═════════════════════════════════════════════════════ */}
                {/* 3 CIRCULAR TABS: Timeline | ASN | Edit Details (flex-shrink-0) */}
                {/* ═════════════════════════════════════════════════════ */}
                <div className="px-4 sm:px-6 lg:px-8 pt-4 pb-0 border-b border-[#e4e9f1] bg-white flex items-center gap-6 sm:gap-8 overflow-x-auto flex-shrink-0">
                  {/* Tab 1: Timeline */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('timeline')}
                    className={`flex flex-col items-center pb-2.5 border-b-2 transition-all cursor-pointer flex-shrink-0 ${
                      activeTab === 'timeline'
                        ? 'border-[#0a6ed1]'
                        : 'border-transparent hover:border-[#d9d9d9]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center mb-1.5 shadow-sm transition-transform ${
                        activeTab === 'timeline' ? 'bg-[#0a6ed1] text-white scale-105' : 'bg-[#e8f2fc] text-[#0a6ed1]'
                      }`}
                    >
                      <Clock size={19} strokeWidth={2.2} />
                    </div>
                    <span className={`text-[13px] font-semibold ${
                      activeTab === 'timeline' ? 'text-[#0a6ed1]' : 'text-[#6a6d70]'
                    }`}>
                      Timeline
                    </span>
                  </button>

                  {/* Tab 2: ASN */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('asn')}
                    className={`flex flex-col items-center pb-2.5 border-b-2 transition-all cursor-pointer flex-shrink-0 ${
                      activeTab === 'asn'
                        ? 'border-[#107e3e]'
                        : 'border-transparent hover:border-[#d9d9d9]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center mb-1.5 shadow-sm transition-transform ${
                        activeTab === 'asn' ? 'bg-[#107e3e] text-white scale-105' : 'bg-[#e7f6f0] text-[#107e3e]'
                      }`}
                    >
                      <Barcode size={19} strokeWidth={2.2} />
                    </div>
                    <span className={`text-[13px] font-semibold ${
                      activeTab === 'asn' ? 'text-[#107e3e]' : 'text-[#6a6d70]'
                    }`}>
                      ASN
                    </span>
                  </button>

                  {/* Tab 3: Edit Details (In Transit only) */}
                  {isInTransit && (
                  <button
                    type="button"
                    onClick={handleOpenEditDetails}
                    className="flex flex-col items-center pb-2.5 border-b-2 border-transparent hover:border-[#d9d9d9] transition-all cursor-pointer flex-shrink-0"
                  >
                    <div className="w-10 h-10 rounded-full flex items-center justify-center mb-1.5 bg-[#e7f6f0] text-[#107e3e] shadow-sm hover:scale-105 transition-transform">
                      <Edit3 size={18} strokeWidth={2.2} />
                    </div>
                    <span className="text-[13px] font-semibold text-[#6a6d70] hover:text-[#107e3e]">
                      Edit Details
                    </span>
                  </button>
                  )}
                </div>

                {/* ═════════════════════════════════════════════════════ */}
                {/* TAB CONTENT (Independent Scrollable Middle Area) */}
                {/* ═════════════════════════════════════════════════════ */}
                <div className="flex-1 overflow-y-auto min-h-0 p-4 sm:p-6 lg:p-8 bg-[#f8fafc]">
                  {/* TIMELINE VIEW */}
                  {activeTab === 'timeline' && (
                    <div className="py-4 sm:py-6">
                      <div className="relative flex items-center justify-between max-w-4xl mx-auto px-2 sm:px-4">
                        {/* Page 1 Left Terminator Bar */}
                        {timelinePage === 0 && (
                          <div className="w-1 h-5 bg-[#94a3b8] rounded mr-2" />
                        )}

                        {/* Page 2 Left Back Pagination (< 1) */}
                        {timelinePage === 1 && (
                          <button
                            type="button"
                            onClick={() => setTimelinePage(0)}
                            className="flex items-center text-[13px] font-semibold text-[#0a6ed1] hover:underline mr-4 cursor-pointer"
                          >
                            <ChevronLeft size={16} /> 1
                          </button>
                        )}

                        {/* Timeline Step Nodes & Connecting Chevrons */}
                        <div className="flex-1 flex items-center justify-between overflow-x-auto py-2">
                          {visibleSteps.map((step, idx) => {
                            const { Icon, key, label } = step
                            const timelineMatch = (tracking.timeline || []).find((t) => t.key === key)
                            const isCompleted = timelineMatch?.completed || false

                            return (
                              <div key={key} className="flex items-center flex-1 last:flex-none min-w-[65px]">
                                {/* Step Circle */}
                                <div className="flex flex-col items-center min-w-[65px]">
                                  <div
                                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border-2 transition-all ${
                                      isCompleted
                                        ? 'border-[#107e3e] bg-white text-[#107e3e]'
                                        : 'border-[#94a3b8] bg-white text-[#64748b]'
                                    }`}
                                  >
                                    <Icon size={19} strokeWidth={2} />
                                  </div>
                                  <div className="text-[11px] sm:text-[11.5px] font-semibold text-[#334155] mt-2 text-center whitespace-nowrap">
                                    {label}
                                  </div>
                                </div>

                                {/* Connecting Chevron Arrows (>>>) */}
                                {idx < visibleSteps.length - 1 && (
                                  <div className="flex-1 flex justify-center text-[#94a3b8] text-[12px] sm:text-[13px] tracking-widest font-bold select-none px-1">
                                    &gt;&gt;&gt;
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>

                        {/* Page 1 Right Next Pagination (1 >) */}
                        {timelinePage === 0 && (
                          <button
                            type="button"
                            onClick={() => setTimelinePage(1)}
                            className="flex items-center text-[13px] font-semibold text-[#0a6ed1] hover:underline ml-4 cursor-pointer"
                          >
                            1 <ChevronRight size={16} />
                          </button>
                        )}

                        {/* Page 2 Right Terminator Bar */}
                        {timelinePage === 1 && (
                          <div className="w-1 h-5 bg-[#94a3b8] rounded ml-2" />
                        )}
                      </div>
                    </div>
                  )}

                  {/* ASN TAB TABLE */}
                  {activeTab === 'asn' && (
                    <div className="overflow-x-auto rounded-lg border border-[#e4e9f1] bg-white shadow-xs">
                      <table className="w-full text-[13px] border-collapse whitespace-nowrap">
                        <thead>
                          <tr className="bg-[#f8fafc] border-b border-[#e4e9f1] text-[#475569] text-left">
                            <th className="py-3 px-4 font-semibold">ASN</th>
                            <th className="py-3 px-4 font-semibold">Total Line Items</th>
                            <th className="py-3 px-4 font-semibold">IBD Number</th>
                            <th className="py-3 px-4 font-semibold">Plant</th>
                            <th className="py-3 px-4 font-semibold">Storage Location</th>
                            <th className="py-3 px-4 font-semibold">Invoice Number</th>
                            <th className="py-3 px-4 font-semibold">Invoice Amount</th>
                            <th className="py-3 px-4 font-semibold">Invoice Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(tracking.asns || []).map((asn, idx) => (
                            <tr
                              key={idx}
                              className="border-b border-[#f1f5f9] last:border-b-0 hover:bg-[#f8fafc] transition-colors"
                            >
                              <td
                                onClick={() => handleNavigateToAsn(asn.asnId)}
                                className="py-3.5 px-4 font-semibold text-[#0a6ed1] cursor-pointer hover:underline hover:text-[#085caf] transition-colors"
                                title={`Open ${asn.asnYear ? `${asn.asnId}/${asn.asnYear}` : asn.asnId} in Advance Shipment Notes`}
                              >
                                {asn.asnYear ? `${asn.asnId}/${asn.asnYear}` : asn.asnId}
                              </td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.totalLineItems ? asn.totalLineItems : '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155] font-semibold text-[#0f2d59]">{asn.ibdNumber || '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.plant || '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.storageLocation || '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155] font-medium">{asn.invoiceNumber || '—'}</td>
                              <td className="py-3.5 px-4 text-[#334155]">
                                {asn.invoiceAmount !== undefined && asn.invoiceAmount !== null && String(asn.invoiceAmount).trim() !== ''
                                  ? (isNaN(Number(asn.invoiceAmount)) ? asn.invoiceAmount : Number(asn.invoiceAmount).toFixed(2))
                                  : '—'}
                              </td>
                              <td className="py-3.5 px-4 text-[#334155]">{asn.invoiceDate || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ═════════════════════════════════════════════════════ */}
                {/* FIXED / PINNED BOTTOM ACTION BAR (flex-shrink-0) */}
                {/* ═════════════════════════════════════════════════════ */}
                {!isCancelled && (
                <div className="flex-shrink-0 px-4 sm:px-6 lg:px-8 py-3.5 border-t border-[#e4e9f1] bg-white flex flex-wrap items-center justify-between gap-3 shadow-[0_-2px_10px_rgba(0,0,0,0.04)] z-20">
                  {/* Left Print Button (hidden when Yet to Ship or Cancelled) */}
                  {!isYetToShip && !isCancelled && (
                    <button
                      type="button"
                      onClick={handlePrint}
                      disabled={printLoading}
                      className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-60"
                    >
                      <Printer size={15} />
                      <span>Print</span>
                    </button>
                  )}

                  {/* Actions when Yet to Ship */}
                  {isYetToShip && (
                    <div className="flex items-center gap-2 sm:gap-3 flex-wrap ml-auto">
                      <button
                        type="button"
                        disabled={shipmentLoading}
                        onClick={openShipmentDetails}
                        className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-white bg-[#107e3e] hover:bg-[#0d6632] rounded-lg shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                      >
                        {shipmentLoading ? (
                          <>
                            <RefreshCw size={14} className="animate-spin" /> Starting...
                          </>
                        ) : (
                          <>
                            <PlayCircle size={15} /> Start Shipment
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditTrackingData(tracking)
                          setShowCreateMovement(true)
                        }}
                        className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-[#0a6ed1] bg-white border border-[#0a6ed1] hover:bg-[#eff6ff] rounded-lg transition-all cursor-pointer"
                      >
                        <Edit3 size={15} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCancelError(null)
                          setCancelSuccess(false)
                          setCancelModalOpen(true)
                        }}
                        className="flex items-center gap-2 px-4 h-9 text-[13px] font-semibold text-[#cc1c14] bg-white border border-[#cc1c14] hover:bg-[#fef2f2] rounded-lg transition-all cursor-pointer"
                      >
                        <X size={15} /> Cancel
                      </button>
                    </div>
                  )}
                </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-[#6a6d70]">
                {/* Mobile Open Sidebar Button when no tracking selected */}
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  className="mb-4 md:hidden flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0a6ed1] text-white font-semibold text-[13px] shadow-sm cursor-pointer"
                >
                  <Menu size={16} /> Open Tracking List
                </button>
                <Truck size={48} className="mb-3 opacity-30" strokeWidth={1.5} />
                <span className="text-[14px]">Select a tracking number from the list</span>
              </div>
            )}
          </main>
        </div>

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* EDIT DETAILS MODAL (Screenshot 4) */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {editModalOpen && tracking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-[480px] p-6 border border-[#e5e5e5] animate-scale">
              {/* Modal Header */}
              <h3 className="text-[16px] font-bold text-[#1f2937] mb-5">
                Tracking No: {tracking.id}
              </h3>

              {/* Form Fields */}
              <div className="space-y-4">
                {/* ASN Field with Value Help Button */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#475569] mb-1">
                    ASN
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      value={editForm.asn}
                      readOnly
                      onClick={handleOpenAsnHelp}
                      placeholder="Select ASN"
                      className="w-full h-9 px-3 pr-10 text-[13px] border border-[#d9d9d9] rounded bg-white cursor-pointer focus:outline-none focus:border-[#0a6ed1]"
                    />
                    <button
                      type="button"
                      onClick={handleOpenAsnHelp}
                      title="Select ASN"
                      className="absolute right-2 text-[#64748b] hover:text-[#0a6ed1] p-1 cursor-pointer"
                    >
                      <Files size={16} />
                    </button>
                  </div>
                </div>

                {/* Vehicle Number */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#475569] mb-1">
                    Vehicle Number
                  </label>
                  <input
                    type="text"
                    value={editForm.vehicleNumber}
                    disabled={!editForm.asn}
                    onChange={(e) => setEditForm({ ...editForm, vehicleNumber: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-[#d9d9d9] rounded focus:outline-none focus:border-[#0a6ed1] disabled:bg-[#f5f6f7]"
                  />
                </div>

                {/* Invoice Number: hidden for now (Nidhi, 8 Dec). Kept commented out, not removed.
                <div>
                  <label className="block text-[12px] font-semibold text-[#475569] mb-1">
                    Invoice Number
                  </label>
                  <input
                    type="text"
                    value={editForm.invoiceNumber}
                    disabled={!editForm.asn}
                    onChange={(e) => setEditForm({ ...editForm, invoiceNumber: e.target.value })}
                    className="w-full h-9 px-3 text-[13px] border border-[#d9d9d9] rounded focus:outline-none focus:border-[#0a6ed1] disabled:bg-[#f5f6f7]"
                  />
                </div>
                */}
              </div>

              {editError && (
                <div className="mt-4 text-[12px] text-[#cc1c14]">{editError}</div>
              )}

              {/* Modal Actions matching Screenshot 4 */}
              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleSaveEditDetails}
                  disabled={editSaving}
                  className="px-5 py-1.5 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded transition-all cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {editSaving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="text-[13px] font-semibold text-[#0a6ed1] hover:underline px-2 py-1.5 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* SELECT ASN VALUE HELP DIALOG (Screenshot 5) */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {asnHelpOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-[340px] p-5 border border-[#e5e5e5]">
              {/* Header */}
              <h4 className="text-[15px] font-bold text-[#1f2937] mb-3">
                Select ASN
              </h4>

              {/* Search Bar */}
              <div className="relative flex items-center mb-3">
                <input
                  type="text"
                  placeholder="Search"
                  value={asnHelpSearch}
                  onChange={(e) => setAsnHelpSearch(e.target.value)}
                  className="w-full h-8 pl-3 pr-8 text-[13px] border border-[#d9d9d9] rounded focus:outline-none focus:border-[#0a6ed1]"
                />
                <Search size={14} className="absolute right-2 text-[#64748b]" />
              </div>

              {/* ASN List */}
              <div className="max-h-[220px] overflow-y-auto border border-[#e5e5e5] rounded divide-y divide-[#f1f5f9]">
                {filteredAsnHelpList.map((item) => (
                  <button
                    key={item.asnId}
                    type="button"
                    onClick={() => handleSelectAsn(item)}
                    className="w-full text-left px-3 py-2 text-[13px] font-medium text-[#1f2937] hover:bg-[#ebf5ff] hover:text-[#0a6ed1] transition-colors cursor-pointer"
                  >
                    {item.asnId}
                  </button>
                ))}
                {filteredAsnHelpList.length === 0 && (
                  <div className="px-3 py-6 text-center text-[12px] text-[#64748b]">
                    No ASNs found
                  </div>
                )}
              </div>

              {/* Cancel Button */}
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAsnHelpOpen(false)}
                  className="text-[13px] font-semibold text-[#0a6ed1] hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* CANCEL MOVEMENT CONFIRMATION MODAL */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {cancelModalOpen && tracking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-[#e5e5e5] overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#e5e5e5] bg-[#fafafa]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#fce8e6] flex items-center justify-center text-[#cc1c14]">
                    <AlertTriangle size={18} />
                  </div>
                  <h3 className="text-[16px] font-bold text-[#1f2937]">
                    Cancel Movement
                  </h3>
                </div>
                {!cancelLoading && (
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(false)}
                    className="text-[#64748b] hover:text-[#1f2937] p-1 rounded-lg transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              {/* Body */}
              <div className="p-6">
                {cancelSuccess ? (
                  <div className="flex flex-col items-center text-center py-2">
                    <div className="w-12 h-12 rounded-full bg-[#ecfdf5] flex items-center justify-center text-[#107e3e] mb-3">
                      <CheckCircle2 size={28} />
                    </div>
                    <h4 className="text-[16px] font-bold text-[#1f2937] mb-1">
                      Movement Cancelled Successfully
                    </h4>
                    <p className="text-[13px] text-[#64748b]">
                      Tracking ID <span className="font-semibold text-[#1f2937]">{tracking.id}</span> has been marked as cancelled.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="text-[14px] text-[#334155] leading-relaxed mb-3">
                      Are you sure you want to cancel Tracking ID <span className="font-bold text-[#1f2937]">{tracking.id}</span>?
                    </p>
                    <p className="text-[13px] text-[#64748b] leading-relaxed mb-4">
                      All associated ASNs will be marked as cancelled in the tracking register and released. This action cannot be undone.
                    </p>

                    {cancelError && (
                      <div className="p-3 bg-[#fce8e6] border border-[#fecaca] rounded-lg text-[#cc1c14] text-[13px] font-medium flex items-start gap-2 mb-2">
                        <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
                        <span>{cancelError}</span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 px-6 py-4 bg-[#fafafa] border-t border-[#e5e5e5]">
                {cancelSuccess ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelModalOpen(false)
                      setCancelSuccess(false)
                    }}
                    className="px-5 py-2 text-[13px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all cursor-pointer"
                  >
                    OK
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={cancelLoading}
                      onClick={() => setCancelModalOpen(false)}
                      className="px-4 py-2 text-[13px] font-semibold text-[#475569] hover:bg-[#f1f5f9] rounded-lg transition-all disabled:opacity-50 cursor-pointer"
                    >
                      Keep Movement
                    </button>
                    <button
                      type="button"
                      disabled={cancelLoading}
                      onClick={handleConfirmCancelMovement}
                      className="flex items-center gap-2 px-4 py-2 text-[13px] font-semibold text-white bg-[#cc1c14] hover:bg-[#b01710] rounded-lg shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {cancelLoading ? (
                        <>
                          <RefreshCw size={14} className="animate-spin" />
                          <span>Cancelling...</span>
                        </>
                      ) : (
                        <span>Yes, Cancel Movement</span>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* START SHIPMENT: SHIPMENT DETAILS POPUP (Date, Time, ETA) */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {confirmShipmentOpen && tracking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-[420px] border border-[#e5e5e5] overflow-hidden animate-scale">
              {/* Header */}
              <div className="px-5 py-3.5 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#eff6ff] text-[#0a6ed1] flex items-center justify-center border border-[#bfdbfe]">
                    <Truck size={17} />
                  </div>
                  <h3 className="text-[14px] font-bold text-[#0f2d59] leading-tight">Shipment Details</h3>
                </div>
                {!shipmentLoading && (
                  <button
                    type="button"
                    onClick={() => setConfirmShipmentOpen(false)}
                    className="p-1 rounded-md text-[#64748b] hover:bg-[#f1f5f9] transition-all cursor-pointer"
                    aria-label="Close"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              {/* Fields */}
              <div className="px-5 py-4 space-y-3.5">
                <div>
                  <label className="block text-[12px] font-semibold text-[#475569] mb-1">
                    Date:<span className="text-[#cc1c14]">*</span>
                  </label>
                  <input
                    type="date"
                    value={shipForm.date}
                    readOnly
                    disabled
                    className="w-full h-9 px-3 text-[13px] border border-[#e2e8f0] rounded-lg bg-[#f1f5f9] text-[#475569] cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#475569] mb-1">
                    Time:<span className="text-[#cc1c14]">*</span>
                  </label>
                  <input
                    type="time"
                    step="1"
                    value={shipForm.time}
                    disabled={shipmentLoading}
                    onChange={(e) => { setShipForm((f) => ({ ...f, time: e.target.value })); setShipFormError('') }}
                    className="w-full h-9 px-3 text-[13px] border border-[#d9d9d9] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6ed1]/30 focus:border-[#0a6ed1]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#475569] mb-1">
                    ETA (Delivery Date):<span className="text-[#cc1c14]">*</span>
                  </label>
                  <input
                    type="date"
                    value={shipForm.eta}
                    min={shipForm.date}
                    disabled={shipmentLoading}
                    onChange={(e) => { setShipForm((f) => ({ ...f, eta: e.target.value })); setShipFormError('') }}
                    className="w-full h-9 px-3 text-[13px] border border-[#d9d9d9] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6ed1]/30 focus:border-[#0a6ed1]"
                  />
                </div>

                {shipFormError && (
                  <div className="p-2.5 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-[11.5px] text-[#cc1c14] flex items-start gap-1.5">
                    <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
                    <span>{shipFormError}</span>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="px-5 py-3 bg-[#f8fafc] border-t border-[#e2e8f0] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={shipmentLoading}
                  onClick={handleStartShipment}
                  className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                >
                  {shipmentLoading ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" /> Submitting...
                    </>
                  ) : (
                    'Submit'
                  )}
                </button>
                {!shipmentLoading && (
                  <button
                    type="button"
                    onClick={() => setConfirmShipmentOpen(false)}
                    className="px-3.5 py-1.5 text-[12px] font-semibold text-[#cc1c14] bg-[#fef2f2] border border-[#fecaca] hover:bg-[#fee2e2] rounded-lg transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* START SHIPMENT SUCCESS MODAL */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {shipmentModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 border border-[#e5e5e5] text-center">
              <div className="w-14 h-14 rounded-full bg-[#ecfdf5] text-[#107e3e] flex items-center justify-center mx-auto mb-4 shadow-sm">
                <CheckCircle2 size={32} />
              </div>
              <h3 className="text-[17px] font-bold text-[#1f2937] mb-2">
                Shipment Started!
              </h3>
              <p className="text-[13.5px] text-[#475569] leading-relaxed mb-6">
                {shipmentModalMsg}
              </p>
              <button
                type="button"
                onClick={handleShipmentModalConfirm}
                className="w-full h-10 text-[13.5px] font-semibold text-white bg-[#107e3e] hover:bg-[#0d6632] rounded-lg shadow-sm transition-all cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* START SHIPMENT ERROR MODAL */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {shipmentError && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 border border-[#e5e5e5] text-center">
              <div className="w-14 h-14 rounded-full bg-[#fce8e6] text-[#cc1c14] flex items-center justify-center mx-auto mb-4 shadow-sm">
                <AlertTriangle size={32} />
              </div>
              <h3 className="text-[17px] font-bold text-[#1f2937] mb-2">
                Could Not Start Shipment
              </h3>
              <p className="text-[13.5px] text-[#475569] leading-relaxed mb-6">
                {shipmentError}
              </p>
              <button
                type="button"
                onClick={() => setShipmentError(null)}
                className="w-full h-10 text-[13.5px] font-semibold text-white bg-[#0a6ed1] hover:bg-[#085caf] rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-60"
              >
                OK
              </button>
            </div>
          </div>
        )}

        {/* Success Toast */}
        {editSuccessMsg && (
          <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-[#107e3e] text-white px-4 py-2.5 rounded-lg shadow-xl text-[13px] font-medium animate-slide-up">
            <CheckCircle2 size={16} />
            <span>{editSuccessMsg}</span>
          </div>
        )}

      </div>
    </PageLayout>
  )
}
