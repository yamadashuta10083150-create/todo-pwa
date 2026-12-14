import { createRoot } from 'react-dom/client'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import App from './App.jsx'
import { queryClient, persistOptions } from './queryClient.js'
import './style.css'
import PullToRefresh from './components/PullToRefresh.jsx'
import { watchForUpdate } from './update.js'

watchForUpdate()

createRoot(document.getElementById('root')).render(
  <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
    <App />
    <PullToRefresh />
  </PersistQueryClientProvider>,
)
