import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { AgendaPage } from './pages/AgendaPage';
import { ClientsPage } from './pages/ClientsPage';
import { WeeklyGridPage } from './pages/WeeklyGridPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { InstructorsPage } from './pages/InstructorsPage';
import { UsersAdminPage } from './pages/UsersAdminPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { CadastroPage } from './pages/CadastroPage';
import { CadastroLinkPage } from './pages/CadastroLinkPage';
import { PendingClientsPage } from './pages/PendingClientsPage';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'DONO' ? '/dashboard' : '/agenda'} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/cadastro" element={<CadastroPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<HomeRedirect />} />

            {/* Accessible by DONO & INSTRUTOR (unit-scoped on server) */}
            <Route path="agenda" element={<AgendaPage />} />
            <Route path="clientes" element={<ClientsPage />} />
            <Route path="grade-semanal" element={<WeeklyGridPage />} />
            <Route path="pagamentos" element={<PaymentsPage />} />
            <Route path="link-cadastro" element={
              <ProtectedRoute allowedRoles={['DONO']}>
                <CadastroLinkPage />
              </ProtectedRoute>
            } />
            <Route path="clientes-pendentes" element={
              <ProtectedRoute allowedRoles={['DONO']}>
                <PendingClientsPage />
              </ProtectedRoute>
            } />

            {/* Strictly DONO-only */}
            <Route
              path="dashboard"
              element={
                <ProtectedRoute allowedRoles={['DONO']}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="instrutores"
              element={
                <ProtectedRoute allowedRoles={['DONO']}>
                  <InstructorsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="usuarios"
              element={
                <ProtectedRoute allowedRoles={['DONO']}>
                  <UsersAdminPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="auditoria"
              element={
                <ProtectedRoute allowedRoles={['DONO']}>
                  <AuditLogsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="configuracoes"
              element={
                <ProtectedRoute allowedRoles={['DONO']}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
