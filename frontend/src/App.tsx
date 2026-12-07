import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import {
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
} from 'react-router-dom'

import './App.css'
import { CurrencyProvider } from './CurrencyProvider'
import { persistOptions, queryClient } from './query-client'
import { appRoutes } from './routes'
import { UnitsProvider } from './UnitsProvider'

const router = createBrowserRouter(createRoutesFromElements(appRoutes))

function App() {
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <CurrencyProvider>
        <UnitsProvider>
          <RouterProvider router={router} />
        </UnitsProvider>
      </CurrencyProvider>
    </PersistQueryClientProvider>
  )
}

export default App
