/**
 * TrafficEye Admin Dashboard — App Layout Shell
 *
 * Provides the authenticated layout with:
 *   - Fixed sidebar with navigation (Dashboard, Reports, Map)
 *   - Admin profile area with avatar and role
 *   - Sign Out button
 *   - Main content area via <Outlet />
 *
 * Navigation uses React Router NavLink for active-state highlighting.
 */

import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './Layout.css';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="layout">
      {/* Sidebar */}
      <aside className="sidebar" id="sidebar">
        <div className="sidebar-brand">
          <span className="sidebar-brand-icon">🚦</span>
          <span className="sidebar-brand-text">TrafficEye</span>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Main</div>

          <NavLink
            to="/"
            end
            className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            id="nav-dashboard"
          >
            <span className="sidebar-link-icon">📊</span>
            Dashboard
          </NavLink>

          <NavLink
            to="/reports"
            className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            id="nav-reports"
          >
            <span className="sidebar-link-icon">📋</span>
            Reports
          </NavLink>

          <NavLink
            to="/map"
            className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            id="nav-map"
          >
            <span className="sidebar-link-icon">🗺️</span>
            Map
          </NavLink>

          <NavLink
            to="/closures"
            className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            id="nav-closures"
          >
            <span className="sidebar-link-icon">⛔</span>
            Road Closures
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-avatar">
              {user?.name?.charAt(0)?.toUpperCase() || 'A'}
            </div>
            <div className="sidebar-user-info">
              <span className="sidebar-user-name">{user?.name || 'Admin'}</span>
              <span className="sidebar-user-role">Administrator</span>
            </div>
          </div>
          <button
            className="btn btn-secondary btn-sm w-full mt-4"
            onClick={handleLogout}
            id="logout-button"
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
