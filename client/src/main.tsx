import React from 'react'
import ReactDOM from 'react-dom/client'
import { Provider } from 'react-redux'
import { store } from './store'
import { setSessionEndedHandler } from './services/api'
import { logout } from './features/auth/authSlice'
import App from './App.tsx'
import './styles/global.css'

// Signed out elsewhere (password changed, or an admin ended the session): clear the login here too.
setSessionEndedHandler(() => {
  if (!store.getState().auth.isAuthenticated) return
  store.dispatch(logout())
  window.location.assign('/login?session=ended')
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </React.StrictMode>,
)
