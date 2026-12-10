import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AdminOrTenantTabRoute, AdminRoute, ProtectedRoute } from './components/RouteGuards';
import { AppLayout } from './components/AppLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { LeasesPage } from './pages/LeasesPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { TenantsPage } from './pages/TenantsPage';
import { InspectionsPage } from './pages/InspectionsPage';
import { SafetyTrustPage } from './pages/SafetyTrustPage';
import { BudgetCalculatorPage } from './pages/BudgetCalculatorPage';
import { MessagesPage } from './pages/MessagesPage';
import { ProfilePage } from './pages/ProfilePage';
import { OwnerProfilePage } from './pages/OwnerProfilePage';
import { AlertsPage } from './pages/AlertsPage';
import { HouseRulesPage } from './pages/HouseRulesPage';
import { RoomMapPage } from './pages/RoomMapPage';
import { UtilitySplitterPage } from './pages/UtilitySplitterPage';
import { EmergencyHubPage } from './pages/EmergencyHubPage';

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <BrowserRouter>
          <ToastProvider>
            <AuthProvider>
            <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            {/* Single persistent AppLayout wrapper so the left sidebar never resets scroll position */}
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/rooms" element={<Navigate to="/room-map" replace />} />
              <Route path="/room-map" element={<RoomMapPage />} />
              <Route path="/leases" element={<LeasesPage />} />
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/maintenance" element={<MaintenancePage />} />
              <Route
                path="/inspections"
                element={
                  <AdminOrTenantTabRoute tab="inspections">
                    <InspectionsPage />
                  </AdminOrTenantTabRoute>
                }
              />
              <Route
                path="/safety-trust"
                element={
                  <AdminOrTenantTabRoute tab="safety">
                    <SafetyTrustPage />
                  </AdminOrTenantTabRoute>
                }
              />
              <Route
                path="/emergency"
                element={
                  <AdminOrTenantTabRoute tab="emergency">
                    <EmergencyHubPage />
                  </AdminOrTenantTabRoute>
                }
              />
              <Route
                path="/house-rules"
                element={
                  <AdminOrTenantTabRoute tab="rules">
                    <HouseRulesPage />
                  </AdminOrTenantTabRoute>
                }
              />
              <Route path="/budget-calculator" element={<BudgetCalculatorPage />} />
              <Route path="/utility-splitter" element={<UtilitySplitterPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/alerts" element={<AlertsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/owner" element={<OwnerProfilePage />} />
              <Route
                path="/tenants"
                element={
                  <AdminRoute>
                    <TenantsPage />
                  </AdminRoute>
                }
              />
            </Route>

            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
