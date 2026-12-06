import { BrowserRouter, Route, Routes } from 'react-router-dom'

import './App.css'
import { AppShell } from './components/AppShell'
import { CurrencyProvider } from './CurrencyProvider'
import { ActivityPage } from './pages/ActivityPage'
import { FillUpFormPage } from './pages/FillUpFormPage'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { SettingsPage } from './pages/SettingsPage'
import { VehicleDetailPage } from './pages/VehicleDetailPage'
import { VehicleFormPage } from './pages/VehicleFormPage'
import { VehiclesPage } from './pages/VehiclesPage'
import { UnitsProvider } from './UnitsProvider'

function App() {
  return (
    <CurrencyProvider>
      <UnitsProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<HomePage />} />
              <Route path="vehicles" element={<VehiclesPage />} />
              <Route
                path="vehicles/new"
                element={<VehicleFormPage mode="create" />}
              />
              <Route
                path="vehicles/:vehicleId"
                element={<VehicleDetailPage />}
              />
              <Route
                path="vehicles/:vehicleId/edit"
                element={<VehicleFormPage mode="edit" />}
              />
              <Route
                path="vehicles/:vehicleId/fill-ups/new"
                element={<FillUpFormPage mode="create" />}
              />
              <Route
                path="vehicles/:vehicleId/fill-ups/:fillUpId/edit"
                element={<FillUpFormPage mode="edit" />}
              />
              <Route path="activity" element={<ActivityPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </UnitsProvider>
    </CurrencyProvider>
  )
}

export default App
