// Serves /appconfig.json at runtime from this CF app's environment variables
// (set with `cf set-env <app> NAME value`, then `cf restart <app>`).
//
// The React UI is static and cannot read CF env vars itself, so it fetches this
// endpoint once at start-up. Only the names listed below are exposed — never
// process.env as a whole (it holds service credentials).
const approuter = require('@sap/approuter')

const PUBLIC_KEYS = [
  'PORTAL_URL',
  'ASN_URL',
  'SCHEDULE_RELEASE_URL',
  'PURCHASE_ORDER_URL',
  'GOODS_MOVEMENT_URL',
  'GATE_IN_GATE_OUT_URL',
  'GOODS_RECEIPT_URL',
]

const ar = approuter()

// `first` runs before login, so the endpoint works without a session.
ar.first.use('/appconfig.json', function appConfig(req, res, next) {
  if (req.method !== 'GET') return next()
  const cfg = {}
  for (const key of PUBLIC_KEYS) {
    if (process.env[key]) cfg[key] = process.env[key]
  }
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(cfg))
})

ar.start()
