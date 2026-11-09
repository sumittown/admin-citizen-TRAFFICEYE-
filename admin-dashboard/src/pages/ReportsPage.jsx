/**
 * TrafficEye Admin Dashboard — Reports Page
 *
 * Fetches and displays all citizen-submitted traffic reports from:
 *   GET /api/admin/reports
 *
 * Features:
 *   - Real data from the backend (no fake/static data)
 *   - Filter by status (server-side via query param)
 *   - Filter by category (server-side via query param)
 *   - Filter by submission date timeframe (All Time, Today, Past 7 Days, Past 30 Days)
 *   - Filter by location / geographic presence (All Locations, Geotagged Only, No Location Data)
 *   - Sorting by Newest First, Oldest First, Status workflow order, Category (A–Z)
 *   - Client-side search (ID, reporter name/email, description)
 *   - One-click Clear Filters button with instant reset
 *   - Accurate "Showing X of Y reports" count indicator
 *   - Status badges using existing design system
 *   - Image thumbnails via /uploads proxy
 *   - Loading, empty, and error states
 *   - Read-only actions (View link navigating to /reports/:id)
 *
 * API response fields consumed:
 *   id, category_name, description, image_url,
 *   longitude, latitude, status, created_at,
 *   reporter_name, reporter_email
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../api/client';
import './ReportsPage.css';

/** Category names matching the database seed (002_seed_categories.sql) */
const CATEGORIES = [
  'Pothole',
  'Accident',
  'Traffic Jam',
  'Illegal Parking',
  'Broken Traffic Signal',
  'Road Blockage',
  'Other',
];

/** Valid statuses matching the backend VALID_STATUSES array */
const STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'rejected', label: 'Rejected' },
];

/** Status workflow order for sorting */
const STATUS_WORKFLOW_ORDER = {
  pending: 1,
  under_review: 2,
  in_progress: 3,
  resolved: 4,
  rejected: 5,
};

/**
 * Format an ISO date string to a compact readable format.
 * Example: "2024-06-15T10:30:00Z" → "Jun 15, 2024"
 */
function formatDate(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Format a status string for display.
 * "under_review" → "Under Review"
 */
function formatStatus(status) {
  if (!status) return '';
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Check if a report has valid latitude and longitude coordinates.
 */
function hasValidCoords(report) {
  if (!report) return false;
  const lat = Number(report.latitude);
  const lng = Number(report.longitude);
  return (
    report.latitude != null &&
    report.longitude != null &&
    !isNaN(lat) &&
    !isNaN(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Check if two dates represent the exact same calendar day.
 */
function isSameCalendarDay(d1, d2) {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

/**
 * Match a report's creation timestamp against the active date filter.
 */
function matchesDateFilter(createdAt, filter) {
  if (!filter || filter === 'all') return true;
  if (!createdAt) return false;

  const reportDate = new Date(createdAt);
  if (isNaN(reportDate.getTime())) return false;

  const now = new Date();

  if (filter === 'today') {
    return isSameCalendarDay(reportDate, now);
  }

  if (filter === '7days') {
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return reportDate >= sevenDaysAgo;
  }

  if (filter === '30days') {
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return reportDate >= thirtyDaysAgo;
  }

  return true;
}

/**
 * Match a report against the active location / geographic presence filter.
 */
function matchesLocationFilter(report, filter) {
  if (!filter || filter === 'all') return true;
  const hasCoords = hasValidCoords(report);
  if (filter === 'geotagged') return hasCoords;
  if (filter === 'no_location') return !hasCoords;
  return true;
}

/**
 * Sort a list of reports based on the chosen sort criterion.
 */
function sortReports(reportsList, sortBy) {
  const list = [...reportsList];
  switch (sortBy) {
    case 'oldest':
      return list.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
    case 'status':
      return list.sort((a, b) => {
        const orderA = STATUS_WORKFLOW_ORDER[a.status] || 99;
        const orderB = STATUS_WORKFLOW_ORDER[b.status] || 99;
        if (orderA !== orderB) return orderA - orderB;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
    case 'category':
      return list.sort((a, b) => {
        const cmp = (a.category_name || '').localeCompare(b.category_name || '');
        if (cmp !== 0) return cmp;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
    case 'newest':
    default:
      return list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }
}

export default function ReportsPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Primary filters (server-side via existing GET /api/admin/reports query params)
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Secondary filters & controls (client-side over fetched dataset)
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  /**
   * Fetch reports from the backend.
   * Supports server-side filtering via query params.
   */
  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (categoryFilter) params.category = categoryFilter;

      const res = await apiClient.get('/admin/reports', { params });
      setReports(res.data.data || []);
    } catch (err) {
      if (!err.response) {
        setError('Unable to reach the server. Please check your connection and try again.');
      } else if (err.response.status === 401) {
        // The response interceptor in api/client.js handles 401 → redirect
        setError('Session expired. Redirecting to login...');
      } else if (err.response.status === 403) {
        setError('Access denied. Only administrators can view reports.');
      } else {
        setError(
          err.response?.data?.message || 'Unable to load reports. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter]);

  // Fetch on mount and when server-side filters change
  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  /**
   * Whether any non-default filter or search query is currently active.
   */
  const isFiltered =
    statusFilter !== '' ||
    categoryFilter !== '' ||
    dateFilter !== 'all' ||
    locationFilter !== 'all' ||
    sortBy !== 'newest' ||
    searchQuery.trim() !== '';

  /**
   * Reset all filters and search input to their default values.
   */
  const clearAllFilters = useCallback(() => {
    setStatusFilter('');
    setCategoryFilter('');
    setDateFilter('all');
    setLocationFilter('all');
    setSortBy('newest');
    setSearchQuery('');
  }, []);

  /**
   * Filter and sort reports on the currently fetched dataset.
   * Runs client-side for immediate responsiveness without additional network overhead.
   */
  const filteredAndSortedReports = useMemo(() => {
    let list = reports;

    // 1. Client-side search across ID, reporter name, reporter email, and description
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((r) => {
        return (
          String(r.id).includes(q) ||
          (r.reporter_name && r.reporter_name.toLowerCase().includes(q)) ||
          (r.reporter_email && r.reporter_email.toLowerCase().includes(q)) ||
          (r.description && r.description.toLowerCase().includes(q))
        );
      });
    }

    // 2. Date timeframe filter
    if (dateFilter && dateFilter !== 'all') {
      list = list.filter((r) => matchesDateFilter(r.created_at, dateFilter));
    }

    // 3. Location / geographic presence filter
    if (locationFilter && locationFilter !== 'all') {
      list = list.filter((r) => matchesLocationFilter(r, locationFilter));
    }

    // 4. Sort control
    return sortReports(list, sortBy);
  }, [reports, searchQuery, dateFilter, locationFilter, sortBy]);

  return (
    <div className="fade-in">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Reports</h1>
          <p className="page-subtitle">
            View and manage citizen traffic reports.
          </p>
        </div>
      </div>

      {/* Toolbar: Search + Filters + Sort */}
      <div className="reports-toolbar">
        {/* Search */}
        <div className="reports-search">
          <span className="reports-search-icon">🔍</span>
          <input
            id="reports-search"
            className="form-input"
            type="text"
            placeholder="Search ID, reporter, description…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Status Filter */}
        <div className="reports-filter">
          <select
            id="filter-status"
            className="form-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {/* Category Filter */}
        <div className="reports-filter">
          <select
            id="filter-category"
            className="form-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Date Timeframe Filter */}
        <div className="reports-filter">
          <select
            id="filter-date"
            className="form-select"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7days">Past 7 Days</option>
            <option value="30days">Past 30 Days</option>
          </select>
        </div>

        {/* Location / Geographic Presence Filter */}
        <div className="reports-filter">
          <select
            id="filter-location"
            className="form-select"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
          >
            <option value="all">All Locations</option>
            <option value="geotagged">Geotagged Only</option>
            <option value="no_location">No Location Data</option>
          </select>
        </div>

        {/* Sort Order Control */}
        <div className="reports-filter">
          <select
            id="filter-sort"
            className="form-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="status">Status</option>
            <option value="category">Category (A–Z)</option>
          </select>
        </div>

        {/* Clear Filters Button (shown when non-default criteria active) */}
        {isFiltered && (
          <button
            type="button"
            className="btn btn-secondary btn-sm reports-clear-btn"
            id="btn-clear-filters"
            onClick={clearAllFilters}
          >
            Clear Filters
          </button>
        )}

        {/* Filtered Result Count Indicator */}
        {!loading && !error && (
          <span className="reports-count" id="reports-count">
            Showing {filteredAndSortedReports.length} of {reports.length} report{reports.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="card">
          <div className="loading-overlay">
            <div className="spinner"></div>
            <span>Loading reports…</span>
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="card">
          <div className="reports-error">
            <div className="reports-error-icon">⚠️</div>
            <div className="reports-error-text">{error}</div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={fetchReports}
              id="retry-button"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredAndSortedReports.length === 0 && (
        <div className="card" id="reports-empty-card">
          <div className="empty-state">
            <div className="empty-state-icon">📋</div>
            <div className="empty-state-title">
              {isFiltered
                ? 'No reports match your filters.'
                : 'No reports found.'}
            </div>
            <p className="text-muted text-sm">
              {isFiltered
                ? 'Try adjusting or resetting your search and filter criteria.'
                : 'Reports submitted by citizens will appear here.'}
            </p>
            {isFiltered && (
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-4"
                id="btn-empty-clear-filters"
                onClick={clearAllFilters}
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* Reports Table */}
      {!loading && !error && filteredAndSortedReports.length > 0 && (
        <div className="table-container">
          <table className="table reports-table" id="reports-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Image</th>
                <th>Category</th>
                <th>Description</th>
                <th>Location</th>
                <th>Reporter</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedReports.map((report) => (
                <tr key={report.id}>
                  {/* ID */}
                  <td>
                    <span className="report-id">#{report.id}</span>
                  </td>

                  {/* Image Thumbnail */}
                  <td>
                    {report.image_url ? (
                      <img
                        className="report-thumb"
                        src={report.image_url}
                        alt={`Report #${report.id}`}
                        loading="lazy"
                      />
                    ) : (
                      <div className="report-no-image" title="No image">
                        —
                      </div>
                    )}
                  </td>

                  {/* Category */}
                  <td>
                    <span className="report-category">{report.category_name}</span>
                  </td>

                  {/* Description */}
                  <td>
                    <div className="report-desc" title={report.description}>
                      {report.description || '—'}
                    </div>
                  </td>

                  {/* Location */}
                  <td>
                    {report.latitude != null && report.longitude != null ? (
                      <span className="report-location">
                        {Number(report.latitude).toFixed(4)},{' '}
                        {Number(report.longitude).toFixed(4)}
                      </span>
                    ) : (
                      <span className="report-location-none">No location</span>
                    )}
                  </td>

                  {/* Reporter */}
                  <td>
                    <div className="report-reporter">
                      <span className="report-reporter-name">
                        {report.reporter_name || '—'}
                      </span>
                      <span className="report-reporter-email">
                        {report.reporter_email || ''}
                      </span>
                    </div>
                  </td>

                  {/* Status */}
                  <td>
                    <span className={`badge badge-${report.status}`}>
                      <span className="badge-label">
                        {formatStatus(report.status)}
                      </span>
                    </span>
                  </td>

                  {/* Created */}
                  <td>
                    <span className="report-date">
                      {formatDate(report.created_at)}
                    </span>
                  </td>

                  {/* Actions */}
                  <td>
                    <Link
                      to={`/reports/${report.id}`}
                      className="btn-view"
                      id={`btn-view-${report.id}`}
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
