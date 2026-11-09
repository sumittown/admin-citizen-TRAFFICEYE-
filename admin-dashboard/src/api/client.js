/**
 * TrafficEye Admin Dashboard — Axios API Client
 *
 * Centralized HTTP client with automatic JWT injection.
 * The Vite dev server proxies /api to localhost:5000,
 * so all requests use relative URLs.
 */

import axios from 'axios';

const apiClient = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

/**
 * Request interceptor: attach JWT from localStorage.
 */
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('trafficeye_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * Response interceptor: on 401, clear token and redirect to login.
 */
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('trafficeye_token');
      localStorage.removeItem('trafficeye_user');
      // Only redirect if not already on login page
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
