import { QueryClientProvider } from '@tanstack/react-query'
import {
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
} from 'react-router-dom'

import './App.css'
import { CurrencyProvider } from './CurrencyProvider'
import { queryClient } from './query-client'
import { appRoutes } from './routes'
import { UnitsProvider } from './UnitsProvider'

const router = createBrowserRouter(createRoutesFromElements(appRoutes))

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CurrencyProvider>
        <UnitsProvider>
          <RouterProvider router={router} />
        </UnitsProvider>
      </CurrencyProvider>
    </QueryClientProvider>
  )
}

export default App
