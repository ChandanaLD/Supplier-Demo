# Daikin – Goods Receipt

Standalone React app (same stack and structure as `gate-in-gate-out`). Runs on **http://localhost:5179**.

```bash
npm install
npm run dev
```

On BTP it is served under **`/goodsreceiptui`** (MTA ID `goods-receipt`, approuter `gr-approuter`).

## Workflow (keyed on the **ASN number**)

| Step | What the user does | Result |
|---|---|---|
| Enter ASN | *Enter ASN Number* dialog (`Number/Year`, year optional), F4 value help, Enter validates | Unknown number: *ASN number … does not exist.* Shows PO, vendor, plant, invoice, tracking number, gate entry number, invoice amounts and the ASN line items |
| Enter quantities | GR Qty. per line | Short supply Qty = ASN Qty − GR Qty, shown per line and in the totals row |
| Post Goods Receipt | Confirm (full) or **"Short GRN, do you want to continue?"** | `ZHTTP_GOODSRECEIPT` posts the GR and returns the GRN number/year → written to `ZP_TRACKING_ASN` (`Goodsreceiptnumber`, `Goodsreceiptyear`). When every ASN of the truck has its GRN: `ZP_TRACKING_HEAD` `Goodsreceived = X`, status *Goods Received* (Gate Out is then possible) |
| GR again on the same ASN | – | Error: *GR already done for ASN … against Gate IBD no : …* (one GR per ASN; the short quantity is released again for ASN creation in PO / SR by the backend) |

The ASN is rejected at lookup when it is cancelled, not on a tracking, Gate In is not done (`Gateentry` ≠ X) or GR is already posted.
If SAP posts the GR but the table update fails, the error dialog offers **Retry saving** (repeats only the table update).

## SAP services (live only, no mock data)

All calls are in `src/services/GoodsReceipt.js` (SERVICE MAP at the top). Data comes only from
`ZP_PUR_ASN_HEAD`, `ZP_PUR_ASN_ITEM` (ZSB_PURCAHSE) and `ZP_TRACKING_HEAD`, `ZP_TRACKING_ASN` (ZSB_TRACKING).
The handler is called as `/sap/bc/http/sap/ZHTTP_GOODSRECEIPT` without `sap-client`: the `Supplier-Portal`
destination decides the client. Open points (ASN year, storage-location list, shipment / gate entry dates) are in
the integration plan v2, section 12.

## Deploy (SAP BTP Cloud Foundry)

```bash
mbt build
cf deploy mta_archives/goods-receipt_1.0.0.mtar
```

Needs the `Supplier-Portal` destination in the subaccount (same as the other apps).

## Add it to the portal (optional)

`base-app/src/config/apps.js` – add a tile:

```js
{
  id: 'goods-receipt',
  name: 'Goods Receipt',
  short: 'GR',
  icon: 'package',
  description: 'Post goods receipt against the ASN after gate entry, with short supply.',
  color: '#7c3aed',
  tint: '#f3e8ff',
  stat: { value: 2, label: 'awaiting GR' },
  url: appUrl(import.meta.env.VITE_GOODS_RECEIPT_URL, 5179),
},
```

Root `package.json`: add `npm install --prefix goods-receipt` to `install:all` and
`npm run build --prefix goods-receipt` to `build:all`.
