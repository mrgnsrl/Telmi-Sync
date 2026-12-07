import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App/App.js'

// errors of the interface go to the Telmi Sync log (Settings > log)
const {ipcRenderer} = window.require('electron')
const sendError = (message, location) => {
  try {
    ipcRenderer.send('log-renderer-error', message, location)
  } catch (e) {
    // the log must never break the interface
  }
}
window.addEventListener('error', (event) => sendError(
  event.error && event.error.message ? event.error.message : event.message,
  event.filename ? event.filename.split('/').pop() + ':' + event.lineno : ''
))
window.addEventListener('unhandledrejection', (event) => sendError(
  'Unhandled rejection: ' + (event.reason && event.reason.message ? event.reason.message : String(event.reason)),
  ''
))

ReactDOM.createRoot(document.getElementById('root')).render(<App/>)
