/**
 * TrafficEye Admin Dashboard — Login Page
 *
 * Secure admin login portal (FR-7).
 * Validates credentials via POST /api/auth/login and rejects non-admin users.
 * Features animated branding, form validation, and error display.
 */

import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './LoginPage.css';

export default function LoginPage() {
  const { isAuthenticated, loading, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Show spinner while session is being restored/verified
  if (loading) {
    return (
      <div className="login-page">
        <div className="loading-overlay" style={{ minHeight: '100vh' }}>
          <div className="spinner"></div>
          <span>Restoring session…</span>
        </div>
      </div>
    );
  }

  // Already logged in — redirect to dashboard
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setSubmitting(true);
    const result = await login(email.trim(), password);
    setSubmitting(false);

    if (!result.success) {
      setError(result.error);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card fade-in">
        {/* Branding */}
        <div className="login-brand">
          <div className="login-logo">
            <span className="login-logo-icon">🚦</span>
          </div>
          <h1 className="login-title">TrafficEye</h1>
          <p className="login-subtitle">Admin Dashboard</p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="login-form" id="login-form">
          {error && (
            <div className="error-message" role="alert" id="login-error">
              <span>⚠</span>
              {error}
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              className="form-input"
              type="email"
              placeholder="admin@trafficeye.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              autoFocus
              disabled={submitting}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="form-input"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={submitting}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg w-full"
            disabled={submitting}
            id="login-submit"
          >
            {submitting ? (
              <>
                <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }}></span>
                Signing in…
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <p className="login-footer">
          Authorized personnel only
        </p>
      </div>
    </div>
  );
}
