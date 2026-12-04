/**
 * Mock Data for Goods Receipt
 * Used while the Goods Receipt OData / HTTP services are not available yet
 * (USE_MOCK in src/config/app.js).
 *
 * The records are kept in the SAME raw shape the backend is expected to return,
 * so src/services/GoodsReceipt.js maps mock and live data with the same mappers:
 *   ASN_HEAD       → ZSB_PURCAHSE  / ZP_PUR_ASN_HEAD   (+ gate fields + Grflag, Matdoc105, Grstatus)
 *   ASN_ITEM       → ZSB_PURCAHSE  / ZP_PUR_ASN_ITEM   (+ Storagebin, Storageloc, Grqty, Shortqty)
 *   TRACKING_HEAD  → ZSB_TRACKING  / ZP_TRACKING_HEAD  (shipment + gate entry dates, status)
 *   TRACKING_ASN   → ZSB_TRACKING  / ZP_TRACKING_ASN
 *   STORAGE_LOC    → storage locations per plant (value help for S.Loc.)
 *
 * The ASN / tracking numbers are the same ones used by the Gate In / Gate Out mock data.
 * Dates are SAP style YYYYMMDD and times HHMMSS, relative to today so the demo
 * always looks current.
 */

const pad = (n, l = 2) => String(n).padStart(l, '0')

// SAP date (YYYYMMDD) for "today + offset days"
export const sapDay = (offsetDays = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

const YEAR = String(new Date().getFullYear())

const COMPANY = 'DSAL (Daikin Airconditioning India Private Limited)'
const VENDOR = '0000401122'
const VENDOR_NAME = 'Kunstocom(India) Ltd'
const VENDOR_LOC = 'Sri City, Andhra Pradesh'

// ─────────────────────────────────────────────────────────────
// ZP_TRACKING_HEAD (only the fields Goods Receipt reads / writes)
// ─────────────────────────────────────────────────────────────
const head = (over) => ({
  CompanyCode: COMPANY,
  Supplier: VENDOR,
  SupplierName: VENDOR_NAME,
  SupplierLocation: VENDOR_LOC,
  Year: YEAR,
  Plant: 'SR01',
  ShippedOn: '',
  ShippedAt: '',
  GateInOn: '',
  GateInAt: '',
  GateEntryNo: '',
  GrOn: '',
  GrAt: '',
  EwayBillNo: '',
  ...over,
})

export const TRACKING_HEAD = [
  head({ TrackingId: '1000001293', Status: 'In Transit', ShippedOn: sapDay(-1), ShippedAt: '113005', IBDnumber: '0085015950', EwayBillNo: '123456789009' }),
  head({ TrackingId: '1000001295', Status: 'Gate Reported', ShippedOn: sapDay(-2), ShippedAt: '100020', IBDnumber: '0085015971', EwayBillNo: '561234890112' }),
  head({
    TrackingId: '1000001296',
    Status: 'Gate Entry',
    ShippedOn: sapDay(-1),
    ShippedAt: '140032',
    GateInOn: sapDay(-1),
    GateInAt: '141639',
    GateEntryNo: '1500000859',
    IBDnumber: '0085015985',
    EwayBillNo: '',
  }),
  head({
    TrackingId: '1000001297',
    Status: 'Partially Received',
    ShippedOn: sapDay(-4),
    ShippedAt: '123000',
    GateInOn: sapDay(-1),
    GateInAt: '093045',
    GrOn: sapDay(0),
    GrAt: '102210',
    GateEntryNo: '1500000861',
    IBDnumber: '0085015990',
    EwayBillNo: '991122334455',
  }),
  head({
    TrackingId: '1000001298',
    Status: 'Goods Received',
    ShippedOn: sapDay(-5),
    ShippedAt: '093000',
    GateInOn: sapDay(-2),
    GateInAt: '102540',
    GrOn: sapDay(-1),
    GrAt: '113315',
    GateEntryNo: '1500000863',
    IBDnumber: '0085016001',
    EwayBillNo: '445566778899',
  }),
  head({
    TrackingId: '1000001302',
    Status: 'Gate Entry',
    ShippedOn: sapDay(-2),
    ShippedAt: '081510',
    GateInOn: sapDay(0),
    GateInAt: '091220',
    GateEntryNo: '1500000866',
    IBDnumber: '0085016010',
    EwayBillNo: '771234509876',
  }),
  head({
    TrackingId: '1000001303',
    Status: 'Gate Entry',
    ShippedOn: sapDay(-2),
    ShippedAt: '160045',
    GateInOn: sapDay(0),
    GateInAt: '101005',
    GateEntryNo: '1500000867',
    IBDnumber: '0085016015',
    EwayBillNo: '661234598765',
  }),
]

export const TRACKING_ASN = [
  { TrackingId: '1000001293', AsnNo: '2600000258', Iscancelled: '' },
  { TrackingId: '1000001295', AsnNo: '2600000262', Iscancelled: '' },
  { TrackingId: '1000001296', AsnNo: '2600000265', Iscancelled: '' },
  { TrackingId: '1000001297', AsnNo: '2600000268', Iscancelled: '' },
  { TrackingId: '1000001298', AsnNo: '2600000270', Iscancelled: '' },
  { TrackingId: '1000001302', AsnNo: '2600000275', Iscancelled: '' },
  { TrackingId: '1000001303', AsnNo: '2600000276', Iscancelled: '' },
  { TrackingId: '1000001303', AsnNo: '2600000277', Iscancelled: '' },
]

// ─────────────────────────────────────────────────────────────
// ZP_PUR_ASN_HEAD
// ─────────────────────────────────────────────────────────────
const asnHead = (over) => ({
  Companycode: 'DSAL',
  Suppliercode: VENDOR,
  Suppliername: VENDOR_NAME,
  Asnyear: YEAR,
  Plant: 'SR01',
  Plantname: 'Sri City FG',
  Currency: 'INR',
  Taxmismatch: '',
  Isdraft: '',
  Issaved: 'X',
  Iscancel: '',
  Trackingflag: 'X',
  Trackingid: '',
  Ibdnumber: '',
  Gateentryno: '',
  Matdoc103: '',
  Matdocyear: '',
  Grflag: '',
  Grstatus: '',
  Matdoc105: '',
  Matdoc105year: '',
  Grdate: '',
  Ewaybillno: '',
  Personresp: 'Prashant Jain',
  Recipient: '',
  ...over,
})

export const ASN_HEAD = [
  // In transit: gate entry not done yet
  asnHead({ Asnnumber: '2600000258', Invoice: 'INV1030394', Invoicedate: sapDay(-1), Invoiceamount: '283.20', Invoicevalue: '240.00', Purchaseorder: '8501000158', Trackingid: '1000001293', Ibdnumber: '0085015950' }),
  // Gate reported: gate entry not done yet
  asnHead({ Asnnumber: '2600000262', Invoice: 'INV1030410', Invoicedate: sapDay(-2), Invoiceamount: '637.20', Invoicevalue: '540.00', Purchaseorder: '8501000161', Trackingid: '1000001295', Ibdnumber: '0085015971' }),
  // Gate entry done: ready for goods receipt (reference screenshot)
  asnHead({ Asnnumber: '2600000265', Invoice: 'DSRTGBHDS', Invoicedate: sapDay(-1), Invoiceamount: '42.48', Invoicevalue: '36.00', Purchaseorder: '8501000162', Trackingid: '1000001296', Ibdnumber: '0085015985', Gateentryno: '1500000859', Matdoc103: '5001086271', Matdocyear: YEAR }),
  // Goods receipt already posted (partial)
  asnHead({ Asnnumber: '2600000268', Invoice: 'INV1030422', Invoicedate: sapDay(-4), Invoiceamount: '1392.40', Invoicevalue: '1180.00', Purchaseorder: '8501000163', Trackingid: '1000001297', Ibdnumber: '0085015990', Gateentryno: '1500000861', Matdoc103: '5001086280', Matdocyear: YEAR, Grflag: 'X', Grstatus: 'Partially Received', Matdoc105: '5001086284', Matdoc105year: YEAR, Grdate: sapDay(0) }),
  // Goods receipt already posted (full)
  asnHead({ Asnnumber: '2600000270', Invoice: 'INV1030430', Invoicedate: sapDay(-5), Invoiceamount: '849.60', Invoicevalue: '720.00', Purchaseorder: '8501000164', Trackingid: '1000001298', Ibdnumber: '0085016001', Gateentryno: '1500000863', Matdoc103: '5001086288', Matdocyear: YEAR, Grflag: 'X', Grstatus: 'Goods Received', Matdoc105: '5001086290', Matdoc105year: YEAR, Grdate: sapDay(-1) }),
  // Cancelled ASN
  asnHead({ Asnnumber: '2600000273', Invoice: 'INV1030441', Invoicedate: sapDay(-2), Invoiceamount: '70.80', Invoicevalue: '60.00', Purchaseorder: '8501000166', Iscancel: 'X', Trackingflag: '' }),
  // Gate entry done, several lines
  asnHead({ Asnnumber: '2600000275', Invoice: 'INV1030452', Invoicedate: sapDay(-2), Invoiceamount: '2142.88', Invoicevalue: '1816.00', Taxmismatch: 'X', Purchaseorder: '8501000168', Trackingid: '1000001302', Ibdnumber: '0085016010', Gateentryno: '1500000866', Matdoc103: '5001086297', Matdocyear: YEAR, Ewaybillno: '771234509876' }),
  // Gate entry done, two ASNs on one truck
  asnHead({ Asnnumber: '2600000276', Invoice: 'INV1030460', Invoicedate: sapDay(-2), Invoiceamount: '566.40', Invoicevalue: '480.00', Purchaseorder: '8501000169', Trackingid: '1000001303', Ibdnumber: '0085016015', Gateentryno: '1500000867', Matdoc103: '5001086298', Matdocyear: YEAR, Ewaybillno: '661234598765' }),
  asnHead({ Asnnumber: '2600000277', Invoice: 'INV1030461', Invoicedate: sapDay(-2), Invoiceamount: '424.80', Invoicevalue: '360.00', Purchaseorder: '8501000170', Trackingid: '1000001303', Ibdnumber: '0085016015', Gateentryno: '1500000867', Matdoc103: '5001086298', Matdocyear: YEAR, Ewaybillno: '661234598765' }),
]

// ─────────────────────────────────────────────────────────────
// ZP_PUR_ASN_ITEM
// ─────────────────────────────────────────────────────────────
const item = (Asnnumber, Asnitem, Poitem, Material, Materialname, Asnavlqty, Netprice, Hsncode, Storagebin, Storageloc, Unit = 'NOS') => ({
  Asnnumber,
  Asnitem,
  Poitem,
  Material,
  Materialname,
  Asnavlqty,
  Unit,
  Netprice,
  Currency: 'INR',
  Hsncode,
  Storagebin,
  Storageloc,
  Grqty: '0.000',
  Shortqty: '0.000',
  Physicalqty: '0.000',
  Packagingqty: '0.000',
})

export const ASN_ITEM = [
  item('2600000258', '00010', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '12.000', '12.00', '38247800', 'D-IDU-11', 'RM02'),
  item('2600000258', '00020', '00020', '2P709876-1', 'PCB ASSY (EX22041)', '8.000', '12.00', '38247800', 'D-IDU-11', 'RM02'),

  item('2600000262', '00010', '00010', '1P220981-3', 'FRONT GRILLE PANEL', '18.000', '30.00', '39269099', 'D-IDU-04', 'RM01'),

  item('2600000265', '00010', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '1.000', '12.00', '38247800', 'D-IDU-11', 'RM02'),
  item('2600000265', '00020', '00020', '2P709876-1', 'PCB ASSY (EX22041)', '2.000', '12.00', '38247800', 'D-IDU-11', 'RM02'),

  { ...item('2600000268', '00010', '00010', '6P331120-2', 'COMPRESSOR MOUNT KIT', '20.000', '35.00', '84149090', 'D-ODU-02', 'RM01'), Grqty: '16.000', Shortqty: '4.000' },
  { ...item('2600000268', '00020', '00020', '4D998870-1', 'REMOTE CONTROLLER', '16.000', '30.00', '85437099', 'D-ACC-07', 'RM03'), Grqty: '16.000' },

  { ...item('2600000270', '00010', '00010', '3P770012-1', 'SWING MOTOR', '30.000', '24.00', '85015190', 'D-IDU-09', 'RM02'), Grqty: '30.000' },

  item('2600000273', '00010', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '5.000', '12.00', '38247800', 'D-IDU-11', 'RM02'),

  item('2600000275', '00010', '00010', '4D132555-2', 'FAN MOTOR BRACKET', '24.000', '18.50', '84149090', 'D-IDU-03', 'RM01'),
  item('2600000275', '00020', '00020', '5P441209-1', 'DRAIN PAN ASSY', '20.000', '30.00', '84159000', 'D-IDU-05', 'RM01'),
  item('2600000275', '00030', '00030', '3P118870-4', 'CAPACITOR 35MFD', '10.000', '15.00', '85322400', 'D-ELC-01', 'RM03'),
  item('2600000275', '00040', '00040', '2P554310-1', 'COPPER TUBE 9.52MM', '40.000', '18.00', '74111000', 'D-CU-02', 'RM04', 'M'),
  item('2600000275', '00050', '00050', '2P709876-1', 'PCB ASSY (EX22041)', '8.000', '12.00', '38247800', 'D-IDU-11', 'RM02'),

  item('2600000276', '00010', '00010', '3P770012-1', 'SWING MOTOR', '20.000', '24.00', '85015190', 'D-IDU-09', 'RM02'),
  item('2600000277', '00010', '00010', '4D998870-1', 'REMOTE CONTROLLER', '12.000', '30.00', '85437099', 'D-ACC-07', 'RM03'),
]

// Storage locations per plant (value help for S.Loc.)
export const STORAGE_LOC = [
  { Plant: 'SR01', Storageloc: 'RM01', Description: 'Raw Material Store 1' },
  { Plant: 'SR01', Storageloc: 'RM02', Description: 'Raw Material Store 2' },
  { Plant: 'SR01', Storageloc: 'RM03', Description: 'Electrical Store' },
  { Plant: 'SR01', Storageloc: 'RM04', Description: 'Copper Store' },
  { Plant: 'SR01', Storageloc: 'QC01', Description: 'Quality Hold' },
]

// Next numbers handed out by the mock "SAP" when Goods Receipt is posted
export const NUMBER_RANGES = {
  matDoc105: 5001086272,
}
