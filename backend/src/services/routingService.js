/**
 * TrafficEye Backend - Routing Service
 *
 * Implements authoritative incident-aware driving route calculation:
 * 1. Queries genuine driving route candidates from external routing engine (OSRM/configurable).
 *    Strict Rule: Never generates artificial geometric arcs or fabricated road paths.
 * 2. Validates candidate geometries (GeoJSON LineString with valid coordinate pairs).
 * 3. Checks every candidate against active road closures using PostGIS spatial queries.
 * 4. Rejects routes intersecting closures or their configured meter-based buffers.
 * 5. Recommends safe alternative routes when available.
 * 6. Returns explicit routeAvailable: false when all routes are blocked or provider fails.
 */

const config = require('../config');
const closuresService = require('./closuresService');

/**
 * Validates route LineString coordinates returned by provider.
 *
 * @param {Array<number[]>} coordinates
 * @returns {boolean}
 */
function isValidLineStringCoordinates(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return false;
  }
  for (const pt of coordinates) {
    if (!Array.isArray(pt) || pt.length < 2) return false;
    const [lng, lat] = pt;
    if (typeof lng !== 'number' || typeof lat !== 'number' || Number.isNaN(lng) || Number.isNaN(lat)) {
      return false;
    }
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      return false;
    }
  }
  return true;
}

/**
 * Fetch candidate driving routes from configured routing provider.
 * Supports customFetch injector for deterministic automated tests.
 *
 * @param {Object} params
 * @param {number} params.originLat
 * @param {number} params.originLng
 * @param {number} params.destLat
 * @param {number} params.destLng
 * @param {Function} [params.customFetch] - Optional test injection for fetch
 * @returns {Promise<Object>} { candidates: Array, error?: string, message?: string }
 */
async function fetchCandidates({ originLat, originLng, destLat, destLng, customFetch = null }) {
  const fetchFn = customFetch || globalThis.fetch;
  const baseUrl = config.routing.baseUrl.replace(/\/+$/, '');
  const timeoutMs = config.routing.timeoutMs;

  const url = `${baseUrl}/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&alternatives=true&steps=false`;

  let response;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    response = await fetchFn(url, { signal: controller.signal });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      return {
        error: 'ROUTING_PROVIDER_TIMEOUT',
        message: `Routing provider timed out after ${timeoutMs}ms.`,
      };
    }
    return {
      error: 'ROUTING_PROVIDER_UNAVAILABLE',
      message: `Routing provider is currently unreachable: ${err.message}`,
    };
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response || !response.ok) {
    const status = response ? response.status : 'Unknown';
    if (status === 503 || status === 502) {
      return {
        error: 'ROUTING_PROVIDER_UNAVAILABLE',
        message: `Routing provider is currently unavailable (HTTP ${status}).`,
      };
    }
    return {
      error: 'ROUTING_PROVIDER_ERROR',
      message: `Routing provider returned HTTP error status ${status}.`,
    };
  }

  let data;
  try {
    data = await response.json();
  } catch (_jsonErr) {
    return {
      error: 'MALFORMED_PROVIDER_RESPONSE',
      message: 'Routing provider returned invalid JSON response.',
    };
  }

  if (!data || data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
    return {
      error: 'NO_ROUTES_FOUND',
      message: data?.message || 'No drivable routes found between specified coordinates.',
    };
  }

  // Parse and validate each candidate route geometry
  const candidates = [];
  for (let idx = 0; idx < data.routes.length; idx++) {
    const r = data.routes[idx];
    if (
      !r ||
      !r.geometry ||
      r.geometry.type !== 'LineString' ||
      !isValidLineStringCoordinates(r.geometry.coordinates)
    ) {
      return {
        error: 'INVALID_PROVIDER_GEOMETRY',
        message: 'Routing provider returned malformed route geometry.',
      };
    }

    candidates.push({
      index: idx,
      isPrimary: idx === 0,
      name: idx === 0 ? 'Primary Direct Route' : `Alternative Route ${idx}`,
      coordinates: r.geometry.coordinates,
      distanceMeters: Math.round(r.distance || 0),
      durationSeconds: Math.round(r.duration || 0),
    });
  }

  return { candidates };
}

/**
 * Calculate smart directions with authoritative PostGIS road closure validation.
 *
 * @param {Object} params
 * @param {number} params.originLat
 * @param {number} params.originLng
 * @param {number} params.destLat
 * @param {number} params.destLng
 * @param {Function} [params.customFetch]
 * @returns {Promise<Object>} Structured directions result conforming to Step 5
 */
async function calculateDirections({ originLat, originLng, destLat, destLng, customFetch = null }) {
  // 1. Check total active closures currently registered in database
  const checkedClosures = await closuresService.countActiveClosures();

  // 2. Fetch genuine candidate routes from routing provider
  const fetchResult = await fetchCandidates({
    originLat,
    originLng,
    destLat,
    destLng,
    customFetch,
  });

  if (fetchResult.error) {
    return {
      success: false,
      routeAvailable: false,
      error: fetchResult.error,
      message: fetchResult.message,
      warnings: [],
      checkedClosures,
    };
  }

  const { candidates } = fetchResult;

  // 3. Spatially check each candidate against all active road closures in PostGIS
  const candidateResults = await Promise.all(
    candidates.map(async (candidate) => {
      const intersectingClosures = await closuresService.findIntersectingClosures(
        candidate.coordinates,
        0 // strictly checks within buffer_meters of each closure
      );

      const isBlocked = intersectingClosures.length > 0;
      return {
        ...candidate,
        isBlocked,
        closures: intersectingClosures,
      };
    })
  );

  const primary = candidateResults[0];

  // 4. Case A: Primary direct route is completely clear of closures
  if (!primary.isBlocked) {
    return {
      success: true,
      routeAvailable: true,
      route: {
        geometry: {
          type: 'LineString',
          coordinates: primary.coordinates,
        },
        distanceMeters: primary.distanceMeters,
        durationSeconds: primary.durationSeconds,
        provider: config.routing.providerName,
        alternative: false,
      },
      warnings: [],
      checkedClosures,
    };
  }

  // 5. Case B: Primary route is blocked — inspect alternate candidates
  const primaryClosureNames = primary.closures.map((c) => `${c.roadName} (${c.severity})`).join(', ');
  const primaryWarning = `Primary direct route blocked by active closure on ${primaryClosureNames}.`;

  let safeAlternative = null;
  for (let i = 1; i < candidateResults.length; i++) {
    if (!candidateResults[i].isBlocked) {
      safeAlternative = candidateResults[i];
      break;
    }
  }

  // If a safe alternative was validated clean of all closures:
  if (safeAlternative) {
    const extraMinutes = Math.max(
      1,
      Math.round((safeAlternative.durationSeconds - primary.durationSeconds) / 60)
    );
    const detourWarning = `${primaryWarning} Validated alternative detour selected (+${extraMinutes} min).`;

    return {
      success: true,
      routeAvailable: true,
      route: {
        geometry: {
          type: 'LineString',
          coordinates: safeAlternative.coordinates,
        },
        distanceMeters: safeAlternative.distanceMeters,
        durationSeconds: safeAlternative.durationSeconds,
        provider: config.routing.providerName,
        alternative: true,
      },
      warnings: [detourWarning],
      checkedClosures,
    };
  }

  // 6. Case C: All available candidates intersect active closures
  const allBlockedWarnings = candidateResults.map((c) => {
    const names = c.closures.map((cl) => `${cl.roadName} (${cl.severity})`).join(', ');
    return `${c.name} blocked by active road closure on ${names}.`;
  });

  return {
    success: true,
    routeAvailable: false,
    message:
      'All available driving route candidates intersect active road closures. No safe alternative could be verified. TrafficEye does not generate unverified or fabricated detour routes.',
    warnings: allBlockedWarnings,
    checkedClosures,
  };
}

module.exports = {
  calculateDirections,
  fetchCandidates,
  isValidLineStringCoordinates,
};
