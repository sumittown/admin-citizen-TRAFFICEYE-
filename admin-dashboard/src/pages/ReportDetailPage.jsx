/**
 * TrafficEye Admin Dashboard — Report Detail Page (Step 4.7)
 *
 * Detailed view for a single report at /reports/:id.
 * Fetches data from: GET /api/admin/reports/:id
 *
 * Displays:
 *   - Report header with ID, status, category, timestamps
 *   - Full description
 *   - Image evidence preview (if available)
 *   - Geolocation coordinates and embedded mini-map
 *   - Reporter contact information
 *   - Status history timeline (audit trail)
 *   - Back navigation to /reports
 *
 * Step 4.7 additions:
 *   - Admin status-update panel (PATCH /api/admin/reports/:id/status)
 *   - Optional remarks field
 *   - Inline success/error feedback
 *   - Immediate UI update + timeline refresh on success
 */

import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import apiClient from '../api/client';
import 'leaflet/dist/leaflet.css';
import './ReportDetailPage.css';

/** Status to color mapping matching design system */
const STATUS_COLORS = {
  pending:      'hsl(45, 90%, 55%)',
  under_review: 'hsl(210, 75%, 55%)',
  in_progress:  'hsl(270, 60%, 60%)',
  resolved:     'hsl(155, 65%, 45%)',
  rejected:     'hsl(0, 70%, 55%)',
};

/**
 * Calls map.invalidateSize() on the next animation frame after mount.
 * Fixes blank tiles when MapContainer renders inside animated/lazy containers.
 */
function InvalidateSizeOnMount() {
  const map = useMap();
  useEffect(() => {
    const id = requestAnimationFrame(() => { map.invalidateSize(); });
    return () => cancelAnimationFrame(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

const DEFAULT_MARKER_COLOR = 'hsl(215, 14%, 62%)';

/** Helper to format status string */
function formatStatus(status) {
  if (!status) return '—';
  return status.replace(/_/g, ' ');
}

/** Helper to format dates */
function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

/** Valid statuses — must match backend VALID_STATUSES exactly */
const VALID_STATUSES = [
  { value: 'pending',      label: 'Pending' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'in_progress',  label: 'In Progress' },
  { value: 'resolved',     label: 'Resolved' },
  { value: 'rejected',     label: 'Rejected' },
];

export default function ReportDetailPage() {
  const { id } = useParams();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // --- Status update state ---
  const [selectedStatus, setSelectedStatus] = useState('');
  const [remarks, setRemarks]               = useState('');
  const [updating, setUpdating]             = useState(false);
  const [updateError, setUpdateError]       = useState(null);
  const [updateSuccess, setUpdateSuccess]   = useState(null);

  // --- Step 4.10: Download and Copy state ---
  const [downloading, setDownloading]       = useState(false);
  const [downloadError, setDownloadError]   = useState(null);
  const [coordsCopied, setCoordsCopied]     = useState(false);

  const fetchReportDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);

    try {
      const response = await apiClient.get(`/admin/reports/${id}`);
      if (response.data && response.data.data) {
        setReport(response.data.data);
      } else {
        setError('Report data was not returned by the server.');
      }
    } catch (err) {
      console.error('[ReportDetailPage] Failed to fetch report:', err);
      if (err.response?.status === 404) {
        setError(`Report #${id} was not found.`);
      } else if (err.response?.status === 400) {
        setError('Invalid report identifier.');
      } else {
        setError(
          err.response?.data?.message ||
            'Failed to load report details. Please check your connection and try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchReportDetail();
  }, [fetchReportDetail]);

  // Sync the select default to the current report status when report loads
  useEffect(() => {
    if (report?.status) {
      setSelectedStatus(report.status);
    }
  }, [report?.status]);

  /**
   * Submit the status-update PATCH request.
   * On success: update report state in-place + reset form + show success banner.
   * On error: show inline error without losing form state.
   */
  async function handleStatusUpdate(e) {
    e.preventDefault();
    if (updating) return;

    setUpdateError(null);
    setUpdateSuccess(null);

    if (!selectedStatus) {
      setUpdateError('Please select a status.');
      return;
    }

    setUpdating(true);
    try {
      await apiClient.patch(`/admin/reports/${id}/status`, {
        status: selectedStatus,
        remarks: remarks.trim() || undefined,
      });

      // Re-fetch full detail to get refreshed status_history from the server
      const refreshed = await apiClient.get(`/admin/reports/${id}`);
      if (refreshed.data?.data) {
        setReport(refreshed.data.data);
        setSelectedStatus(refreshed.data.data.status);
      }

      setRemarks('');
      setUpdateSuccess(`Status updated to "${VALID_STATUSES.find(s => s.value === selectedStatus)?.label || selectedStatus}" successfully.`);
    } catch (err) {
      console.error('[ReportDetailPage] Status update failed:', err);
      setUpdateError(
        err.response?.data?.message ||
        'Failed to update status. Please try again.'
      );
    } finally {
      setUpdating(false);
    }
  }

  // Loading State
  if (loading) {
    return (
      <div className="report-detail-page fade-in">
        <div className="loading-overlay" id="report-detail-loading">
          <div className="spinner" />
          <p>Loading report #{id} details...</p>
        </div>
      </div>
    );
  }

  // Error / Not Found State
  if (error || !report) {
    return (
      <div className="report-detail-page fade-in">
        <div className="report-detail-back-bar">
          <Link to="/reports" className="btn btn-secondary btn-sm" id="btn-back-reports-error">
            ← Back to Reports
          </Link>
        </div>
        <div className="report-detail-error card" id="report-detail-error">
          <div className="report-detail-error-icon">⚠️</div>
          <h2 className="report-detail-error-title">Unable to Load Report</h2>
          <p className="report-detail-error-text">{error || 'Report not found.'}</p>
          <div className="report-detail-error-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={fetchReportDetail}
              id="btn-retry-detail"
            >
              Retry
            </button>
            <Link to="/reports" className="btn btn-secondary btn-sm">
              Return to Reports List
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const hasCoords =
    report.latitude != null &&
    report.longitude != null &&
    !isNaN(Number(report.latitude)) &&
    !isNaN(Number(report.longitude));

  const lat = hasCoords ? Number(report.latitude) : null;
  const lng = hasCoords ? Number(report.longitude) : null;
  const markerColor = STATUS_COLORS[report.status] || DEFAULT_MARKER_COLOR;

  /**
   * Step 4.10: Download photo evidence file locally.
   */
  async function handleDownloadImage() {
    if (!report?.image_url) return;
    setDownloading(true);
    setDownloadError(null);

    try {
      const response = await fetch(report.image_url);
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.statusText}`);
      }
      const blob = await response.blob();
      const extMatch = report.image_url.split('.').pop().split(/[#?]/)[0];
      const cleanExt = ['jpg', 'jpeg', 'png', 'webp'].includes(extMatch?.toLowerCase())
        ? extMatch.toLowerCase()
        : 'jpg';
      const fileName = `trafficeye-report-${report.id}-evidence.${cleanExt}`;

      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('[ReportDetailPage] Download error:', err);
      setDownloadError('Direct download failed. Opening image in new tab instead.');
      window.open(report.image_url, '_blank');
    } finally {
      setDownloading(false);
    }
  }

  /**
   * Step 4.10: Copy coordinates to clipboard with visual confirmation.
   */
  function handleCopyCoordinates() {
    if (!hasCoords) return;
    const coordsText = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(coordsText)
        .then(() => {
          setCoordsCopied(true);
          setTimeout(() => setCoordsCopied(false), 2000);
        })
        .catch(() => fallbackCopy(coordsText));
    } else {
      fallbackCopy(coordsText);
    }
  }

  function fallbackCopy(text) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.select();
    try {
      document.execCommand('copy');
      setCoordsCopied(true);
      setTimeout(() => setCoordsCopied(false), 2000);
    } catch (e) {
      console.error('[ReportDetailPage] Clipboard copy fallback failed:', e);
    }
    document.body.removeChild(textArea);
  }

  return (
    <div className="report-detail-page fade-in">
      {/* Top Navigation & Actions Bar */}
      <div className="report-detail-nav">
        <Link to="/reports" className="btn btn-secondary btn-sm" id="btn-back-reports">
          ← Back to Reports
        </Link>
        <span className="report-detail-nav-id text-muted text-sm">
          Report ID #{report.id}
        </span>
      </div>

      {/* Page Header */}
      <header className="report-detail-header card">
        <div className="report-header-left">
          <div className="report-header-title-row">
            <h1 className="report-detail-title">Report #{report.id}</h1>
            <span className={`badge badge-${report.status}`} id={`badge-status-${report.status}`}>
              <span className="badge-label">{formatStatus(report.status)}</span>
            </span>
          </div>
          <div className="report-header-subinfo">
            <span className="report-header-category-pill">
              {report.category_name || 'Uncategorized'}
            </span>
            <span className="text-muted text-sm">
              Submitted on {formatDate(report.created_at)}
            </span>
            {report.updated_at && report.updated_at !== report.created_at && (
              <span className="text-muted text-sm">
                · Updated {formatDate(report.updated_at)}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main 2-Column Content Grid */}
      <div className="report-detail-grid">
        {/* Left Column: Core Report Details, Evidence, Geolocation */}
        <div className="report-detail-col-main">
          {/* Card: Description & Overview */}
          <section className="card report-section-card" id="section-description">
            <div className="card-header">
              <h2 className="card-title">Incident Description</h2>
            </div>
            <div className="report-description-content">
              {report.description ? (
                <p className="report-description-text">{report.description}</p>
              ) : (
                <p className="report-description-empty text-muted">
                  No written description provided by the citizen.
                </p>
              )}
            </div>

            <div className="report-meta-grid">
              <div className="report-meta-item">
                <span className="report-meta-label">Category</span>
                <span className="report-meta-value font-medium">
                  {report.category_name || '—'}
                </span>
              </div>
              <div className="report-meta-item">
                <span className="report-meta-label">Current Status</span>
                <span className="report-meta-value">
                  <span className={`badge badge-${report.status}`}>
                    {formatStatus(report.status)}
                  </span>
                </span>
              </div>
              <div className="report-meta-item">
                <span className="report-meta-label">Created At</span>
                <span className="report-meta-value font-medium">
                  {formatDate(report.created_at)}
                </span>
              </div>
              <div className="report-meta-item">
                <span className="report-meta-label">Last Modified</span>
                <span className="report-meta-value font-medium">
                  {formatDate(report.updated_at)}
                </span>
              </div>
            </div>
          </section>

          {/* Card: Photo / Image Evidence */}
          <section className="card report-section-card" id="section-image">
            <div className="card-header">
              <h2 className="card-title">Photo Evidence</h2>
              {report.image_url && (
                <div className="report-photo-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleDownloadImage}
                    disabled={downloading}
                    id="btn-download-image"
                  >
                    {downloading ? 'Downloading…' : 'Download Photo ↓'}
                  </button>
                  <a
                    href={report.image_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                    id="btn-view-full-image"
                  >
                    View Full Size ↗
                  </a>
                </div>
              )}
            </div>
            {downloadError && (
              <div className="report-action-hint text-xs text-muted mb-2">
                {downloadError}
              </div>
            )}
            <div className="report-image-container">
              {report.image_url ? (
                <div className="report-image-frame">
                  <img
                    src={report.image_url}
                    alt={`Incident report #${report.id}`}
                    className="report-image-full"
                    id="report-detail-image"
                  />
                </div>
              ) : (
                <div className="report-no-image-placeholder" id="report-no-image">
                  <span className="report-no-image-icon">📷</span>
                  <span className="report-no-image-text text-muted">
                    No photographic evidence attached to this report.
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Card: Geolocation & Map */}
          <section className="card report-section-card" id="section-location">
            <div className="card-header">
              <h2 className="card-title">Location & Geotag</h2>
              {hasCoords && (
                <div className="report-location-actions">
                  <span className="report-coords-badge">
                    {lat.toFixed(6)}, {lng.toFixed(6)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyCoordinates}
                    id="btn-copy-coords"
                    title="Copy coordinates to clipboard"
                  >
                    {coordsCopied ? '✓ Copied!' : 'Copy Coordinates'}
                  </button>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                    id="btn-osm-link"
                    title="Open location on OpenStreetMap"
                  >
                    OSM ↗
                  </a>
                </div>
              )}
            </div>

            {hasCoords ? (
              <div className="report-location-body">
                <div className="report-mini-map-container" id="report-mini-map">
                  <MapContainer
                    center={[lat, lng]}
                    zoom={15}
                    scrollWheelZoom={false}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <InvalidateSizeOnMount />
                    <CircleMarker
                      center={[lat, lng]}
                      radius={10}
                      pathOptions={{
                        color: markerColor,
                        fillColor: markerColor,
                        fillOpacity: 0.8,
                        weight: 3,
                        opacity: 1,
                      }}
                    >
                      <Popup>
                        <div className="mini-map-popup">
                          <strong>Report #{report.id}</strong>
                          <p>{report.category_name}</p>
                          <p className="text-muted text-xs">
                            {lat.toFixed(5)}, {lng.toFixed(5)}
                          </p>
                        </div>
                      </Popup>
                    </CircleMarker>
                  </MapContainer>
                </div>
                <div className="report-coords-details">
                  <div className="coords-detail-item">
                    <span className="coords-label">Latitude:</span>
                    <span className="coords-value">{lat}</span>
                  </div>
                  <div className="coords-detail-item">
                    <span className="coords-label">Longitude:</span>
                    <span className="coords-value">{lng}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="report-no-location text-muted" id="report-no-location">
                <span className="report-no-loc-icon">📍</span>
                <span>No geographic coordinates recorded for this incident.</span>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Status Update Panel, Reporter Details & Status Audit Timeline */}
        <div className="report-detail-col-sidebar">
          {/* Card: Update Status (Step 4.7) */}
          <section className="card report-section-card status-update-card" id="section-status-update">
            <div className="card-header">
              <h2 className="card-title">Update Status</h2>
              <span className={`badge badge-${report.status}`}>
                {formatStatus(report.status)}
              </span>
            </div>

            {/* Success banner */}
            {updateSuccess && (
              <div className="status-update-success" id="status-update-success" role="status">
                <span>✓</span>
                <span>{updateSuccess}</span>
                <button
                  className="status-update-dismiss"
                  onClick={() => setUpdateSuccess(null)}
                  aria-label="Dismiss"
                >×</button>
              </div>
            )}

            {/* Error banner */}
            {updateError && (
              <div className="error-message" id="status-update-error" role="alert">
                <span>⚠</span>
                <span>{updateError}</span>
              </div>
            )}

            <form onSubmit={handleStatusUpdate} id="status-update-form">
              <div className="form-group" style={{ marginBottom: 'var(--space-4)' }}>
                <label className="form-label" htmlFor="select-new-status">New Status</label>
                <select
                  id="select-new-status"
                  className="form-select"
                  value={selectedStatus}
                  onChange={(e) => {
                    setSelectedStatus(e.target.value);
                    setUpdateError(null);
                    setUpdateSuccess(null);
                  }}
                  disabled={updating}
                >
                  {VALID_STATUSES.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 'var(--space-4)' }}>
                <label className="form-label" htmlFor="input-remarks">
                  Remarks <span className="text-muted" style={{ textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
                </label>
                <textarea
                  id="input-remarks"
                  className="form-textarea"
                  placeholder="Add internal notes or reason for this status change…"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  disabled={updating}
                  maxLength={500}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary w-full"
                id="btn-submit-status-update"
                disabled={updating || selectedStatus === report.status}
              >
                {updating ? (
                  <>
                    <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                    Updating…
                  </>
                ) : (
                  'Apply Status Update'
                )}
              </button>

              {selectedStatus === report.status && !updating && (
                <p className="status-update-hint text-muted text-xs">
                  Select a different status to enable the update button.
                </p>
              )}
            </form>
          </section>

          {/* Card: Reporter Information */}
          <section className="card report-section-card" id="section-reporter">
            <div className="card-header">
              <h2 className="card-title">Reporter Information</h2>
            </div>
            <div className="reporter-info-list">
              <div className="reporter-info-row">
                <span className="reporter-info-label">Name</span>
                <span className="reporter-info-value font-medium">
                  {report.reporter_name || 'Anonymous / Unspecified'}
                </span>
              </div>
              <div className="reporter-info-row">
                <span className="reporter-info-label">Email</span>
                <span className="reporter-info-value">
                  {report.reporter_email ? (
                    <a
                      href={`mailto:${report.reporter_email}`}
                      className="reporter-email-link"
                    >
                      {report.reporter_email}
                    </a>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </span>
              </div>
              <div className="reporter-info-row">
                <span className="reporter-info-label">Phone</span>
                <span className="reporter-info-value">
                  {report.reporter_phone ? (
                    <a
                      href={`tel:${report.reporter_phone}`}
                      className="reporter-phone-link"
                    >
                      {report.reporter_phone}
                    </a>
                  ) : (
                    <span className="text-muted">Not provided</span>
                  )}
                </span>
              </div>
              <div className="reporter-info-row">
                <span className="reporter-info-label">User ID</span>
                <span className="reporter-info-value text-muted">
                  #{report.user_id}
                </span>
              </div>
            </div>
          </section>

          {/* Card: Status History Timeline */}
          <section className="card report-section-card" id="section-history">
            <div className="card-header">
              <h2 className="card-title">Status History</h2>
              <span className="text-muted text-xs">
                {report.status_history?.length || 0} event
                {report.status_history?.length !== 1 ? 's' : ''}
              </span>
            </div>

            {report.status_history && report.status_history.length > 0 ? (
              <div className="timeline-container" id="report-timeline">
                {report.status_history.map((event, idx) => {
                  const eventColor =
                    STATUS_COLORS[event.status] || DEFAULT_MARKER_COLOR;
                  const isLatest = idx === report.status_history.length - 1;

                  return (
                    <div
                      key={event.id || idx}
                      className={`timeline-item ${isLatest ? 'timeline-item-latest' : ''}`}
                    >
                      <div className="timeline-marker">
                        <div
                          className="timeline-dot"
                          style={{
                            borderColor: eventColor,
                            backgroundColor: isLatest ? eventColor : 'var(--color-bg-secondary)',
                          }}
                        />
                        {idx < report.status_history.length - 1 && (
                          <div className="timeline-line" />
                        )}
                      </div>
                      <div className="timeline-content">
                        <div className="timeline-header-row">
                          <span className={`badge badge-${event.status}`}>
                            {formatStatus(event.status)}
                          </span>
                          <span className="timeline-date">
                            {formatDate(event.changed_at)}
                          </span>
                        </div>
                        <div className="timeline-actor text-sm">
                          <span className="text-muted">Changed by: </span>
                          <span className="font-medium text-primary">
                            {event.admin_name || (event.admin_id ? `Admin #${event.admin_id}` : 'System / Automated')}
                          </span>
                        </div>
                        {event.remarks && (
                          <div className="timeline-remarks">
                            <span className="timeline-remarks-quote">“</span>
                            {event.remarks}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="timeline-empty text-muted">
                <p>No status history recorded yet.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
