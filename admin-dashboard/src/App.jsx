/**
 * TrafficEye Admin Dashboard — App Root
 *
 * Sets up React Router with:
 *   /login    → LoginPage (public)
 *   /         → Layout shell → DashboardPage (protected, admin only)
 *   /reports  → Layout shell → ReportsPage   (protected, admin only)
 *   /map      → Layout shell → MapPage       (protected, admin only)
 *
 * AuthProvider wraps the entire tree for global auth state.
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute';
import Layout from './components/Layout/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ReportsPage from './pages/ReportsPage';
import ReportDetailPage from './pages/ReportDetailPage';
import MapPage from './pages/MapPage';
import ClosuresPage from './pages/ClosuresPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public route */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected routes — requires admin auth */}
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<DashboardPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/reports/:id" element={<ReportDetailPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/closures" element={<ClosuresPage />} />
          </Route>

          {/* Catch-all redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
