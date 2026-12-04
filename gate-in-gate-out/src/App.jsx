import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import GateInGateOut from './pages/GateInGateOut.jsx'
import { UserProvider } from './context/UserContext.jsx'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }
  componentDidCatch(error, errorInfo) {
    console.error('Gate In / Gate Out caught an error:', error, errorInfo)
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '2rem', fontFamily: 'sans-serif', color: '#cc1c14' }}>
          <h2>Something went wrong in Gate In / Gate Out.</h2>
          <pre style={{ background: '#f5f5f5', padding: '1rem', borderRadius: '8px', color: '#333', whiteSpace: 'pre-wrap' }}>
            {this.state.error?.toString()}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: '1rem', padding: '8px 16px', background: '#0a6ed1', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Reload Page
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

// On BTP the app is served under /gateingateoutui; locally (npm run dev) it's at /
export default function App() {
  return (
    <ErrorBoundary>
      <UserProvider>
        <BrowserRouter basename={import.meta.env.PROD ? '/gateingateoutui' : '/'}>
          <Routes>
            <Route path="/" element={<GateInGateOut />} />

            {/* Support matching legacy nested paths */}
            <Route path="/shipment/GateInGateOut" element={<GateInGateOut />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </UserProvider>
    </ErrorBoundary>
  )
}
