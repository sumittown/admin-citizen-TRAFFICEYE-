/**
 * TrafficEye Admin Dashboard — Reports Map Component
 *
 * Interactive Leaflet map that renders markers for reports with valid coordinates.
 * Uses React-Leaflet v5 with OpenStreetMap tiles.
 *
 * Features:
 *   - Color-coded CircleMarkers by report status
 *   - Auto-fits bounds around all valid markers
 *   - Informational popups with report details
 *   - Legend for status colors
 *   - Handles empty/no-coordinate states
 *
 * Props:
 *   @param {Array} reports - Report objects from GET /api/admin/reports
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap, LayersControl } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './ReportsMap.css';

/**
 * Status → color mapping (matches the design system CSS variables).
 * Using raw HSL values since Leaflet markers accept CSS color strings.
 */
const STATUS_COLORS = {
  pending:      'hsl(45, 90%, 55%)',   // Amber yellow
  under_review: 'hsl(210, 75%, 55%)',  // Blue
  in_progress:  'hsl(270, 60%, 60%)',  // Purple
  resolved:     'hsl(155, 65%, 45%)',  // Emerald green
  rejected:     'hsl(0, 70%, 55%)',    // Red
};

/** Fallback color for unknown statuses */
const DEFAULT_MARKER_COLOR = 'hsl(215, 14%, 62%)';

/** Default map center — geographic center of India (fallback) */
const DEFAULT_CENTER = [20.5937, 78.9629];
const DEFAULT_ZOOM = 5;
const SINGLE_REPORT_ZOOM = 14;

/**
 * Custom in-map locate control button.
 * Triggers HTML5 Geolocation and centers map on user location.
 */
function LocateControl({ onLocateError, onLocateSuccess }) {
  const map = useMap();
  const [locating, setLocating] = useState(false);

  const handleLocate = () => {
    if (!navigator.geolocation) {
      onLocateError('Geolocation is not supported by your browser.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        map.flyTo([latitude, longitude], 15, { duration: 1.2 });
        onLocateSuccess([latitude, longitude]);
      },
      (err) => {
        setLocating(false);
        let msg = 'Unable to detect your location.';
        if (err.code === 1) {
          msg = 'Location permission denied. Please allow location access in your browser.';
        } else if (err.code === 2) {
          msg = 'Location position is currently unavailable.';
        } else if (err.code === 3) {
          msg = 'Location request timed out. Please try again.';
        }
        onLocateError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  return (
    <div className="leaflet-top leaflet-left locate-control-wrapper">
      <div className="leaflet-bar leaflet-control">
        <button
          type="button"
          onClick={handleLocate}
          title="Locate my position"
          aria-label="Locate my position"
          className="locate-control-btn"
          disabled={locating}
        >
          {locating ? '⌛' : '📍'}
        </button>
      </div>
    </div>
  );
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
 * Checks if a report has valid latitude and longitude values.
 */
function hasValidCoords(report) {
  const lat = Number(report.latitude);
  const lng = Number(report.longitude);
  return (
    report.latitude != null &&
    report.longitude != null &&
    !isNaN(lat) &&
    !isNaN(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180
  );
}

/**
 * Calls map.invalidateSize() once after mount so Leaflet correctly
 * re-calculates its tile viewport when rendered inside an animated or
 * lazily-sized CSS container (e.g. the fade-in shell in the app layout).
 * Must be a direct child of MapContainer to access useMap().
 */
function InvalidateSizeOnMount() {
  const map = useMap();

  useEffect(() => {
    // Give the browser one animation frame to finish layout, then tell
    // Leaflet to re-measure its container and reload the correct tile set.
    const id = requestAnimationFrame(() => {
      map.invalidateSize();
    });
    return () => cancelAnimationFrame(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

/**
 * Inner component that adjusts the map bounds when geoReports change.
 * Uses useMap() which must be a child of MapContainer.
 * Responds to actual changes in the IDs and coordinates of geolocated reports,
 * while preserving the user's manual pan/zoom when the report set is unchanged.
 */
function FitBounds({ geoReports, geoKey }) {
  const map = useMap();
  const prevGeoKey = useRef('');

  useEffect(() => {
    // Handle empty report set safely
    if (!geoKey || geoReports.length === 0) return;

    // Preserve user's manual pan/zoom if report set (IDs and coordinates) has not changed
    if (prevGeoKey.current === geoKey) return;
    prevGeoKey.current = geoKey;

    if (geoReports.length === 1) {
      const r = geoReports[0];
      map.setView([Number(r.latitude), Number(r.longitude)], SINGLE_REPORT_ZOOM);
    } else {
      const bounds = L.latLngBounds(
        geoReports.map((r) => [Number(r.latitude), Number(r.longitude)])
      );
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    }
  }, [geoReports, geoKey, map]);

  return null;
}


export default function ReportsMap({ reports }) {
  const [userLocation, setUserLocation] = useState(null);
  const [locateError, setLocateError] = useState('');

  /** Filter to reports with valid coordinates */
  const geoReports = useMemo(
    () => (reports || []).filter(hasValidCoords),
    [reports]
  );

  /** Active incidents count based on documented active-status rules (pending, under_review, in_progress) */
  const activeCount = useMemo(
    () =>
      geoReports.filter(
        (r) =>
          r.status === 'pending' ||
          r.status === 'under_review' ||
          r.status === 'in_progress'
      ).length,
    [geoReports]
  );

  /** Unique signature of geolocated reports (IDs and coordinates) for FitBounds */
  const geoKey = useMemo(
    () => geoReports.map((r) => `${r.id}:${r.latitude}:${r.longitude}`).join('|'),
    [geoReports]
  );

  /** Determine initial center */
  const center = useMemo(() => {
    if (geoReports.length === 0) return DEFAULT_CENTER;
    if (geoReports.length === 1) {
      return [Number(geoReports[0].latitude), Number(geoReports[0].longitude)];
    }
    // Average center as starting point (FitBounds will refine)
    const avgLat = geoReports.reduce((s, r) => s + Number(r.latitude), 0) / geoReports.length;
    const avgLng = geoReports.reduce((s, r) => s + Number(r.longitude), 0) / geoReports.length;
    return [avgLat, avgLng];
  }, [geoReports]);

  const initialZoom = geoReports.length === 1 ? SINGLE_REPORT_ZOOM : DEFAULT_ZOOM;

  // Count of reports without coords
  const missingCoordsCount = (reports || []).length - geoReports.length;

  return (
    <div className="reports-map-wrapper">
      {/* Locate Error Message Banner */}
      {locateError && (
        <div className="locate-error-banner" role="alert">
          <span>⚠️ {locateError}</span>
          <button
            type="button"
            className="locate-error-close"
            onClick={() => setLocateError('')}
            aria-label="Dismiss error"
          >
            &times;
          </button>
        </div>
      )}

      {/* Info bar */}
      <div className="reports-map-info">
        <span>
          <span className="reports-map-count">{activeCount}</span>
          {' '}active incident{activeCount !== 1 ? 's' : ''}
          {' · '}
          <span className="reports-map-count">{geoReports.length}</span>
          {' '}geolocated on map
          {missingCoordsCount > 0 && (
            <span className="text-muted">
              {' · '}{missingCoordsCount} without location data
            </span>
          )}
        </span>
      </div>

      {/* Map */}
      {geoReports.length === 0 ? (
        /* No reports with valid coordinates — show map with empty message overlay */
        <div className="reports-map-container" style={{ position: 'relative' }}>
          <MapContainer
            center={DEFAULT_CENTER}
            zoom={DEFAULT_ZOOM}
            scrollWheelZoom={true}
            style={{ width: '100%', height: '100%' }}
            id="reports-leaflet-map"
          >
            <LayersControl position="topright">
              <LayersControl.BaseLayer checked name="Dark Mode (Streets)">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  className="trafficeye-dark-tiles"
                  maxZoom={19}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="OpenStreetMap Standard">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maxZoom={19}
                />
              </LayersControl.BaseLayer>
            </LayersControl>
            <InvalidateSizeOnMount />
            <LocateControl
              onLocateError={(msg) => setLocateError(msg)}
              onLocateSuccess={(coords) => {
                setUserLocation(coords);
                setLocateError('');
              }}
            />
          </MapContainer>
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 1000,
              background: 'var(--color-bg-secondary)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-4) var(--space-6)',
              color: 'var(--color-text-secondary)',
              fontSize: 'var(--font-size-base)',
              fontWeight: 'var(--font-weight-medium)',
              pointerEvents: 'none',
              textAlign: 'center',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            No reports with valid locations found.
          </div>
        </div>
      ) : (
        <div className="reports-map-container">
          <MapContainer
            center={center}
            zoom={initialZoom}
            scrollWheelZoom={true}
            style={{ width: '100%', height: '100%' }}
            id="reports-leaflet-map"
          >
            <LayersControl position="topright">
              <LayersControl.BaseLayer checked name="Dark Mode (Streets)">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  className="trafficeye-dark-tiles"
                  maxZoom={19}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="OpenStreetMap Standard">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maxZoom={19}
                />
              </LayersControl.BaseLayer>
            </LayersControl>
            <InvalidateSizeOnMount />
            <FitBounds geoReports={geoReports} geoKey={geoKey} />
            <LocateControl
              onLocateError={(msg) => setLocateError(msg)}
              onLocateSuccess={(coords) => {
                setUserLocation(coords);
                setLocateError('');
              }}
            />

            {/* User GPS location marker */}
            {userLocation && (
              <CircleMarker
                center={userLocation}
                radius={9}
                pathOptions={{
                  color: '#B9F34A',
                  fillColor: '#B9F34A',
                  fillOpacity: 0.9,
                  weight: 3,
                }}
              >
                <Popup>
                  <div style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>
                    📍 Your Current Location
                  </div>
                </Popup>
              </CircleMarker>
            )}

            {geoReports.map((report) => {
              const lat = Number(report.latitude);
              const lng = Number(report.longitude);
              const color = STATUS_COLORS[report.status] || DEFAULT_MARKER_COLOR;

              return (
                <CircleMarker
                  key={report.id}
                  center={[lat, lng]}
                  radius={8}
                  pathOptions={{
                    color: color,
                    fillColor: color,
                    fillOpacity: 0.7,
                    weight: 2,
                    opacity: 0.9,
                  }}
                >
                  <Popup>
                    <div className="map-popup-id">Report #{report.id}</div>
                    <div className="map-popup-row">
                      <span className="map-popup-label">Category</span>
                      <span className="map-popup-value">{report.category_name || '—'}</span>
                    </div>
                    <div className="map-popup-row">
                      <span className="map-popup-label">Status</span>
                      <span className="map-popup-value">
                        <span
                          style={{
                            display: 'inline-block',
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: color,
                            marginRight: 6,
                          }}
                        />
                        {formatStatus(report.status)}
                      </span>
                    </div>
                    <div className="map-popup-row">
                      <span className="map-popup-label">Location</span>
                      <span className="map-popup-value">
                        {lat.toFixed(4)}, {lng.toFixed(4)}
                      </span>
                    </div>
                    {report.description && (
                      <div className="map-popup-desc" title={report.description}>
                        {report.description}
                      </div>
                    )}
                    <Link to={`/reports/${report.id}`} className="map-popup-link">
                      View Details &rarr;
                    </Link>
                  </Popup>
                </CircleMarker>
              );
            })}
          </MapContainer>
        </div>
      )}

      {/* Legend */}
      <div className="reports-map-legend">
        <span style={{ fontWeight: 500, marginRight: 4 }}>Status:</span>
        {Object.entries(STATUS_COLORS).map(([status]) => (
          <span className="legend-item" key={status}>
            <span className={`legend-dot legend-dot-${status}`} />
            <span>{formatStatus(status)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
