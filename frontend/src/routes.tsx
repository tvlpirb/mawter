import { Navigate, Route, useLocation } from 'react-router-dom'

import { AppShell } from './components/AppShell'
import { OnboardingGate } from './onboarding/OnboardingGate'
import { OnboardingPage } from './onboarding/OnboardingPage'
import { ActivityPage } from './pages/ActivityPage'
import { AdminPage } from './pages/AdminPage'
import { ConflictPage } from './pages/ConflictPage'
import { FillUpFormPage } from './pages/FillUpFormPage'
import { MaintenanceFormPage } from './pages/MaintenanceFormPage'
import { ReminderFormPage } from './pages/ReminderFormPage'
import { RecordsPage } from './pages/RecordsPage'
import { RemindersPage } from './pages/RemindersPage'
import { SearchPage } from './pages/SearchPage'
import { ServiceHistoryPage } from './pages/ServiceHistoryPage'
import { ServiceMapPage } from './pages/ServiceMapPage'
import { FleetServiceHistoryPage } from './pages/FleetServiceHistoryPage'
import { FleetStatsPage } from './pages/FleetStatsPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { SettingsPage } from './pages/SettingsPage'
import { StatsPage } from './pages/StatsPage'
import { SyncPage } from './pages/SyncPage'
import { TemplatesPage } from './pages/TemplatesPage'
import { VehicleDetailPage } from './pages/VehicleDetailPage'
import { VehicleFormPage } from './pages/VehicleFormPage'

/** Keep old /reminders bookmarks and links working with their query filter. */
function RemindersRedirect() {
  const location = useLocation()
  return <Navigate to={`/service${location.search}`} replace />
}

/** Route tree, exported so tests can build an isolated memory router. */
export const appRoutes = (
  <>
    <Route path="welcome" element={<OnboardingPage />} />
    <Route element={<OnboardingGate />}>
      <Route element={<AppShell />}>
        {/* Home and the Vehicles list are rendered by AppShell so they stay
            mounted across tab switches; these routes only cover deeper screens. */}
        <Route index />
        <Route path="vehicles">
          <Route path="new" element={<VehicleFormPage mode="create" />} />
          <Route path=":vehicleId" element={<VehicleDetailPage />} />
          <Route path=":vehicleId/stats" element={<StatsPage />} />
          <Route
            path=":vehicleId/edit"
            element={<VehicleFormPage mode="edit" />}
          />
          <Route
            path=":vehicleId/fill-ups/new"
            element={<FillUpFormPage mode="create" />}
          />
          <Route
            path=":vehicleId/fill-ups/:fillUpId/edit"
            element={<FillUpFormPage mode="edit" />}
          />
          <Route path=":vehicleId/diagram" element={<ServiceMapPage />} />
          <Route
            path=":vehicleId/maintenance/new"
            element={<MaintenanceFormPage mode="create" />}
          />
          <Route
            path=":vehicleId/maintenance/:recordId/edit"
            element={<MaintenanceFormPage mode="edit" />}
          />
          <Route
            path=":vehicleId/maintenance/service/:serviceType"
            element={<ServiceHistoryPage />}
          />
          <Route
            path=":vehicleId/reminders/new"
            element={<ReminderFormPage mode="create" />}
          />
          <Route
            path=":vehicleId/reminders/:reminderId/edit"
            element={<ReminderFormPage mode="edit" />}
          />
          <Route path=":vehicleId/templates" element={<TemplatesPage />} />
        </Route>
        <Route path="activity" element={<ActivityPage />} />
        <Route path="service" element={<RemindersPage />} />
        <Route path="service/history" element={<FleetServiceHistoryPage />} />
        <Route path="reminders" element={<RemindersRedirect />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="records" element={<RecordsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="sync" element={<SyncPage />} />
        <Route path="sync/conflicts/:conflictId" element={<ConflictPage />} />
        <Route path="stats" element={<FleetStatsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Route>
  </>
)
