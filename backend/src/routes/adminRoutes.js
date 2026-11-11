/**
 * TrafficEye Backend - Admin Routes
 *
 * Defines admin-only routes for /api/admin.
 * All routes require authentication (valid JWT) + admin role.
 *
 * Endpoints:
 * - GET    /reports          - List all reports (with optional filters)
 * - GET    /reports/:id      - Get detailed report with status history
 * - PATCH  /reports/:id/status - Update report status with remarks
 * - POST   /closures         - Activate an authoritative road closure
 * - GET    /closures         - List all road closures with audit details
 * - GET    /closures/:id     - Get closure details with audit history
 * - PATCH  /closures/:id/clear - Clear / deactivate a road closure
 */

const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const closuresController = require('../controllers/closuresController');
const { authenticate, authorizeAdmin } = require('../middleware/authMiddleware');

// All admin routes require authentication + admin role
router.use(authenticate);
router.use(authorizeAdmin);

// Report Management
router.get('/reports', adminController.getAllReports);
router.get('/reports/:id', adminController.getReportDetail);
router.patch('/reports/:id/status', adminController.updateReportStatus);

// Road Closures Management
router.post('/closures', closuresController.createClosure);
router.get('/closures', closuresController.getAdminClosures);
router.get('/closures/:id', closuresController.getClosureDetail);
router.patch('/closures/:id/clear', closuresController.clearClosure);

module.exports = router;
