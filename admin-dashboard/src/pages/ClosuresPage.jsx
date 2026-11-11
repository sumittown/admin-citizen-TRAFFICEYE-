/**
 * TrafficEye Admin Dashboard — Road Closure Management Page
 *
 * Implements complete Road Closure Management (Phase 4):
 * - Active and Cleared closures lists with filters and search
 * - Map visualization of all affected LineStrings and Polygons
 * - Interactive Leaflet drawing tool:
 *   - LineString (affected road segment)
 *   - Polygon (closed area / perimeter)
 *   - Live vertex placement, undo, reset
 *   - Correct GeoJSON [longitude, latitude] ordering
 *   - Strict rejection of single point coordinates
 * - Closure activation via POST /api/admin/closures
 * - Closure deactivation via PATCH /api/admin/closures/:id/clear with confirmation dialog
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import apiClient from '../api/client';
import ClosuresMap from '../components/ClosuresMap/ClosuresMap';
import './ClosuresPage.css';

export default function ClosuresPage() {
  const [closures, setClosures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Active view tab: 'active', 'cleared', 'new'
  const [activeTab, setActiveTab] = useState('active');

  // Search & filter
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');

  // Selected closure for map highlighting & detail view
  const [selectedClosure, setSelectedClosure] = useState(null);

  // Clear confirmation modal state
  const [closureToClear, setClosureToClear] = useState(null);
  const [clearing, setClearing] = useState(false);

  // Form & Drawing State for "+ New Road Closure"
  const [roadName, setRoadName] = useState('');
  const [closureReason, setClosureReason] = useState('');
  const [severity, setSeverity] = useState('critical');
  const [bufferMeters, setBufferMeters] = useState(30);
  const [linkedReportId, setLinkedReportId] = useState('');

  // Drawing mode: 'LineString' or 'Polygon'
  const [drawingMode, setDrawingMode] = useState('LineString');
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawnPoints, setDrawnPoints] = useState([]); // Array of [lat, lng]
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /**
   * Fetch all closures with admin audit history from GET /api/admin/closures.
   */
  const fetchClosures = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const res = await apiClient.get('/admin/closures');
      setClosures(res.data.data || []);
    } catch (err) {
      if (!err.response) {
        setError('Unable to reach server. Please check your connection.');
      } else if (err.response.status === 401) {
        setError('Session expired. Redirecting to login...');
      } else if (err.response.status === 403) {
        setError('Access denied. Administrator privileges required.');
      } else {
        setError(err.response?.data?.message || 'Failed to load road closures.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClosures();
  }, [fetchClosures]);

  // Separate active vs cleared closures
  const activeClosures = useMemo(() => closures.filter((c) => c.is_active), [closures]);
  const clearedClosures = useMemo(() => closures.filter((c) => !c.is_active), [closures]);

  // Filtered list based on active tab and filters
  const displayedClosures = useMemo(() => {
    const list = activeTab === 'active' ? activeClosures : clearedClosures;
    return list.filter((c) => {
      const matchesSearch =
        c.road_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.closure_reason.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesSeverity = severityFilter === 'all' || c.severity === severityFilter;
      return matchesSearch && matchesSeverity;
    });
  }, [activeTab, activeClosures, clearedClosures, searchTerm, severityFilter]);

  /**
   * Map drawing callbacks
   */
  const handleAddPoint = (latlng) => {
    setDrawnPoints((prev) => [...prev, latlng]);
    setFormError('');
  };

  const handleUndoPoint = () => {
    setDrawnPoints((prev) => prev.slice(0, -1));
  };

  const handleResetDrawing = () => {
    setDrawnPoints([]);
    setFormError('');
  };

  /**
   * Submit new road closure to POST /api/admin/closures
   */
  const handleCreateClosure = async (e) => {
    e.preventDefault();
    setFormError('');
    setSuccessMessage('');

    if (!roadName.trim()) {
      setFormError('Please provide the affected road name.');
      return;
    }

    if (!closureReason.trim()) {
      setFormError('Please enter a clear explanation for this closure.');
      return;
    }

    if (drawingMode === 'LineString' && drawnPoints.length < 2) {
      setFormError('LineString requires at least 2 points along the road segment.');
      return;
    }

    if (drawingMode === 'Polygon' && drawnPoints.length < 3) {
      setFormError('Polygon requires at least 3 perimeter points.');
      return;
    }

    // Convert drawn points [lat, lng] into GeoJSON [longitude, latitude]
    let coordinates;
    if (drawingMode === 'LineString') {
      coordinates = drawnPoints.map(([lat, lng]) => [lng, lat]);
    } else {
      // Polygon: close the ring by repeating the first coordinate at the end
      const ring = drawnPoints.map(([lat, lng]) => [lng, lat]);
      ring.push([drawnPoints[0][1], drawnPoints[0][0]]);
      coordinates = [ring];
    }

    const payload = {
      road_name: roadName.trim(),
      closure_reason: closureReason.trim(),
      severity,
      buffer_meters: parseInt(bufferMeters, 10) || 30,
      report_id: linkedReportId ? parseInt(linkedReportId, 10) : null,
      geometry: {
        type: drawingMode,
        coordinates,
      },
    };

    setSubmitting(true);
    try {
      const res = await apiClient.post('/admin/closures', payload);
      setSuccessMessage(`Road closure on "${roadName}" activated successfully!`);
      // Reset form
      setRoadName('');
      setClosureReason('');
      setDrawnPoints([]);
      setIsDrawing(false);
      setActiveTab('active');
      fetchClosures();
    } catch (err) {
      setFormError(
        err.response?.data?.message || 'Failed to activate road closure. Please check inputs.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Clear closure action via PATCH /api/admin/closures/:id/clear
   */
  const handleConfirmClear = async () => {
    if (!closureToClear) return;
    setClearing(true);

    try {
      await apiClient.patch(`/admin/closures/${closureToClear.id}/clear`);
      setSuccessMessage(`Road closure on "${closureToClear.road_name}" marked cleared and inactive.`);
      setClosureToClear(null);
      fetchClosures();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to clear road closure.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="closures-page">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Road Closure Management</h1>
          <p className="page-subtitle">
            Authoritative municipal road closures, segment blocks, and smart detour controls.
          </p>
        </div>
        <div className="header-actions">
          {activeTab !== 'new' ? (
            <button
              className="btn btn-primary"
              onClick={() => {
                setActiveTab('new');
                setIsDrawing(true);
              }}
              id="btn-create-closure"
            >
              + Activate Road Closure
            </button>
          ) : (
            <button
              className="btn btn-secondary"
              onClick={() => {
                setActiveTab('active');
                setIsDrawing(false);
              }}
            >
              Back to Closures List
            </button>
          )}
        </div>
      </div>

      {/* Global Alerts */}
      {successMessage && (
        <div className="alert alert-success" style={{ marginBottom: 'var(--space-4)' }}>
          <span>✓ {successMessage}</span>
          <button className="btn-close" onClick={() => setSuccessMessage('')}>
            ✕
          </button>
        </div>
      )}
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 'var(--space-4)' }}>
          <span>⚠️ {error}</span>
          <button className="btn-close" onClick={() => setError('')}>
            ✕
          </button>
        </div>
      )}

      {/* Two-Column Master Layout */}
      <div className="closures-layout">
        {/* Left Column: List or Form */}
        <div className="closures-control-panel">
          {/* Navigation Tabs */}
          <div className="closures-tabs">
            <button
              className={`closure-tab ${activeTab === 'active' ? 'closure-tab-active' : ''}`}
              onClick={() => {
                setActiveTab('active');
                setIsDrawing(false);
              }}
              id="tab-active-closures"
            >
              Active Closures
              <span className="closure-tab-count count-active">{activeClosures.length}</span>
            </button>
            <button
              className={`closure-tab ${activeTab === 'cleared' ? 'closure-tab-active' : ''}`}
              onClick={() => {
                setActiveTab('cleared');
                setIsDrawing(false);
              }}
              id="tab-cleared-closures"
            >
              Cleared History
              <span className="closure-tab-count count-cleared">{clearedClosures.length}</span>
            </button>
            <button
              className={`closure-tab ${activeTab === 'new' ? 'closure-tab-active' : ''}`}
              onClick={() => {
                setActiveTab('new');
                setIsDrawing(true);
              }}
              id="tab-new-closure"
            >
              + Draw & Activate
            </button>
          </div>

          {activeTab !== 'new' ? (
            /* --- List View Mode --- */
            <div className="closures-list-view">
              {/* Filter / Search Bar */}
              <div className="closures-filter-bar">
                <input
                  type="text"
                  placeholder="Search road name or reason..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="form-input form-input-sm"
                  id="closure-search-input"
                />
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="form-select form-select-sm"
                  id="closure-severity-filter"
                >
                  <option value="all">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="major">Major</option>
                  <option value="moderate">Moderate</option>
                </select>
              </div>

              {/* Closures Cards / Feed */}
              {loading ? (
                <div className="closures-empty-state">Loading road closures...</div>
              ) : displayedClosures.length === 0 ? (
                <div className="closures-empty-state">
                  No {activeTab === 'active' ? 'active' : 'cleared'} road closures found.
                </div>
              ) : (
                <div className="closures-feed">
                  {displayedClosures.map((closure) => {
                    const isSelected = selectedClosure?.id === closure.id;
                    return (
                      <div
                        key={closure.id}
                        className={`closure-card ${isSelected ? 'closure-card-selected' : ''}`}
                        onClick={() => setSelectedClosure(closure)}
                        id={`closure-card-${closure.id}`}
                      >
                        <div className="closure-card-header">
                          <span
                            className={`badge ${
                              closure.is_active ? 'badge-danger' : 'badge-neutral'
                            }`}
                          >
                            {closure.is_active ? '⛔ ACTIVE' : '✓ CLEARED'}
                          </span>
                          <span className={`severity-tag severity-${closure.severity}`}>
                            {closure.severity?.toUpperCase()}
                          </span>
                        </div>

                        <h3 className="closure-card-title">{closure.road_name}</h3>
                        <p className="closure-card-reason">{closure.closure_reason}</p>

                        <div className="closure-card-meta">
                          <span>Corridor: {closure.buffer_meters}m</span>
                          <span>
                            Activated:{' '}
                            {closure.activated_at
                              ? new Date(closure.activated_at).toLocaleDateString()
                              : 'N/A'}
                          </span>
                        </div>

                        {closure.creator_name && (
                          <div className="closure-card-audit">
                            Activated by: <strong>{closure.creator_name}</strong>
                          </div>
                        )}
                        {closure.cleared_at && (
                          <div className="closure-card-audit">
                            Cleared:{' '}
                            {new Date(closure.cleared_at).toLocaleDateString()}{' '}
                            {closure.clearer_name && `by ${closure.clearer_name}`}
                          </div>
                        )}

                        <div className="closure-card-actions">
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedClosure(closure);
                            }}
                          >
                            Focus Map
                          </button>
                          {closure.is_active && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setClosureToClear(closure);
                              }}
                              id={`btn-clear-${closure.id}`}
                            >
                              Clear Closure
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* --- Creation & Drawing Mode --- */
            <form onSubmit={handleCreateClosure} className="closure-form">
              <h2 className="form-section-title">Define Road Closure</h2>

              {formError && <div className="alert alert-danger mb-3">{formError}</div>}

              {/* Road Name */}
              <div className="form-group">
                <label className="form-label" htmlFor="road-name-input">
                  Affected Road / Segment Name *
                </label>
                <input
                  id="road-name-input"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Ring Road Flyover Eastbound"
                  value={roadName}
                  onChange={(e) => setRoadName(e.target.value)}
                  required
                />
              </div>

              {/* Closure Reason */}
              <div className="form-group">
                <label className="form-label" htmlFor="closure-reason-input">
                  Official Closure Reason *
                </label>
                <textarea
                  id="closure-reason-input"
                  className="form-textarea"
                  rows="3"
                  placeholder="Explain hazard or structural cause (e.g. Bridge joint failure, 4ft waterlogging)..."
                  value={closureReason}
                  onChange={(e) => setClosureReason(e.target.value)}
                  required
                />
              </div>

              {/* Severity & Buffer Grid */}
              <div className="form-row-grid">
                <div className="form-group">
                  <label className="form-label">Severity Level</label>
                  <select
                    className="form-select"
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                  >
                    <option value="critical">Critical (Impassable / Total Block)</option>
                    <option value="major">Major (Heavy obstruction)</option>
                    <option value="moderate">Moderate (Local restriction)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Safety Buffer (Metres)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="5"
                    max="500"
                    value={bufferMeters}
                    onChange={(e) => setBufferMeters(e.target.value)}
                  />
                </div>
              </div>

              {/* Linked Report ID */}
              <div className="form-group">
                <label className="form-label">Linked Incident Report ID (Optional)</label>
                <input
                  type="number"
                  className="form-input"
                  placeholder="e.g. 142 (connects to citizen report)"
                  value={linkedReportId}
                  onChange={(e) => setLinkedReportId(e.target.value)}
                />
              </div>

              {/* Drawing Tools Section */}
              <div className="drawing-control-box">
                <div className="drawing-mode-toggle">
                  <label className="form-label mb-0">Drawing Geometry:</label>
                  <div className="btn-group">
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        drawingMode === 'LineString' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => {
                        setDrawingMode('LineString');
                        setDrawnPoints([]);
                      }}
                      id="btn-mode-linestring"
                    >
                      🛣️ LineString (Road Segment)
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        drawingMode === 'Polygon' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => {
                        setDrawingMode('Polygon');
                        setDrawnPoints([]);
                      }}
                      id="btn-mode-polygon"
                    >
                      🛑 Polygon (Zone)
                    </button>
                  </div>
                </div>

                <div className="drawing-actions-row">
                  <span className="drawing-status-pill">
                    {drawnPoints.length === 0
                      ? 'Click on map to start'
                      : `${drawnPoints.length} vertices placed`}
                  </span>
                  <div className="drawing-buttons">
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={handleUndoPoint}
                      disabled={drawnPoints.length === 0}
                    >
                      Undo Point
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={handleResetDrawing}
                      disabled={drawnPoints.length === 0}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Live Coordinates Inspection */}
                {drawnPoints.length > 0 && (
                  <div className="coordinates-preview-box">
                    <div className="coordinates-preview-label">
                      GeoJSON [Longitude, Latitude] Coordinates:
                    </div>
                    <code>
                      {drawingMode === 'LineString'
                        ? JSON.stringify(drawnPoints.map(([lat, lng]) => [lng, lat]))
                        : JSON.stringify([
                            [
                              ...drawnPoints.map(([lat, lng]) => [lng, lat]),
                              [drawnPoints[0][1], drawnPoints[0][0]],
                            ],
                          ])}
                    </code>
                  </div>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="form-submit-row">
                <button
                  type="submit"
                  className="btn btn-danger w-full"
                  disabled={submitting || drawnPoints.length < (drawingMode === 'LineString' ? 2 : 3)}
                  id="btn-submit-closure"
                >
                  {submitting ? 'Activating Closure...' : '⛔ Activate Road Closure'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right Column: Full-height Interactive Closures Map */}
        <div className="closures-map-panel">
          <ClosuresMap
            closures={closures}
            selectedClosureId={selectedClosure?.id}
            onSelectClosure={(c) => setSelectedClosure(c)}
            onClearClosure={(c) => setClosureToClear(c)}
            isDrawing={activeTab === 'new'}
            drawingMode={drawingMode}
            drawnPoints={drawnPoints}
            onAddPoint={handleAddPoint}
          />
        </div>
      </div>

      {/* Confirmation Modal for Clearing Closure */}
      {closureToClear && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '450px' }}>
            <div className="modal-header">
              <h3 className="modal-title">Clear Road Closure?</h3>
              <button className="btn-close" onClick={() => setClosureToClear(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p>
                Are you sure you want to clear the closure on{' '}
                <strong style={{ color: '#EF4444' }}>{closureToClear.road_name}</strong>?
              </p>
              <p className="text-secondary text-sm">
                Once cleared, the closure will be deactivated. Smart navigation routing will resume
                directing vehicles through this road segment.
              </p>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                onClick={() => setClosureToClear(null)}
                disabled={clearing}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={handleConfirmClear}
                disabled={clearing}
                id="modal-confirm-clear"
              >
                {clearing ? 'Clearing...' : 'Confirm Clear Closure'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

