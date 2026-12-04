/**
 * Mock Data for Gate In / Gate Out
 * Used while the Gate Entry OData / HTTP services are not available yet
 * (USE_MOCK in src/config/app.js).
 *
 * The records are kept in the SAME raw shape the backend is expected to return,
 * so src/services/GateInGateOut.js maps mock and live data with the same mappers:
 *   TRACKING_HEAD  → ZSB_TRACKING  / ZP_TRACKING_HEAD  (+ gate fields)
 *   TRACKING_ASN   → ZSB_TRACKING  / ZP_TRACKING_ASN
 *   ASN_HEAD       → ZSB_PURCAHSE  / ZP_PUR_ASN_HEAD   (+ Trackingflag, Ibdnumber, Gateentryno, Matdoc103)
 *   ASN_ITEM       → ZSB_PURCAHSE  / ZP_PUR_ASN_ITEM
 *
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
const VENDOR_NAME = 'Kunstocom (India) Ltd'
const VENDOR_LOC = 'Sri City, Andhra Pradesh'

// Common transport fields so each tracking only lists what differs
const head = (over) => ({
  CompanyCode: COMPANY,
  Supplier: VENDOR,
  SupplierName: VENDOR_NAME,
  SupplierLocation: VENDOR_LOC,
  Year: YEAR,
  TransportMode: 'By Road',
  PollutionCertFlag: 'X',
  SafetyEquipmentFlag: 'X',
  SafetyGuardFlag: 'X',
  ConsignmentWarehouse: 'W1 & W2',
  ShippedOn: '',
  ShippedAt: '',
  GateReportedOn: '',
  GateReportedAt: '',
  GateInOn: '',
  GateInAt: '',
  GrOn: '',
  GrAt: '',
  GateOutOn: '',
  GateOutAt: '',
  GateEntryNo: '',
  MatDoc103: '',
  MatDocYear: '',
  GateOutFlag: '',
  ...over,
})

export const TRACKING_HEAD = [
  head({
    TrackingId: '1000001293',
    Status: 'In Transit',
    TransporterName: 'VRL Transports',
    DriverName: 'Vishwa',
    ContactNumber: '9988776655',
    VehicleRegNo: 'HR09AA5555',
    EwayBillNo: '123456789009',
    EwayBillDate: sapDay(-1),
    CreatedAt: sapDay(-1),
    CreatedTime: '101522',
    ShippedOn: sapDay(-1),
    ShippedAt: '113005',
    TotalAsnAmount: '240.00',
    IBDnumber: '0085015950',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001294',
    Status: 'In Transit',
    TransporterName: 'SafeXpress Logistics Pvt Ltd',
    DriverName: 'Mahesh Singh',
    ContactNumber: '9876543210',
    VehicleRegNo: 'AP39TB4589',
    EwayBillNo: '781200456321',
    EwayBillDate: sapDay(-2),
    CreatedAt: sapDay(-2),
    CreatedTime: '091040',
    ShippedOn: sapDay(-2),
    ShippedAt: '154512',
    TotalAsnAmount: '1914.00',
    IBDnumber: '0085015962',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001295',
    Status: 'Gate Reported',
    TransporterName: 'Gati Ltd',
    DriverName: 'Ramesh Kumar',
    ContactNumber: '9123456780',
    VehicleRegNo: 'TN22CK7710',
    EwayBillNo: '561234890112',
    EwayBillDate: sapDay(-2),
    CreatedAt: sapDay(-2),
    CreatedTime: '083015',
    ShippedOn: sapDay(-2),
    ShippedAt: '100020',
    GateReportedOn: sapDay(0),
    GateReportedAt: '084510',
    TotalAsnAmount: '540.00',
    IBDnumber: '0085015971',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001296',
    Status: 'Gate Entry',
    TransporterName: 'Blue Dart Express',
    DriverName: 'Prakash Rao',
    ContactNumber: '9988012345',
    VehicleRegNo: 'KA01MK2290',
    EwayBillNo: '341209876554',
    EwayBillDate: sapDay(-3),
    CreatedAt: sapDay(-3),
    CreatedTime: '140032',
    ShippedOn: sapDay(-3),
    ShippedAt: '160010',
    GateReportedOn: sapDay(-1),
    GateReportedAt: '140512',
    GateInOn: sapDay(-1),
    GateInAt: '141639',
    GateEntryNo: '1500000859',
    MatDoc103: '5001086271',
    MatDocYear: YEAR,
    TotalAsnAmount: '36.00',
    IBDnumber: '0085015985',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001297',
    Status: 'Partially Received',
    TransporterName: 'TCI Freight',
    DriverName: 'Suresh Yadav',
    ContactNumber: '9090909090',
    VehicleRegNo: 'MH12QW8899',
    EwayBillNo: '991122334455',
    EwayBillDate: sapDay(-4),
    CreatedAt: sapDay(-4),
    CreatedTime: '110000',
    ShippedOn: sapDay(-4),
    ShippedAt: '123000',
    GateReportedOn: sapDay(-1),
    GateReportedAt: '091500',
    GateInOn: sapDay(-1),
    GateInAt: '093045',
    GrOn: sapDay(0),
    GrAt: '102210',
    GateEntryNo: '1500000861',
    MatDoc103: '5001086280',
    MatDocYear: YEAR,
    TotalAsnAmount: '1180.00',
    IBDnumber: '0085015990',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001298',
    Status: 'Goods Received',
    TransporterName: 'VRL Transports',
    DriverName: 'Anil Sharma',
    ContactNumber: '9811122233',
    VehicleRegNo: 'HR55AB1234',
    EwayBillNo: '445566778899',
    EwayBillDate: sapDay(-5),
    CreatedAt: sapDay(-5),
    CreatedTime: '080500',
    ShippedOn: sapDay(-5),
    ShippedAt: '093000',
    GateReportedOn: sapDay(-2),
    GateReportedAt: '101010',
    GateInOn: sapDay(-2),
    GateInAt: '102540',
    GrOn: sapDay(-1),
    GrAt: '113315',
    GateEntryNo: '1500000863',
    MatDoc103: '5001086288',
    MatDocYear: YEAR,
    TotalAsnAmount: '720.00',
    IBDnumber: '0085016001',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001299',
    Status: 'Completed',
    TransporterName: 'Safe Cargo Movers',
    DriverName: 'Imran Khan',
    ContactNumber: '9700011122',
    VehicleRegNo: 'DL01CD6789',
    EwayBillNo: '220033445566',
    EwayBillDate: sapDay(-7),
    CreatedAt: sapDay(-7),
    CreatedTime: '120000',
    ShippedOn: sapDay(-7),
    ShippedAt: '133000',
    GateReportedOn: sapDay(-5),
    GateReportedAt: '090000',
    GateInOn: sapDay(-5),
    GateInAt: '091500',
    GrOn: sapDay(-4),
    GrAt: '110000',
    GateOutOn: sapDay(-4),
    GateOutAt: '153000',
    GateOutFlag: 'X',
    GateEntryNo: '1500000855',
    MatDoc103: '5001086260',
    MatDocYear: YEAR,
    TotalAsnAmount: '96.00',
    IBDnumber: '0085015940',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001300',
    Status: 'Yet to Ship',
    TransporterName: 'VRL Transports',
    DriverName: 'Kiran',
    ContactNumber: '9888877777',
    VehicleRegNo: 'HR26ZZ1111',
    EwayBillNo: '',
    EwayBillDate: '',
    CreatedAt: sapDay(0),
    CreatedTime: '080000',
    TotalAsnAmount: '120.00',
    IBDnumber: '',
    Plant: 'SR01',
  }),
  head({
    TrackingId: '1000001301',
    Status: 'Cancelled',
    TransporterName: 'VRL Transports',
    DriverName: 'Deepak',
    ContactNumber: '9888866666',
    VehicleRegNo: 'HR26YY2222',
    EwayBillNo: '',
    EwayBillDate: '',
    CreatedAt: sapDay(-2),
    CreatedTime: '080000',
    TotalAsnAmount: '60.00',
    IBDnumber: '',
    Plant: 'SR01',
  }),
]

export const TRACKING_ASN = [
  { TrackingId: '1000001293', AsnNo: '2600000258', Iscancelled: '' },
  { TrackingId: '1000001294', AsnNo: '2600000259', Iscancelled: '' },
  { TrackingId: '1000001294', AsnNo: '2600000260', Iscancelled: '' },
  { TrackingId: '1000001295', AsnNo: '2600000262', Iscancelled: '' },
  { TrackingId: '1000001296', AsnNo: '2600000265', Iscancelled: '' },
  { TrackingId: '1000001297', AsnNo: '2600000268', Iscancelled: '' },
  { TrackingId: '1000001298', AsnNo: '2600000270', Iscancelled: '' },
  { TrackingId: '1000001299', AsnNo: '2600000250', Iscancelled: '' },
  { TrackingId: '1000001300', AsnNo: '2600000272', Iscancelled: '' },
  { TrackingId: '1000001301', AsnNo: '2600000273', Iscancelled: 'X' },
]

const asnHead = (over) => ({
  Companycode: 'DSAL',
  Suppliercode: VENDOR,
  Asnyear: YEAR,
  Plant: 'SR01',
  Isdraft: '',
  Issaved: 'X',
  Iscancel: '',
  Trackingflag: '',
  Trackingid: '',
  Ibdnumber: '',
  Gateentryno: '',
  Matdoc103: '',
  Matdocyear: '',
  Shift: '',
  ...over,
})

export const ASN_HEAD = [
  asnHead({ Asnnumber: '2600000258', Invoice: 'INV1030394', Invoicedate: sapDay(-1), Invoiceamount: '240.00', Purchaseorder: '8501000158', Trackingflag: 'X', Trackingid: '1000001293', Ibdnumber: '0085015950' }),
  asnHead({ Asnnumber: '2600000259', Invoice: 'INV1030401', Invoicedate: sapDay(-2), Invoiceamount: '1194.00', Purchaseorder: '8501000159', Trackingflag: 'X', Trackingid: '1000001294', Ibdnumber: '0085015962' }),
  asnHead({ Asnnumber: '2600000260', Invoice: 'INV1030402', Invoicedate: sapDay(-2), Invoiceamount: '720.00', Purchaseorder: '8501000160', Trackingflag: 'X', Trackingid: '1000001294', Ibdnumber: '0085015962' }),
  asnHead({ Asnnumber: '2600000262', Invoice: 'INV1030410', Invoicedate: sapDay(-2), Invoiceamount: '540.00', Purchaseorder: '8501000161', Trackingflag: 'X', Trackingid: '1000001295', Ibdnumber: '0085015971' }),
  asnHead({ Asnnumber: '2600000265', Invoice: 'DSRTGBHDS', Invoicedate: sapDay(-3), Invoiceamount: '36.00', Purchaseorder: '8501000162', Trackingflag: 'X', Trackingid: '1000001296', Ibdnumber: '0085015985', Gateentryno: '1500000859', Matdoc103: '5001086271', Matdocyear: YEAR }),
  asnHead({ Asnnumber: '2600000268', Invoice: 'INV1030422', Invoicedate: sapDay(-4), Invoiceamount: '1180.00', Purchaseorder: '8501000163', Trackingflag: 'X', Trackingid: '1000001297', Ibdnumber: '0085015990', Gateentryno: '1500000861', Matdoc103: '5001086280', Matdocyear: YEAR }),
  asnHead({ Asnnumber: '2600000270', Invoice: 'INV1030430', Invoicedate: sapDay(-5), Invoiceamount: '720.00', Purchaseorder: '8501000164', Trackingflag: 'X', Trackingid: '1000001298', Ibdnumber: '0085016001', Gateentryno: '1500000863', Matdoc103: '5001086288', Matdocyear: YEAR }),
  asnHead({ Asnnumber: '2600000250', Invoice: 'INV1030380', Invoicedate: sapDay(-7), Invoiceamount: '96.00', Purchaseorder: '8501000150', Trackingflag: 'X', Trackingid: '1000001299', Ibdnumber: '0085015940', Gateentryno: '1500000855', Matdoc103: '5001086260', Matdocyear: YEAR }),
  asnHead({ Asnnumber: '2600000272', Invoice: 'INV1030440', Invoicedate: sapDay(0), Invoiceamount: '120.00', Purchaseorder: '8501000165', Trackingflag: 'X', Trackingid: '1000001300' }),
  asnHead({ Asnnumber: '2600000273', Invoice: 'INV1030441', Invoicedate: sapDay(-2), Invoiceamount: '60.00', Purchaseorder: '8501000166', Iscancel: 'X' }),
]

const item = (Asnnumber, Asnitem, Material, Materialname, Asnavlqty, Netprice, Hsncode, Unit = 'NOS') => ({
  Asnnumber,
  Asnitem,
  Material,
  Materialname,
  Asnavlqty,
  Unit,
  Netprice,
  Currency: 'INR',
  Hsncode,
})

export const ASN_ITEM = [
  item('2600000258', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '12.000', '12.00', '38247800'),
  item('2600000258', '00020', '2P709876-1', 'PCB ASSY (EX22041)', '8.000', '12.00', '38247800'),

  item('2600000259', '00010', '4D132555-2', 'FAN MOTOR BRACKET', '24.000', '18.50', '84149090'),
  item('2600000259', '00020', '5P441209-1', 'DRAIN PAN ASSY', '20.000', '30.00', '84159000'),
  item('2600000259', '00030', '3P118870-4', 'CAPACITOR 35MFD', '10.000', '15.00', '85322400'),
  item('2600000260', '00010', '2P554310-1', 'COPPER TUBE 9.52MM', '40.000', '18.00', '74111000', 'M'),

  item('2600000262', '00010', '1P220981-3', 'FRONT GRILLE PANEL', '18.000', '30.00', '39269099'),

  item('2600000265', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '1.000', '12.00', '38247800'),
  item('2600000265', '00020', '2P709876-1', 'PCB ASSY (EX22041)', '2.000', '12.00', '38247800'),

  item('2600000268', '00010', '6P331120-2', 'COMPRESSOR MOUNT KIT', '20.000', '35.00', '84149090'),
  item('2600000268', '00020', '4D998870-1', 'REMOTE CONTROLLER', '16.000', '30.00', '85437099'),

  item('2600000270', '00010', '3P770012-1', 'SWING MOTOR', '30.000', '24.00', '85015190'),

  item('2600000250', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '8.000', '12.00', '38247800'),

  item('2600000272', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '10.000', '12.00', '38247800'),

  item('2600000273', '00010', '2P709876-1', 'PCB ASSY (EX22041)', '5.000', '12.00', '38247800'),
]

// Next numbers handed out by the mock "SAP" when Gate In runs
export const NUMBER_RANGES = {
  gateEntryNo: 1500000866,
  matDoc103: 5001086297,
}
