import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './services/sessionGuard.js' // re-login when the BTP session expires
import App from './App.jsx'
import { loadAppConfig } from './config/app.js'
import './styles/global.css'

// Portal URL comes from the approuter's CF env vars — load it before the first render.
loadAppConfig().finally(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
