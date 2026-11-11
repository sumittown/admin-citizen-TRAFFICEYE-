/**
 * TrafficEye Backend - Road Closures Service
 *
 * Database access layer for administrative road closures and corridor exclusions.
 * Leverages PostGIS spatial geometry operations (ST_Intersects, ST_DWithin, ST_Distance).
 *
 * Enforces strict geometry validation:
 * - Only valid LineString, Polygon, MultiLineString, or MultiPolygon geometries
 *   with SRID 4326 are accepted.
 * - Single point coordinates are rejected as road closures; closures represent
 *   an entire affected road segment or polygon area confirmed by administrators.
 * - All buffer calculations use PostGIS geography casts for accurate meter-based distance.
 */

const pool = require('../db/pool');

const VALID_SEVERITIES = ['moderate', 'major', 'critical'];
const ALLOWED_GEOM_TYPES = ['LineString', 'Polygon', 'MultiLineString', 'MultiPolygon'];

/**
 * Validates GeoJSON geometry structure for road closures.
 *
 * @param {Object} geom - GeoJSON geometry object
 * @throws {Error} if geometry is invalid or unsupported
 */
function validateClosureGeometry(geom) {
  if (!geom || typeof geom !== 'object') {
    throw new Error('Geometry must be a valid GeoJSON object with type and coordinates.');
  }

  if (!ALLOWED_GEOM_TYPES.includes(geom.type)) {
    throw new Error(
      `Invalid geometry type "${geom.type}". Road closures must be defined as LineString, Polygon, MultiLineString, or MultiPolygon. Single points are not permitted as road closures.`
    );
  }

  if (!Array.isArray(geom.coordinates)) {
    throw new Error('Geometry coordinates must be an array.');
  }

  if (geom.type === 'LineString') {
    if (geom.coordinates.length < 2) {
      throw new Error('LineString geometry must contain at least 2 coordinate pairs.');
    }
    for (const pt of geom.coordinates) {
      validateCoordinatePair(pt);
    }
  } else if (geom.type === 'Polygon') {
    if (geom.coordinates.length < 1 || !Array.isArray(geom.coordinates[0])) {
      throw new Error('Polygon geometry must contain at least one linear ring.');
    }
    const ring = geom.coordinates[0];
    if (ring.length < 4) {
      throw new Error('Polygon exterior ring must contain at least 4 coordinate pairs.');
    }
    for (const pt of ring) {
      validateCoordinatePair(pt);
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      throw new Error('Polygon ring must be closed (first and last coordinates must be identical).');
    }
  } else if (geom.type === 'MultiLineString') {
    if (geom.coordinates.length < 1) {
      throw new Error('MultiLineString must contain at least one line coordinate array.');
    }
    for (const line of geom.coordinates) {
      if (!Array.isArray(line) || line.length < 2) {
        throw new Error('Each line in MultiLineString must contain at least 2 coordinate pairs.');
      }
      for (const pt of line) {
        validateCoordinatePair(pt);
      }
    }
  } else if (geom.type === 'MultiPolygon') {
    if (geom.coordinates.length < 1) {
      throw new Error('MultiPolygon must contain at least one polygon.');
    }
    for (const poly of geom.coordinates) {
      if (!Array.isArray(poly) || poly.length < 1 || !Array.isArray(poly[0]) || poly[0].length < 4) {
        throw new Error('Each polygon in MultiPolygon must contain a valid closed exterior ring.');
      }
    }
  }
}

function validateCoordinatePair(pt) {
  if (!Array.isArray(pt) || pt.length < 2) {
    throw new Error('Each coordinate must be an array of [longitude, latitude].');
  }
  const [lng, lat] = pt;
  if (typeof lng !== 'number' || typeof lat !== 'number' || Number.isNaN(lng) || Number.isNaN(lat)) {
    throw new Error('Coordinates must be valid numbers.');
  }
  if (lng < -180 || lng > 180) {
    throw new Error(`Longitude ${lng} is out of bounds (-180 to 180).`);
  }
  if (lat < -90 || lat > 90) {
    throw new Error(`Latitude ${lat} is out of bounds (-90 to 90).`);
  }
}

/**
 * Create an authoritative road closure record (Admin only).
 *
 * @param {Object} data
 * @param {number|null} [data.report_id] - Optional linked citizen report ID
 * @param {string} data.road_name - Name of closed road / segment
 * @param {string} data.closure_reason - Explanation of closure
 * @param {string} [data.severity='major'] - 'moderate' | 'major' | 'critical'
 * @param {Object} data.geometry - GeoJSON LineString, Polygon, MultiLineString, or MultiPolygon
 * @param {number} [data.buffer_meters=30] - Safety corridor in meters (5 to 500)
 * @param {number} data.created_by - Administrator user ID
 * @returns {Promise<Object>} Created closure record
 */
async function createClosure({
  report_id = null,
  road_name,
  closure_reason,
  severity = 'major',
  geometry,
  buffer_meters = 30,
  created_by,
}) {
  if (!road_name || typeof road_name !== 'string' || road_name.trim().length === 0) {
    throw new Error('Road name is required.');
  }

  if (!closure_reason || typeof closure_reason !== 'string' || closure_reason.trim().length === 0) {
    throw new Error('Closure reason is required.');
  }

  if (!VALID_SEVERITIES.includes(severity)) {
    throw new Error(`Invalid severity "${severity}". Allowed: ${VALID_SEVERITIES.join(', ')}.`);
  }

  const buffer = parseInt(buffer_meters, 10);
  if (Number.isNaN(buffer) || buffer < 5 || buffer > 500) {
    throw new Error('buffer_meters must be an integer between 5 and 500 meters.');
  }

  // Validate geometry before passing to SQL
  validateClosureGeometry(geometry);

  const geojsonStr = JSON.stringify(geometry);

  const query = `
    INSERT INTO road_closures (
      report_id, road_name, closure_reason, severity,
      affected_geometry, buffer_meters, created_by, is_active
    )
    VALUES (
      $1, $2, $3, $4,
      ST_SetSRID(ST_GeomFromGeoJSON($5), 4326), $6, $7, true
    )
    RETURNING id, report_id, road_name, closure_reason, severity, is_active,
              buffer_meters, created_by, activated_at, cleared_at,
              ST_AsGeoJSON(affected_geometry) as geometry_geojson,
              created_at, updated_at
  `;

  const values = [
    report_id || null,
    road_name.trim(),
    closure_reason.trim(),
    severity,
    geojsonStr,
    buffer,
    created_by,
  ];

  const result = await pool.query(query, values);
  const row = result.rows[0];
  return {
    ...row,
    geometry: JSON.parse(row.geometry_geojson),
  };
}

/**
 * Retrieve public active road closures.
 * Excludes administrator-only tracking columns for privacy.
 *
 * @returns {Promise<Array<Object>>}
 */
async function getPublicActiveClosures() {
  const query = `
    SELECT c.id, c.report_id, c.road_name, c.closure_reason, c.severity,
           c.is_active, c.buffer_meters, c.activated_at,
           ST_AsGeoJSON(c.affected_geometry) as geometry_geojson
    FROM road_closures c
    WHERE c.is_active = true
    ORDER BY c.activated_at DESC
  `;
  const result = await pool.query(query);
  return result.rows.map((row) => ({
    id: row.id,
    reportId: row.report_id,
    roadName: row.road_name,
    reason: row.closure_reason,
    severity: row.severity,
    isActive: row.is_active,
    bufferMeters: row.buffer_meters,
    activatedAt: row.activated_at,
    geometry: JSON.parse(row.geometry_geojson),
  }));
}

/**
 * Retrieve all closures with administrative audit info (Admin only).
 *
 * @param {Object} [filter]
 * @param {boolean|null} [filter.isActive]
 * @returns {Promise<Array<Object>>}
 */
async function getAdminClosures(filter = {}) {
  let query = `
    SELECT c.id, c.report_id, c.road_name, c.closure_reason, c.severity,
           c.is_active, c.buffer_meters, c.created_by, u1.name as creator_name,
           c.activated_at, c.cleared_at, c.cleared_by, u2.name as clearer_name,
           ST_AsGeoJSON(c.affected_geometry) as geometry_geojson,
           c.created_at, c.updated_at
    FROM road_closures c
    LEFT JOIN users u1 ON c.created_by = u1.id
    LEFT JOIN users u2 ON c.cleared_by = u2.id
  `;

  const values = [];
  if (filter.isActive !== undefined) {
    values.push(filter.isActive);
    query += ` WHERE c.is_active = $1`;
  }
  query += ` ORDER BY c.activated_at DESC`;

  const result = await pool.query(query, values);
  return result.rows.map((row) => ({
    ...row,
    geometry: JSON.parse(row.geometry_geojson),
  }));
}

/**
 * Retrieve detailed closure by ID.
 *
 * @param {number} id
 * @returns {Promise<Object|null>}
 */
async function getClosureById(id) {
  const query = `
    SELECT c.id, c.report_id, c.road_name, c.closure_reason, c.severity,
           c.is_active, c.buffer_meters, c.created_by, u1.name as creator_name,
           c.activated_at, c.cleared_at, c.cleared_by, u2.name as clearer_name,
           ST_AsGeoJSON(c.affected_geometry) as geometry_geojson,
           c.created_at, c.updated_at
    FROM road_closures c
    LEFT JOIN users u1 ON c.created_by = u1.id
    LEFT JOIN users u2 ON c.cleared_by = u2.id
    WHERE c.id = $1
  `;
  const result = await pool.query(query, [id]);
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  return {
    ...row,
    geometry: JSON.parse(row.geometry_geojson),
  };
}

/**
 * Clear/deactivate an active road closure (Admin only).
 *
 * @param {number} id - Closure ID
 * @param {number} clearedBy - Admin user ID
 * @returns {Promise<Object|null>} Updated closure
 */
async function clearClosure(id, clearedBy) {
  const query = `
    UPDATE road_closures
    SET is_active = false,
        cleared_at = CURRENT_TIMESTAMP,
        cleared_by = $2,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = $1 AND is_active = true
    RETURNING id, road_name, closure_reason, severity, is_active,
              activated_at, cleared_at, cleared_by
  `;
  const result = await pool.query(query, [id, clearedBy]);
  return result.rows[0] || null;
}

/**
 * Detect all active road closures that intersect or touch a route LineString.
 * Uses PostGIS ST_DWithin and ST_Distance on geography casts for accurate meter-based distance.
 *
 * @param {Array<number[]>} routeCoordinates - Array of [lng, lat] coordinates
 * @param {number} [extraToleranceMeters=0] - Additional tolerance beyond each closure's buffer_meters
 * @returns {Promise<Array<Object>>} Intersecting closures
 */
async function findIntersectingClosures(routeCoordinates, extraToleranceMeters = 0) {
  if (!Array.isArray(routeCoordinates) || routeCoordinates.length < 2) {
    return [];
  }

  const lineStringGeoJson = JSON.stringify({
    type: 'LineString',
    coordinates: routeCoordinates,
  });

  const query = `
    SELECT c.id, c.report_id, c.road_name, c.closure_reason, c.severity,
           c.buffer_meters, c.activated_at,
           ST_AsGeoJSON(c.affected_geometry) as geometry_geojson,
           ROUND(
             ST_Distance(
               c.affected_geometry::geography,
               ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)::geography
             )::numeric,
             1
           ) AS distance_to_route_meters
    FROM road_closures c
    WHERE c.is_active = true
      AND ST_DWithin(
        c.affected_geometry::geography,
        ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)::geography,
        c.buffer_meters + $2
      )
    ORDER BY distance_to_route_meters ASC
  `;

  try {
    const result = await pool.query(query, [lineStringGeoJson, extraToleranceMeters]);
    return result.rows.map((row) => ({
      id: row.id,
      reportId: row.report_id,
      roadName: row.road_name,
      reason: row.closure_reason,
      severity: row.severity,
      bufferMeters: row.buffer_meters,
      distanceToRouteMeters: parseFloat(row.distance_to_route_meters),
      geometry: JSON.parse(row.geometry_geojson),
    }));
  } catch (err) {
    console.error('[ClosuresService] Error detecting closures on route:', err.message);
    return [];
  }
}

/**
 * Count total active road closures currently in database.
 *
 * @returns {Promise<number>}
 */
async function countActiveClosures() {
  const result = await pool.query('SELECT COUNT(*) FROM road_closures WHERE is_active = true');
  return parseInt(result.rows[0].count, 10);
}

module.exports = {
  createClosure,
  getPublicActiveClosures,
  getAdminClosures,
  getClosureById,
  clearClosure,
  findIntersectingClosures,
  countActiveClosures,
  validateClosureGeometry,
  VALID_SEVERITIES,
  ALLOWED_GEOM_TYPES,
};
