/**
 * TrafficEye Backend - Reports Controller
 *
 * Handles HTTP request/response logic for report endpoints.
 * Delegates database operations to the reports service.
 */

const reportsService = require('../services/reportsService');

/**
 * POST /api/reports
 * Create a new traffic report.
 * Requires authentication — uses req.user.id as the reporter identity.
 * The user_id field is NOT accepted from the request body (prevents impersonation).
 */
async function createReport(req, res) {
  try {
    const { category_id, description, latitude, longitude, image_url, remarks } = req.body;

    // Reporter identity comes from the authenticated JWT token
    const user_id = req.user.id;

    // --- Validate required fields ---
    const errors = [];

    if (!category_id) errors.push('category_id is required');
    if (!description || description.trim() === '') errors.push('description is required');
    if (latitude === undefined || latitude === null) errors.push('latitude is required');
    if (longitude === undefined || longitude === null) errors.push('longitude is required');

    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    // --- Validate data types ---
    if (!Number.isInteger(Number(category_id))) {
      return res.status(400).json({ status: 'error', message: 'category_id must be an integer' });
    }

    // Convert coordinates: multipart/form-data sends numbers as strings (e.g. "28.6139").
    // Accept valid numbers AND valid numeric strings; reject NaN, empty strings, and
    // non-numeric values.
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (isNaN(lat) || latitude === '') {
      return res.status(400).json({ status: 'error', message: 'latitude must be a valid number' });
    }
    if (isNaN(lng) || longitude === '') {
      return res.status(400).json({ status: 'error', message: 'longitude must be a valid number' });
    }
    if (lat < -90 || lat > 90) {
      return res.status(400).json({ status: 'error', message: 'latitude must be between -90 and 90' });
    }
    if (lng < -180 || lng > 180) {
      return res.status(400).json({ status: 'error', message: 'longitude must be between -180 and 180' });
    }

    // --- Validate category exists ---
    const categoryFound = await reportsService.categoryExists(category_id);
    if (!categoryFound) {
      return res.status(404).json({ status: 'error', message: `Category with id ${category_id} not found` });
    }

    // Safe diagnostic logging (coordinates, category, user id only; no tokens/secrets)
    console.log(`[ReportsController] createReport received coordinates: lat=${lat}, lng=${lng}, category_id=${category_id}, user_id=${user_id}`);

    // --- Create the report ---
    const report = await reportsService.createReport({
      user_id,
      category_id,
      description,
      latitude: lat,   // use the Number()-converted values
      longitude: lng,
      image_url,
      remarks,
    });

    return res.status(201).json({ status: 'ok', data: report });
  } catch (err) {
    console.error('[ReportsController] createReport error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * GET /api/reports
 * Return all reports with category names.
 * Requires authentication.
 */
async function getAllReports(req, res) {
  try {
    const reports = await reportsService.getAllReports();
    return res.status(200).json({ status: 'ok', count: reports.length, data: reports });
  } catch (err) {
    console.error('[ReportsController] getAllReports error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * GET /api/reports/me
 * Return all reports submitted by the authenticated citizen.
 * Implements FR-6: "Citizens must only be able to view their own reports."
 * Requires authentication — uses req.user.id to filter.
 */
async function getMyReports(req, res) {
  try {
    const reports = await reportsService.getReportsByUserId(req.user.id);
    return res.status(200).json({ status: 'ok', count: reports.length, data: reports });
  } catch (err) {
    console.error('[ReportsController] getMyReports error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * GET /api/reports/:id
 * Return a single report by ID.
 */
async function getReportById(req, res) {
  try {
    const { id } = req.params;

    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    const report = await reportsService.getReportById(id);
    if (!report) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    return res.status(200).json({ status: 'ok', data: report });
  } catch (err) {
    console.error('[ReportsController] getReportById error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * PATCH /api/reports/:id
 * Update report status and/or description.
 */
async function updateReport(req, res) {
  try {
    const { id } = req.params;
    const { status, description } = req.body;

    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    // Must provide at least one field to update
    if (status === undefined && description === undefined) {
      return res.status(400).json({
        status: 'error',
        message: 'At least one field (status or description) must be provided',
      });
    }

    // Validate status if provided
    if (status !== undefined && !reportsService.VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        status: 'error',
        message: `Invalid status. Must be one of: ${reportsService.VALID_STATUSES.join(', ')}`,
      });
    }

    // Check if report exists
    const existing = await reportsService.getReportById(id);
    if (!existing) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    // Ownership check — citizens can only update their own reports
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ status: 'error', message: 'Forbidden. You can only update your own reports.' });
    }

    const updated = await reportsService.updateReport(id, { status, description });
    return res.status(200).json({ status: 'ok', data: updated });
  } catch (err) {
    console.error('[ReportsController] updateReport error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * DELETE /api/reports/:id
 * Delete a report by ID.
 * The schema cascades deletes to report_status_history.
 */
async function deleteReport(req, res) {
  try {
    const { id } = req.params;

    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    // Check if report exists and verify ownership before deleting
    const existing = await reportsService.getReportById(id);
    if (!existing) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    // Ownership check — citizens can only delete their own reports
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ status: 'error', message: 'Forbidden. You can only delete your own reports.' });
    }

    const oldImageUrl = existing.image_url;

    const deleted = await reportsService.deleteReport(id);
    if (!deleted) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    // If report had an associated local image, clean it up if not referenced by another report
    if (oldImageUrl) {
      try {
        const isReferenced = await reportsService.isImageReferencedByOtherReports(oldImageUrl, id);
        if (!isReferenced) {
          const { removeLocalUploadFile } = require('../middleware/uploadMiddleware');
          await removeLocalUploadFile(oldImageUrl);
        }
      } catch (cleanupErr) {
        console.warn('[ReportsController] Warning: Failed to clean up associated image on report delete:', cleanupErr.message);
      }
    }

    return res.status(200).json({ status: 'ok', message: `Report ${id} deleted successfully` });
  } catch (err) {
    console.error('[ReportsController] deleteReport error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * GET /api/reports/nearby
 * Find reports within a radius (meters) of a given lat/lng.
 * Query params: lat, lng, radius
 */
async function getNearbyReports(req, res) {
  try {
    const { lat, lng, radius } = req.query;

    // --- Validate required parameters ---
    const missing = [];
    if (lat === undefined || lat === '') missing.push('lat');
    if (lng === undefined || lng === '') missing.push('lng');
    if (radius === undefined || radius === '') missing.push('radius');

    if (missing.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: `Missing required query parameters: ${missing.join(', ')}`,
      });
    }

    // --- Parse and validate numeric values ---
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    const radiusMeters = parseFloat(radius);

    if (isNaN(latitude)) {
      return res.status(400).json({ status: 'error', message: 'lat must be a valid number' });
    }
    if (isNaN(longitude)) {
      return res.status(400).json({ status: 'error', message: 'lng must be a valid number' });
    }
    if (isNaN(radiusMeters)) {
      return res.status(400).json({ status: 'error', message: 'radius must be a valid number' });
    }

    // --- Validate geographic bounds ---
    if (latitude < -90 || latitude > 90) {
      return res.status(400).json({ status: 'error', message: 'lat must be between -90 and 90' });
    }
    if (longitude < -180 || longitude > 180) {
      return res.status(400).json({ status: 'error', message: 'lng must be between -180 and 180' });
    }
    if (radiusMeters <= 0) {
      return res.status(400).json({ status: 'error', message: 'radius must be a positive number' });
    }

    // --- Query nearby reports ---
    const reports = await reportsService.getNearbyReports(latitude, longitude, radiusMeters);

    return res.status(200).json({
      status: 'ok',
      count: reports.length,
      data: reports,
    });
  } catch (err) {
    console.error('[ReportsController] getNearbyReports error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * Middleware: verify that the report exists and is owned by the authenticated citizen
 * BEFORE allowing upload processing or file persistence.
 * Prevents unauthorized or invalid upload requests from creating orphaned files.
 */
async function requireReportOwnership(req, res, next) {
  try {
    const { id } = req.params;
    const reportId = Number(id);

    if (!Number.isInteger(reportId)) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    const report = await reportsService.getReportById(reportId);
    if (!report) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    // Ownership check — citizens can only upload images to their own reports
    if (report.user_id !== req.user.id) {
      return res.status(403).json({ status: 'error', message: 'Forbidden. You can only upload images to your own reports.' });
    }

    // Attach validated report to request for the controller
    req.report = report;
    next();
  } catch (err) {
    console.error('[ReportsController] requireReportOwnership error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * POST /api/reports/:id/image
 * Upload an image for a specific report with controlled persistence and safe cleanup.
 * Expects multipart/form-data with field name 'image'.
 * Updates the report's image_url in the database.
 */
async function uploadImage(req, res) {
  let savedFile = null;
  try {
    const { id } = req.params;

    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    // Verify report exists and ownership (uses req.report if verified by middleware, or fetches from DB)
    const report = req.report || await reportsService.getReportById(id);
    if (!report) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    if (report.user_id !== req.user.id) {
      return res.status(403).json({ status: 'error', message: 'Forbidden. You can only upload images to your own reports.' });
    }

    // Check that file was uploaded
    if (!req.file) {
      return res.status(400).json({ status: 'error', message: 'No image file provided. Use field name "image".' });
    }

    const oldImageUrl = report.image_url;

    // Controlled persistence: save buffer from memory to disk inside UPLOAD_DIR
    const { saveUploadedFile, removeFileSafe, removeLocalUploadFile } = require('../middleware/uploadMiddleware');
    savedFile = await saveUploadedFile(req.file);

    // Populate req.file properties for compatibility with logging and downstream middleware
    req.file.filename = savedFile.filename;
    req.file.path = savedFile.fullPath;

    // Update the report's image_url in the database
    let updated;
    try {
      updated = await reportsService.updateReportImageUrl(id, savedFile.imageUrl);
      if (!updated) {
        await removeFileSafe(savedFile.fullPath);
        return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
      }
    } catch (dbErr) {
      // Database update failed — clean up the newly created file so it is not orphaned
      console.error('[ReportsController] Database update failed, cleaning up uploaded file:', dbErr.message);
      await removeFileSafe(savedFile.fullPath);
      savedFile = null;
      throw dbErr;
    }

    // Database update succeeded: safely remove previous image if it was a local upload
    // and is not referenced by any other report
    if (oldImageUrl && oldImageUrl !== savedFile.imageUrl) {
      try {
        const isReferenced = await reportsService.isImageReferencedByOtherReports(oldImageUrl, id);
        if (!isReferenced) {
          await removeLocalUploadFile(oldImageUrl);
        }
      } catch (cleanupErr) {
        console.warn('[ReportsController] Warning: Failed to clean up old image file:', cleanupErr.message);
      }
    }

    return res.status(200).json({
      status: 'ok',
      message: 'Image uploaded successfully',
      data: {
        report_id: updated.id,
        image_url: updated.image_url,
      },
    });
  } catch (err) {
    if (savedFile?.fullPath) {
      try {
        const { removeFileSafe } = require('../middleware/uploadMiddleware');
        await removeFileSafe(savedFile.fullPath);
      } catch (_) {}
    }
    console.error('[ReportsController] uploadImage error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * Middleware to handle multer-specific errors with appropriate HTTP status codes.
 * Must be used as an error handler after the multer upload middleware.
 */
function handleUploadError(err, req, res, next) {
  const multer = require('multer');

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        status: 'error',
        message: 'File too large. Maximum size is 5 MB.',
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        status: 'error',
        message: 'Unsupported file type. Allowed: JPEG, PNG, WEBP.',
      });
    }
    return res.status(400).json({
      status: 'error',
      message: `Upload error: ${err.message}`,
    });
  }

  if (err) {
    // General upload errors (e.g., from our file filter)
    return res.status(400).json({
      status: 'error',
      message: err.message || 'Upload failed',
    });
  }

  next();
}

/**
 * GET /api/reports/categories
 * Return all available categories for report submission.
 * No authentication required — the Flutter app needs this before login
 * is possible; the admin dashboard may also use it for filter dropdowns.
 */
async function getCategories(req, res) {
  try {
    const categories = await reportsService.getAllCategories();
    return res.status(200).json({ status: 'ok', data: categories });
  } catch (err) {
    console.error('[ReportsController] getCategories error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

module.exports = {
  createReport,
  getAllReports,
  getMyReports,
  getReportById,
  updateReport,
  deleteReport,
  getNearbyReports,
  requireReportOwnership,
  uploadImage,
  handleUploadError,
  getCategories,
};
