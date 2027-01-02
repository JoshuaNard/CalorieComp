import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from '@/app/App'
import { keepAppUpdated } from '@/app/appUpdates'
import '@/global.css'

if (import.meta.env.PROD) keepAppUpdated()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
