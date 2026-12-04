# Daikin – Gate In / Gate Out

Standalone React app (same stack and structure as `goods-movement`). Runs on **http://localhost:5178**.

```bash
npm install
npm run dev
```

On BTP it is served under **`/gateingateoutui`** (MTA ID `gate-in-gate-out`, approuter `gig-approuter`).

## Workflow and SAP services (live only, no mock data)

Keyed on the **tracking number** (`Number/Year`, year optional; F4 value help, Enter validates).
All calls are in `src/services/GateInGateOut.js` (SERVICE MAP at the top). The X flags on `ZP_TRACKING_HEAD` drive the buttons:

| Button | Call | `ZP_TRACKING_HEAD` | Status |
|---|---|---|---|
| Gate Reporting | – | `Gatereporting = X` | Gate Reported |
| Gate In | `ZHTTP_GATEIN` → gate entry no. + reference document | `Gateentry = X`, `Gateentrynumber`, `Goodsmovementnumber`, `Goodsmovementyear` | Reached Plant |
| (Goods Receipt app) | `ZHTTP_GOODSRECEIPT` | `Goodsreceived = X` after the last ASN | Goods Received |
| Gate Out | – | `Gateout = X` | Completed |

Total ASN Amount = sum of `ZP_TRACKING_ASN-Asnamount`. No `sap-client` in any URL: the `Supplier-Portal` destination decides the client.
Back (header chevron) returns from a loaded tracking to the tracking popup.

