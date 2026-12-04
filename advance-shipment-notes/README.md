# Daikin – Advance Shipment Notes

Standalone React app. Runs on **http://localhost:5174**.

```bash
npm install
npm run dev
```

- Sample data: `src/data/mockData.js`
- Replace with real API calls in `src/services/api.js`
- Portal URL for the "Back to Portal" link: local dev → `VITE_PORTAL_URL` in `.env` (see `.env.example`); deployed → CF env var `PORTAL_URL` on this app's approuter (served at runtime via `/appconfig.json`)
