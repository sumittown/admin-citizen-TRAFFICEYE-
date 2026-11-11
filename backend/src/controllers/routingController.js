/**
 * TrafficEye Backend - Routing Controller
 *
 * Endpoint: GET /api/routes/directions
 *
 * Validates request parameters and delegates route calculation and
 * PostGIS closure validation to routingService.
 */

const routingService = require('../services/routingService');

/**
 * GET /api/routes/directions
 *
 * Query Parameters:
 * - originLat: number (required, -90 to 90)
 * - originLng: number (required, -180 to 180)
 * - destinationLat: number (required, -90 to 90)
 * - destinationLng: number (required, -180 to 180)
 */
async function getDirections(req, res, next) {
  try {
    const originLatRaw = req.query.originLat ?? req.query.origin_lat;
    const originLngRaw = req.query.originLng ?? req.query.origin_lng;
    const destLatRaw =
      req.query.destinationLat ?? req.query.destLat ?? req.query.destination_lat ?? req.query.dest_lat;
    const destLngRaw =
      req.query.destinationLng ?? req.query.destLng ?? req.query.destination_lng ?? req.query.dest_lng;

    // 1. Validate presence of all four coordinates
    if (
      originLatRaw === undefined ||
      originLngRaw === undefined ||
      destLatRaw === undefined ||
      destLngRaw === undefined
    ) {
      return res.status(400).json({
        success: false,
        routeAvailable: false,
        error: 'MISSING_COORDINATES',
        message:
          'Missing required query parameters. Both origin (originLat, originLng) and destination (destinationLat, destinationLng) coordinates are required.',
      });
    }

    // 2. Validate numeric and finite
    const originLat = Number(originLatRaw);
    const originLng = Number(originLngRaw);
    const destLat = Number(destLatRaw);
    const destLng = Number(destLngRaw);

    if (
      !Number.isFinite(originLat) ||
      !Number.isFinite(originLng) ||
      !Number.isFinite(destLat) ||
      !Number.isFinite(destLng)
    ) {
      return res.status(400).json({
        success: false,
        routeAvailable: false,
        error: 'INVALID_COORDINATES',
        message: 'All coordinates must be valid, finite numbers.',
      });
    }

    // 3. Validate coordinate bounds
    if (originLat < -90 || originLat > 90 || destLat < -90 || destLat > 90) {
      return res.status(400).json({
        success: false,
        routeAvailable: false,
        error: 'OUT_OF_BOUNDS_LATITUDE',
        message: 'Latitude values must be between -90 and 90 degrees.',
      });
    }

    if (originLng < -180 || originLng > 180 || destLng < -180 || destLng > 180) {
      return res.status(400).json({
        success: false,
        routeAvailable: false,
        error: 'OUT_OF_BOUNDS_LONGITUDE',
        message: 'Longitude values must be between -180 and 180 degrees.',
      });
    }

    // 4. Validate non-identical origin and destination
    if (Math.abs(originLat - destLat) < 0.00001 && Math.abs(originLng - destLng) < 0.00001) {
      return res.status(400).json({
        success: false,
        routeAvailable: false,
        error: 'IDENTICAL_COORDINATES',
        message: 'Origin and destination must be distinct geographic locations.',
      });
    }

    // 5. Calculate directions with authoritative PostGIS road closure checking
    const result = await routingService.calculateDirections({
      originLat,
      originLng,
      destLat,
      destLng,
    });

    // 6. Handle provider errors with corresponding HTTP status codes
    if (!result.success && result.error) {
      if (result.error === 'ROUTING_PROVIDER_TIMEOUT') {
        return res.status(504).json(result);
      }
      if (result.error === 'ROUTING_PROVIDER_UNAVAILABLE') {
        return res.status(503).json(result);
      }
      if (
        result.error === 'ROUTING_PROVIDER_ERROR' ||
        result.error === 'MALFORMED_PROVIDER_RESPONSE' ||
        result.error === 'INVALID_PROVIDER_GEOMETRY'
      ) {
        return res.status(502).json(result);
      }
      if (result.error === 'NO_ROUTES_FOUND') {
        return res.status(404).json(result);
      }
      return res.status(500).json(result);
    }

    // 7. Success (either clean route found or all routes impassable)
    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDirections,
};

