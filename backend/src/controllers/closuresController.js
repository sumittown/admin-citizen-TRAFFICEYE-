/**
 * TrafficEye Backend - Road Closures Controller
 *
 * Handles administrative closure lifecycle and public closure queries.
 * Protects administrative actions using existing JWT auth & authorizeAdmin middleware.
 */

const closuresService = require('../services/closuresService');

/**
 * POST /api/admin/closures
 * Admin only: Create and activate a road closure on an affected LineString or Polygon.
 */
async function createClosure(req, res, next) {
  try {
    const { report_id, road_name, closure_reason, severity, geometry, buffer_meters } = req.body;

    if (!road_name || typeof road_name !== 'string' || road_name.trim().length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'road_name is required and cannot be empty.',
      });
    }

    if (!closure_reason || typeof closure_reason !== 'string' || closure_reason.trim().length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'closure_reason is required and cannot be empty.',
      });
    }

    if (!geometry) {
      return res.status(400).json({
        status: 'error',
        message: 'geometry GeoJSON object is required.',
      });
    }

    // Attempt creation with service validation
    const created = await closuresService.createClosure({
      report_id: report_id ? parseInt(report_id, 10) : null,
      road_name: road_name.trim(),
      closure_reason: closure_reason.trim(),
      severity: severity || 'major',
      geometry,
      buffer_meters: buffer_meters !== undefined ? parseInt(buffer_meters, 10) : 30,
      created_by: req.user.id,
    });

    return res.status(201).json({
      status: 'success',
      message: 'Road closure activated successfully.',
      data: created,
    });
  } catch (err) {
    if (
      err.message.includes('Invalid geometry') ||
      err.message.includes('LineString') ||
      err.message.includes('Polygon') ||
      err.message.includes('severity') ||
      err.message.includes('buffer_meters') ||
      err.message.includes('bounds') ||
      err.message.includes('coordinates')
    ) {
      return res.status(400).json({
        status: 'error',
        message: err.message,
      });
    }
    next(err);
  }
}

/**
 * GET /api/admin/closures
 * Admin only: List all closures with audit metadata.
 */
async function getAdminClosures(req, res, next) {
  try {
    const isActiveFilter =
      req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined;

    const closures = await closuresService.getAdminClosures({ isActive: isActiveFilter });

    return res.status(200).json({
      status: 'success',
      data: closures,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/admin/closures/:id
 * Admin only: Get closure details with audit trail.
 */
async function getClosureDetail(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid closure ID.',
      });
    }

    const closure = await closuresService.getClosureById(id);
    if (!closure) {
      return res.status(404).json({
        status: 'error',
        message: 'Road closure not found.',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: closure,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/admin/closures/:id/clear
 * Admin only: Deactivate and clear a road closure.
 */
async function clearClosure(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid closure ID.',
      });
    }

    const cleared = await closuresService.clearClosure(id, req.user.id);
    if (!cleared) {
      return res.status(404).json({
        status: 'error',
        message: 'Active road closure not found or already cleared.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Road closure cleared and marked inactive.',
      data: cleared,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/closures
 * Public: List active closures without exposing internal admin IDs or sensitive PII.
 */
async function getPublicActiveClosures(req, res, next) {
  try {
    const closures = await closuresService.getPublicActiveClosures();
    return res.status(200).json({
      status: 'success',
      data: closures,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createClosure,
  getAdminClosures,
  getClosureDetail,
  clearClosure,
  getPublicActiveClosures,
};

