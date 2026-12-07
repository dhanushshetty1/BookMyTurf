import React from 'react'
import ReactDOM from 'react-dom/client'
import { Provider } from 'react-redux'
import { store } from './store'
import { setSessionEndedHandler } from './services/api'
import { logout } from './features/auth/authSlice'
import App from './App.tsx'
import './styles/global.css'

// Signed out elsewhere (password changed, or TurfArena support ended the session): clear the
// login here too; the login page says why ("Signed out").
setSessionEndedHandler((ended) => {
  if (!store.getState().auth.isAuthenticated) return
  store.dispatch(logout())
  const params = new URLSearchParams({ session: 'ended' })
  if (ended.reason) params.set('reason', ended.reason)
  if (ended.endedAt) params.set('at', ended.endedAt)
  window.location.assign(`/login?${params}`)
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </React.StrictMode>,
)
