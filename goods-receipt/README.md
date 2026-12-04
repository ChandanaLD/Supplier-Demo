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
| Enter ASN | *Enter ASN Number* dialog (`Number/Year`) | Shows PO, vendor, plant, invoice, tracking number, shipment / gate entry date, gate entry number, invoice amounts and the ASN line items |
| Enter quantities | GR Qty. per line (S.Loc. can be changed) | Short supply Qty = ASN Qty − GR Qty, shown per line and in the totals row |
| Post Goods Receipt | Confirm (full) or **"Short GRN, do you want to continue?"** (partial) | Material document **movement type 105** against the IBD. ASN header gets the GR flag + document; tracking status becomes *Goods Received* / *Partially Received* (Gate Out is then possible in Gate In / Gate Out) |
| GR again on the same ASN | – | Error: *GR already done for ASN … against Gate IBD no : …* |

The ASN is rejected at lookup when it is cancelled, when Gate In is not done yet (no gate entry number), or when GR is already posted.
GR quantity cannot be more than the ASN quantity. Movement type numbers are not shown on screen.

## Mock data (no OData services yet)

- `VITE_USE_MOCK` (default `true`) – see `.env.example`. Switch in `src/config/app.js`.
- Mock records: `src/data/mockData.js`, kept in the **same raw shape as the SAP entities**
  (`ZP_PUR_ASN_HEAD`, `ZP_PUR_ASN_ITEM`, `ZP_TRACKING_HEAD`, `ZP_TRACKING_ASN`), using the same ASN / tracking
  numbers as the Gate In / Gate Out mock data. Demo state is kept in `sessionStorage` (`gr.mockStore.v1`).
- Useful ASNs: `2600000265` (reference screenshot, 2 lines), `2600000275` (5 lines), `2600000276` + `2600000277`
  (two ASNs on one truck), `2600000268` / `2600000270` (GR already done), `2600000258` / `2600000262`
  (Gate In not done), `2600000273` (cancelled).

## Plugging in the real services

Everything backend-related is in `src/services/GoodsReceipt.js`:

1. The **SERVICE MAP** comment at the top lists every call.
2. Update the constants `TRACKING_SRV`, `ASN_SRV`, `HTTP_GOODS_RECEIPT_SRV` and the payloads in `liveApi`.
3. Adjust raw field names in `mapAsnHead` / `mapAsnItem` (GR fields such as `Grflag`, `Grstatus`, `Matdoc105`,
   `Storagebin`, `Storageloc`, `Invoicevalue`, `Taxmismatch` and the `ZP_STORAGE_LOC` value help are placeholders
   until the backend fields are known).
4. Set `VITE_USE_MOCK=false`.

The page (`src/pages/GoodsReceipt.jsx`) only uses `goodsReceiptApi`, `validateReceipt` and `shortQtyOf`, so it does
not need to change. Writes use CSRF fetch + retry once on 403, `MERGE` with `If-Match: *`, and check `res.ok`;
the HTTP handler response is checked for `STATUS`/`Type`.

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
