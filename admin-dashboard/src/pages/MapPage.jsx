/**
 * TrafficEye Admin Dashboard — Map Page
 *
 * Interactive map view of all geolocated traffic reports.
 * Fetches reports from GET /api/admin/reports and renders
 * valid lat/lng reports as markers on a Leaflet map.
 *
 * States:
 *   - Loading: spinner while fetching reports
 *   - Error:   message + retry button on API failure
 *   - Empty:   message when no reports exist at all
 *   - Data:    interactive map with markers for geolocated reports
 *
 * API response fields consumed:
 *   id, category_name, description, latitude, longitude,
 *   status, image_url, reporter_name, reporter_email
 */

import { useState, useEffect, useCallback } from 'react';
import apiClient from '../api/client';
import ReportsMap from '../components/ReportsMap/ReportsMap';

export default function MapPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  /**
   * Fetch all reports from the admin API.
   * No filters — we want all reports so the map shows the full picture.
   */
  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const res = await apiClient.get('/admin/reports');
      setReports(res.data.data || []);
    } catch (err) {
      if (!err.response) {
        setError('Unable to reach the server. Please check your connection and try again.');
      } else if (err.response.status === 401) {
        setError('Session expired. Redirecting to login...');
      } else if (err.response.status === 403) {
        setError('Access denied. Only administrators can view the map.');
      } else {
        setError(
          err.response?.data?.message || 'Unable to load map reports. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  return (
    <div className="fade-in">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Map</h1>
          <p className="page-subtitle">
            View reported traffic issues by location.
          </p>
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="card">
          <div className="loading-overlay">
            <div className="spinner"></div>
            <span>Loading map reports…</span>
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="card">
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--space-4)',
            padding: 'var(--space-12)',
            textAlign: 'center',
          }}>
            <div style={{ fontSize: '2.5rem', opacity: 0.5 }}>⚠️</div>
            <div style={{
              color: 'var(--color-rejected)',
              fontWeight: 'var(--font-weight-medium)',
              fontSize: 'var(--font-size-base)',
            }}>
              {error}
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={fetchReports}
              id="map-retry-button"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Empty State — no reports at all */}
      {!loading && !error && reports.length === 0 && (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">🗺️</div>
            <div className="empty-state-title">No reports found.</div>
            <p className="text-muted text-sm">
              Reports submitted by citizens will appear on the map here.
            </p>
          </div>
        </div>
      )}

      {/* Map — reports exist (ReportsMap handles no-coordinate case internally) */}
      {!loading && !error && reports.length > 0 && (
        <ReportsMap reports={reports} />
      )}
    </div>
  );
}
