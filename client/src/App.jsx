import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './hooks/useAuth.jsx';
import { ToastProvider } from './hooks/useToast.jsx';
import { GuestOnly, HomeRedirect, RequireAuth } from './routes/guards.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './features/auth/LoginPage.jsx';
import ActivatePage from './features/auth/ActivatePage.jsx';
import ForgotPasswordPage from './features/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from './features/auth/ResetPasswordPage.jsx';
import ResidentsPage from './features/residents/ResidentsPage.jsx';
import ResidentDetailPage from './features/residents/ResidentDetailPage.jsx';
import ResidentFormPage from './features/residents/ResidentFormPage.jsx';
import ApprovalsPage from './features/admin/ApprovalsPage.jsx';
import FamilyPage from './features/family/FamilyPage.jsx';
import UsersPage from './features/admin/UsersPage.jsx';
import AuditPage from './features/admin/AuditPage.jsx';
import PermissionsPage from './features/admin/PermissionsPage.jsx';
import FamilyResidentPage from './features/family/FamilyResidentPage.jsx';
import NotificationsPage from './features/notifications/NotificationsPage.jsx';
import NotFoundPage from './features/NotFoundPage.jsx';
import RoomsPage from './features/rooms/RoomsPage.jsx';
import AssignmentsPage from './features/assignments/AssignmentsPage.jsx';
import DosesPage from './features/doses/DosesPage.jsx';
import CareLogPage from './features/carelog/CareLogPage.jsx';
import DataPage from './features/data/DataPage.jsx';
import StockPage from './features/stock/StockPage.jsx';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/activate/:token" element={<ActivatePage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>
          {/* Works signed in or not: a reset link may be opened on a shared device. */}
          <Route path="/reset-password/:token" element={<ResetPasswordPage />} />

          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<HomeRedirect />} />

              <Route element={<RequireAuth permission="residents.read" />}>
                <Route path="/residents" element={<ResidentsPage />} />
                <Route path="/residents/new" element={<ResidentFormPage />} />
                <Route path="/residents/:id" element={<ResidentDetailPage />} />
                <Route path="/residents/:id/edit" element={<ResidentFormPage />} />
              </Route>

              <Route element={<RequireAuth permission="rooms.read" />}>
                <Route path="/rooms" element={<RoomsPage />} />
              </Route>

              <Route element={<RequireAuth permission="doses.read" />}>
                <Route path="/doses" element={<DosesPage />} />
              </Route>

              <Route element={<RequireAuth permission="carelog.read_own" />}>
                <Route path="/care-log" element={<CareLogPage />} />
              </Route>

              <Route element={<RequireAuth permission="stock.read" />}>
                <Route path="/stock" element={<StockPage />} />
              </Route>

              <Route element={<RequireAuth permission="data.export" />}>
                <Route path="/data" element={<DataPage />} />
              </Route>

              <Route element={<RequireAuth permission="assignments.manage" />}>
                <Route path="/assignments" element={<AssignmentsPage />} />
              </Route>

              <Route element={<RequireAuth roles={['relative']} />}>
                <Route path="/family" element={<FamilyPage />} />
                <Route path="/family/:residentId" element={<FamilyResidentPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
              </Route>

              <Route element={<RequireAuth permission="residents.archive" />}>
                <Route path="/admin/approvals" element={<ApprovalsPage />} />
              </Route>
              <Route element={<RequireAuth permission={['users.manage', 'users.manage_staff']} />}>
                <Route path="/admin/users" element={<UsersPage />} />
              </Route>
              <Route element={<RequireAuth permission="audit.read" />}>
                <Route path="/admin/audit" element={<AuditPage />} />
              </Route>
              <Route element={<RequireAuth permission="permissions.manage" />}>
                <Route path="/admin/permissions" element={<PermissionsPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
