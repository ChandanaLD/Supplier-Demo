import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { loadAppConfig } from './config/apps.js'
import './styles/global.css'

// Tile URLs come from the approuter's CF env vars — load them before the first render.
loadAppConfig().finally(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
