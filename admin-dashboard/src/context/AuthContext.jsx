/**
 * TrafficEye Admin Dashboard — Auth Context
 *
 * Provides authentication state (user, token, loading) to the entire app.
 * Handles login, logout, and session restoration from localStorage.
 * Only allows users with role === 'admin' to access the dashboard.
 *
 * Session restore verifies the stored JWT against GET /api/auth/me
 * so that expired or revoked tokens are caught on page refresh.
 */

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import apiClient from '../api/client';

const AuthContext = createContext(null);

const TOKEN_KEY = 'trafficeye_token';
const USER_KEY = 'trafficeye_user';

/**
 * Clear auth artifacts from localStorage.
 */
function clearStorage() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore session from localStorage on mount and verify with backend
  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      const storedToken = localStorage.getItem(TOKEN_KEY);
      const storedUser = localStorage.getItem(USER_KEY);

      if (!storedToken || !storedUser) {
        setLoading(false);
        return;
      }

      // Quick client-side check before making a network call
      let parsed;
      try {
        parsed = JSON.parse(storedUser);
      } catch {
        clearStorage();
        setLoading(false);
        return;
      }

      if (parsed.role !== 'admin') {
        clearStorage();
        setLoading(false);
        return;
      }

      // Verify the token is still valid by hitting GET /api/auth/me
      try {
        const res = await apiClient.get('/auth/me', {
          headers: { Authorization: `Bearer ${storedToken}` },
        });
        const verifiedUser = res.data.data;

        if (cancelled) return;

        if (verifiedUser.role !== 'admin') {
          clearStorage();
        } else {
          // Update stored user with fresh data from server
          localStorage.setItem(USER_KEY, JSON.stringify(verifiedUser));
          setToken(storedToken);
          setUser(verifiedUser);
        }
      } catch {
        // Token expired / invalid / backend unreachable — clear session
        if (!cancelled) {
          clearStorage();
        }
      }

      if (!cancelled) {
        setLoading(false);
      }
    }

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Log in with email + password.
   * Returns { success, error } — never throws.
   */
  const login = useCallback(async (email, password) => {
    try {
      const res = await apiClient.post('/auth/login', { email, password });
      const { token: jwt, user: userData } = res.data.data;

      // Reject non-admin users
      if (userData.role !== 'admin') {
        return {
          success: false,
          error: 'Access denied. Only administrators can sign into this dashboard.',
        };
      }

      localStorage.setItem(TOKEN_KEY, jwt);
      localStorage.setItem(USER_KEY, JSON.stringify(userData));
      setToken(jwt);
      setUser(userData);

      return { success: true };
    } catch (err) {
      // Network error — no response received at all
      if (!err.response) {
        return {
          success: false,
          error: 'Unable to reach the server. Please check your connection and try again.',
        };
      }

      // Gateway / proxy error — Vite dev proxy returns 500 when the backend
      // target is unreachable; traditional reverse proxies return 502-504.
      const status = err.response.status;
      if (status === 500 || status === 502 || status === 503 || status === 504) {
        return {
          success: false,
          error: 'Unable to reach the server. Please check your connection and try again.',
        };
      }

      // Backend returned an error response
      const message =
        err.response?.data?.message || 'Login failed. Please try again.';
      return { success: false, error: message };
    }
  }, []);

  /**
   * Log out — clear state and localStorage.
   */
  const logout = useCallback(() => {
    clearStorage();
    setToken(null);
    setUser(null);
  }, []);

  const value = {
    user,
    token,
    loading,
    isAuthenticated: !!token && !!user,
    login,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Hook to access auth context.
 * Must be used within an AuthProvider.
 */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
