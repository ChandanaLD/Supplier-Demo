export const APP_NAME = 'Goods Receipt'
export const APP_SHORT_NAME = 'Goods Receipt'
export const PORTAL_URL = import.meta.env.VITE_PORTAL_URL || 'http://localhost:5173'

// Mock switch. Runs on src/data/mockData.js by default until VITE_USE_MOCK=false is set.
export const USE_MOCK = String(import.meta.env.VITE_USE_MOCK ?? 'true').toLowerCase() !== 'false'
