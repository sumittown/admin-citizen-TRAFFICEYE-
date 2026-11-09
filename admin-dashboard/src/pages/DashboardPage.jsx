/**
 * TrafficEye Admin Dashboard — Dashboard Page
 *
 * Authenticated landing page displaying:
 *   - Live summary statistics (Pending, Under Review, In Progress, Resolved)
 *   - Recent reports feed (5 most recent incidents with status, reporter, elapsed time)
 *   - Interactive Map Overview (reusing ReportsMap component)
 *
 * Powered by a single fetch to GET /api/admin/reports, shared across all three views.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../api/client';
import ReportsMap from '../components/ReportsMap/ReportsMap';
import './DashboardPage.css';

/**
 * Format a status string for badge display.
 * "under_review" → "Under Review"
 */
function formatStatus(status) {
  if (!status) return '';
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Format an ISO date string to a human-readable elapsed submission time.
 * Examples: "just now", "12 mins ago", "2 hours ago", "3 days ago"
 */
function formatElapsedTime(isoString) {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (isNaN(diffSec) || diffSec < 0) {
      return 'just now';
    }
    if (diffSec < 60) {
      return 'just now';
    }
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin === 1) return '1 min ago';
    if (diffMin < 60) return `${diffMin} mins ago`;

    const diffHr = Math.floor(diffMin / 60);
    if (diffHr === 1) return '1 hour ago';
    if (diffHr < 24) return `${diffHr} hours ago`;

    const diffDays = Math.floor(diffHr / 24);
    if (diffDays === 1) return '1 day ago';
    if (diffDays < 30) return `${diffDays} days ago`;

    const diffMonths = Math.floor(diffDays / 30);
    if (diffMonths === 1) return '1 month ago';
    if (diffMonths < 12) return `${diffMonths} months ago`;

    const diffYears = Math.floor(diffDays / 365);
    if (diffYears === 1) return '1 year ago';
    return `${diffYears} years ago`;
  } catch {
    return '—';
  }
}

/**
 * Format full date for hover tooltip.
 */
function formatTooltipDate(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  /**
   * Single API call to fetch all reports from the admin endpoint.
   * Shared across statistics, recent reports feed, and map overview.
   */
  const fetchDashboardData = useCallback(async () => {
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
        setError('Access denied. Only administrators can view dashboard data.');
      } else {
        setError(
          err.response?.data?.message || 'Unable to load dashboard data. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  /** Compute live status counts from reports */
  const stats = useMemo(() => {
    const counts = {
      pending: 0,
      under_review: 0,
      in_progress: 0,
      resolved: 0,
    };

    reports.forEach((r) => {
      if (counts[r.status] !== undefined) {
        counts[r.status] += 1;
      }
    });

    return counts;
  }, [reports]);

  /** 5 most recent reports (reports are already ordered by created_at DESC from API) */
  const recentReports = useMemo(() => {
    return reports.slice(0, 5);
  }, [reports]);

  return (
    <div className="fade-in">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Welcome back, {user?.name || 'Admin'}
          </p>
        </div>
      </div>

      {/* Error State with Retry Button */}
      {!loading && error && (
        <div className="card dashboard-error-card" id="dashboard-error-card">
          <div className="dashboard-error-content">
            <div className="dashboard-error-icon">⚠️</div>
            <div className="dashboard-error-text">{error}</div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={fetchDashboardData}
              id="dashboard-retry-button"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Statistics Summary */}
      <section className="dashboard-stats" id="dashboard-stats">
        <div className="stat-card" id="stat-card-pending">
          <div className="stat-icon stat-icon-pending">⏳</div>
          <div className="stat-info">
            {loading ? (
              <span className="skeleton skeleton-stat-value" />
            ) : (
              <span className="stat-value" id="stat-count-pending">
                {stats.pending}
              </span>
            )}
            <span className="stat-label">Pending</span>
          </div>
        </div>

        <div className="stat-card" id="stat-card-review">
          <div className="stat-icon stat-icon-review">🔍</div>
          <div className="stat-info">
            {loading ? (
              <span className="skeleton skeleton-stat-value" />
            ) : (
              <span className="stat-value" id="stat-count-under-review">
                {stats.under_review}
              </span>
            )}
            <span className="stat-label">Under Review</span>
          </div>
        </div>

        <div className="stat-card" id="stat-card-progress">
          <div className="stat-icon stat-icon-progress">🔧</div>
          <div className="stat-info">
            {loading ? (
              <span className="skeleton skeleton-stat-value" />
            ) : (
              <span className="stat-value" id="stat-count-in-progress">
                {stats.in_progress}
              </span>
            )}
            <span className="stat-label">In Progress</span>
          </div>
        </div>

        <div className="stat-card" id="stat-card-resolved">
          <div className="stat-icon stat-icon-resolved">✅</div>
          <div className="stat-info">
            {loading ? (
              <span className="skeleton skeleton-stat-value" />
            ) : (
              <span className="stat-value" id="stat-count-resolved">
                {stats.resolved}
              </span>
            )}
            <span className="stat-label">Resolved</span>
          </div>
        </div>
      </section>

      {/* Reports Feed + Map Overview */}
      <section className="dashboard-body" id="dashboard-body">
        {/* Recent Reports */}
        <div className="card" id="dashboard-recent-reports-card">
          <div className="card-header">
            <h2 className="card-title">Recent Reports</h2>
            <Link to="/reports" className="dashboard-link-muted" id="dashboard-view-all-link">
              View All &rarr;
            </Link>
          </div>

          {loading ? (
            /* Loading Skeleton for Recent Reports Table */
            <div className="dashboard-table-container">
              <table className="dashboard-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Reporter</th>
                    <th>Submitted</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5].map((item) => (
                    <tr key={item} className="dashboard-skeleton-tr">
                      <td><span className="skeleton skeleton-text" style={{ width: '38px' }} /></td>
                      <td><span className="skeleton skeleton-text" style={{ width: '80px' }} /></td>
                      <td><span className="skeleton skeleton-text" style={{ width: '70px', height: '18px', borderRadius: 'var(--radius-full)' }} /></td>
                      <td><span className="skeleton skeleton-text" style={{ width: '90px' }} /></td>
                      <td><span className="skeleton skeleton-text" style={{ width: '60px' }} /></td>
                      <td><span className="skeleton skeleton-text" style={{ width: '48px', height: '22px', borderRadius: 'var(--radius-sm)' }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : recentReports.length === 0 ? (
            /* Empty State */
            <div className="empty-state">
              <div className="empty-state-icon">📋</div>
              <div className="empty-state-title">No reports found</div>
              <p className="text-muted text-sm">
                Reports submitted by citizens will appear here.
              </p>
            </div>
          ) : (
            /* 5 Most Recent Reports Table */
            <div className="dashboard-table-container">
              <table className="dashboard-table" id="dashboard-recent-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Reporter</th>
                    <th>Submitted</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentReports.map((report) => (
                    <tr key={report.id}>
                      {/* ID */}
                      <td>
                        <span className="dashboard-report-id">#{report.id}</span>
                      </td>

                      {/* Category */}
                      <td>
                        <span className="dashboard-report-cat">
                          {report.category_name || 'Other'}
                        </span>
                      </td>

                      {/* Status */}
                      <td>
                        <span className={`badge badge-${report.status}`}>
                          <span className="badge-label">
                            {formatStatus(report.status)}
                          </span>
                        </span>
                      </td>

                      {/* Reporter */}
                      <td>
                        <span
                          className="dashboard-reporter-name"
                          title={report.reporter_email || report.reporter_name || ''}
                        >
                          {report.reporter_name || report.reporter_email || 'Anonymous'}
                        </span>
                      </td>

                      {/* Elapsed Submission Time */}
                      <td>
                        <span
                          className="dashboard-time"
                          title={formatTooltipDate(report.created_at)}
                        >
                          {formatElapsedTime(report.created_at)}
                        </span>
                      </td>

                      {/* View Link */}
                      <td>
                        <Link
                          to={`/reports/${report.id}`}
                          className="dashboard-view-link"
                          id={`dashboard-view-${report.id}`}
                        >
                          View &rarr;
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Map Overview */}
        <div className="card dashboard-map-card" id="dashboard-map-card">
          <div className="card-header">
            <h2 className="card-title">Map Overview</h2>
            <Link to="/map" className="dashboard-link-muted" id="dashboard-map-full-link">
              Full Map &rarr;
            </Link>
          </div>

          <div className="dashboard-map-container">
            {loading ? (
              <div className="skeleton skeleton-map-box" />
            ) : (
              <ReportsMap reports={reports} />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
