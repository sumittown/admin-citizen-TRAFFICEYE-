/**
 * TrafficEye Backend - Reports Routes
 *
 * Defines CRUD routes for the /api/reports endpoint.
 * Includes image upload endpoint using multer.
 *
 * Public endpoints (no auth required):
 * - GET    /categories        List all report categories (needed by Flutter app pre-login)
 *
 * Authenticated endpoints (JWT required):
 * - POST   /                  Create a new report (auth required)
 * - GET    /                  List all reports (auth required)
 * - GET    /me                List authenticated citizen's own reports (auth required)
 * - GET    /nearby            Find reports near a location (auth required)
 * - POST   /:id/image         Upload image for a report (auth + ownership required)
 * - GET    /:id               Get a single report (auth required)
 * - PATCH  /:id               Update report description (auth + ownership required)
 * - DELETE /:id               Delete a report (auth + ownership required)
 */

const express = require('express');
const multer = require('multer');
const router = express.Router();
const reportsController = require('../controllers/reportsController');
const { upload } = require('../middleware/uploadMiddleware');
const { authenticate } = require('../middleware/authMiddleware');

// GET /api/reports/categories — Public: no auth required.
// Must be defined BEFORE router.use(authenticate) so the Flutter app
// can fetch categories on the submission form without a prior login.
router.get('/categories', reportsController.getCategories);

// All remaining report routes require authentication
router.use(authenticate);

// POST   /api/reports       - Create a new report
router.post('/', reportsController.createReport);

// GET    /api/reports       - List all reports
router.get('/', reportsController.getAllReports);

// GET    /api/reports/me    - List authenticated citizen's own reports
//        (Must be defined BEFORE /:id to avoid "me" matching as an id)
router.get('/me', reportsController.getMyReports);

// GET    /api/reports/nearby - Find reports near a location
//        (Must be defined BEFORE /:id to avoid "nearby" matching as an id)
router.get('/nearby', reportsController.getNearbyReports);

// POST   /api/reports/:id/image - Upload image for a report
//        Validates report existence and ownership BEFORE multer runs to prevent orphaned files.
//        Wraps multer to catch file-size and file-type errors gracefully.
router.post('/:id/image', reportsController.requireReportOwnership, (req, res, next) => {
  console.log(`[ReportsRoutes] POST /api/reports/${req.params.id}/image received. Content-Type header:`, req.headers['content-type']);
  upload.single('image')(req, res, (err) => {
    if (err) {
      console.log('[ReportsRoutes] Multer error caught:', {
        name: err.name,
        code: err.code,
        message: err.message,
        isMulterError: err instanceof multer.MulterError,
      });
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
      // Non-multer error (e.g. from our fileFilter)
      return res.status(400).json({
        status: 'error',
        message: err.message || 'Upload failed',
      });
    }
    // No error — proceed to controller
    console.log('[ReportsRoutes] Multer successfully parsed file in memory:', {
      fieldname: req.file?.fieldname,
      originalname: req.file?.originalname,
      mimetype: req.file?.mimetype,
      size: req.file?.size,
    });
    next();
  });
}, reportsController.uploadImage);

// GET    /api/reports/:id   - Get a single report
router.get('/:id', reportsController.getReportById);

// PATCH  /api/reports/:id   - Update report (description only; citizens own reports)
router.patch('/:id', reportsController.updateReport);

// DELETE /api/reports/:id   - Delete a report (citizens own reports)
router.delete('/:id', reportsController.deleteReport);

module.exports = router;

