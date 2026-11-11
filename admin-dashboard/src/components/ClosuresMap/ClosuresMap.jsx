/**
 * TrafficEye Admin Dashboard — Road Closures Map Component
 *
 * Interactive Leaflet map supporting:
 * 1. Visualizing existing active and cleared road closures (Polylines and Polygons).
 * 2. Active closures rendered in high-visibility hazard crimson (#EF4444) with corridor halos.
 * 3. Cleared closures rendered in muted slate (#64748B).
 * 4. Interactive map-based drawing tool for administrators:
 *    - Mode 1: LineString (Affected Road Segment)
 *    - Mode 2: Polygon (Closed Zone / Perimeter)
 * 5. Live vertex placement, undo point, clear drawing, and coordinate previews.
 * 6. Ensures GeoJSON coordinates strictly use [longitude, latitude] order.
 */

import { useState, useEffect, useRef } from 'react';
import {
  MapContainer,
  TileLayer,
  Polyline,
  Polygon,
  CircleMarker,
  Popup,
  useMap,
  useMapEvents,
  LayersControl,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './ClosuresMap.css';

const DEFAULT_CENTER = [28.6139, 77.2090]; // Delhi NCR central focus
const DEFAULT_ZOOM = 12;

/**
 * Leaflet map event listener for interactive drawing.
 */
function DrawingEventHandler({ isDrawing, drawingMode, points, onAddPoint }) {
  useMapEvents({
    click(e) {
      if (!isDrawing) return;
      const { lat, lng } = e.latlng;
      // Add coordinate pair [lat, lng] for Leaflet rendering
      onAddPoint([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
    },
  });

  return null;
}

/**
 * Resizes map automatically when panel layout or drawing mode toggles.
 */
function InvalidateSizeOnMount() {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 200);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

/**
 * Auto-fits map bounds around active closures.
 */
function FitBoundsToClosures({ closures }) {
  const map = useMap();
  useEffect(() => {
    if (!closures || closures.length === 0) return;

    try {
      const latlngs = [];
      closures.forEach((c) => {
        if (!c.geometry || !c.geometry.coordinates) return;
        if (c.geometry.type === 'LineString') {
          c.geometry.coordinates.forEach(([lng, lat]) => latlngs.push([lat, lng]));
        } else if (c.geometry.type === 'Polygon' && Array.isArray(c.geometry.coordinates[0])) {
          c.geometry.coordinates[0].forEach(([lng, lat]) => latlngs.push([lat, lng]));
        }
      });

      if (latlngs.length > 0) {
        const bounds = L.latLngBounds(latlngs);
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
      }
    } catch (_) {}
  }, [closures, map]);

  return null;
}

export default function ClosuresMap({
  closures = [],
  selectedClosureId = null,
  onSelectClosure = () => {},
  onClearClosure = () => {},
  // Drawing Props
  isDrawing = false,
  drawingMode = 'LineString', // 'LineString' or 'Polygon'
  drawnPoints = [], // Array of [lat, lng]
  onAddPoint = () => {},
}) {
  // Convert drawnPoints [lat, lng] to Leaflet line / polygon format
  const currentDrawLatLngs = drawnPoints;

  return (
    <div className="closures-map-wrapper">
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        scrollWheelZoom={true}
        style={{ width: '100%', height: '100%' }}
        id="closures-leaflet-map"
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
        <DrawingEventHandler
          isDrawing={isDrawing}
          drawingMode={drawingMode}
          points={drawnPoints}
          onAddPoint={onAddPoint}
        />
        {!isDrawing && <FitBoundsToClosures closures={closures} />}

        {/* 1. Render Existing Stored Closures */}
        {closures.map((closure) => {
          const isActive = closure.is_active;
          const isSelected = closure.id === selectedClosureId;
          const geom = closure.geometry;
          if (!geom || !geom.coordinates) return null;

          const strokeColor = isActive ? '#EF4444' : '#64748B'; // Red for active, slate for cleared
          const fillColor = isActive ? '#EF4444' : '#475569';
          const weight = isSelected ? 6 : 4;

          const popupContent = (
            <div className="closure-map-popup">
              <div className="closure-popup-badge-row">
                <span className={`closure-badge ${isActive ? 'closure-badge-active' : 'closure-badge-cleared'}`}>
                  {isActive ? '⛔ ACTIVE CLOSURE' : '✓ CLEARED'}
                </span>
                <span className={`severity-tag severity-${closure.severity}`}>
                  {closure.severity?.toUpperCase()}
                </span>
              </div>
              <h4 className="closure-popup-title">{closure.road_name}</h4>
              <p className="closure-popup-reason">{closure.closure_reason}</p>
              <div className="closure-popup-meta">
                <span>Buffer: {closure.buffer_meters}m</span>
                {closure.activated_at && (
                  <span>Activated: {new Date(closure.activated_at).toLocaleDateString()}</span>
                )}
              </div>
              {isActive && (
                <button
                  className="btn btn-danger btn-sm w-full mt-2"
                  onClick={() => onClearClosure(closure)}
                >
                  Clear Road Closure
                </button>
              )}
            </div>
          );

          if (geom.type === 'LineString') {
            const positions = geom.coordinates.map(([lng, lat]) => [lat, lng]);
            return (
              <Polyline
                key={`closure-line-${closure.id}`}
                positions={positions}
                pathOptions={{
                  color: strokeColor,
                  weight,
                  opacity: isActive ? 0.95 : 0.6,
                  dashArray: isActive ? null : '6, 6',
                }}
                eventHandlers={{
                  click: () => onSelectClosure(closure),
                }}
              >
                <Popup>{popupContent}</Popup>
              </Polyline>
            );
          }

          if (geom.type === 'Polygon') {
            const positions = geom.coordinates[0]?.map(([lng, lat]) => [lat, lng]) || [];
            return (
              <Polygon
                key={`closure-poly-${closure.id}`}
                positions={positions}
                pathOptions={{
                  color: strokeColor,
                  fillColor,
                  fillOpacity: isActive ? 0.25 : 0.1,
                  weight,
                  dashArray: isActive ? null : '6, 6',
                }}
                eventHandlers={{
                  click: () => onSelectClosure(closure),
                }}
              >
                <Popup>{popupContent}</Popup>
              </Polygon>
            );
          }

          return null;
        })}

        {/* 2. Render Live Drawing In-Progress */}
        {isDrawing && currentDrawLatLngs.length > 0 && (
          <>
            {drawingMode === 'LineString' && (
              <Polyline
                positions={currentDrawLatLngs}
                pathOptions={{
                  color: '#B9F34A', // Neon Lime while drawing
                  weight: 5,
                  opacity: 0.9,
                  dashArray: '4, 8',
                }}
              />
            )}
            {drawingMode === 'Polygon' && currentDrawLatLngs.length >= 2 && (
              <Polygon
                positions={currentDrawLatLngs}
                pathOptions={{
                  color: '#B9F34A',
                  fillColor: '#B9F34A',
                  fillOpacity: 0.2,
                  weight: 4,
                  dashArray: '4, 8',
                }}
              />
            )}
            {currentDrawLatLngs.map((pt, idx) => (
              <CircleMarker
                key={`draw-vertex-${idx}`}
                center={pt}
                radius={6}
                pathOptions={{
                  color: '#101820',
                  fillColor: idx === 0 ? '#10B981' : '#B9F34A', // Green for first point
                  fillOpacity: 1,
                  weight: 2,
                }}
              >
                <Popup>
                  <div style={{ fontSize: '11px', color: '#101820', fontWeight: 'bold' }}>
                    Vertex #{idx + 1}
                    <br />
                    Lat: {pt[0]}, Lng: {pt[1]}
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </>
        )}
      </MapContainer>

      {/* Floating Drawing Tooltip / Overlay */}
      {isDrawing && (
        <div className="drawing-hud-banner">
          <div className="drawing-hud-indicator"></div>
          <span>
            {drawingMode === 'LineString'
              ? 'Click map to place road segment vertices (min 2 points)'
              : 'Click map to place closed area boundary (min 3 points)'}
          </span>
          <span className="drawing-hud-count">
            {drawnPoints.length} point{drawnPoints.length === 1 ? '' : 's'} placed
          </span>
        </div>
      )}
    </div>
  );
}

