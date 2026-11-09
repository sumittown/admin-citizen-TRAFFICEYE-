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
 */

const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticate, authorizeAdmin } = require('../middleware/authMiddleware');

// All admin routes require authentication + admin role
router.use(authenticate);
router.use(authorizeAdmin);

// GET /api/admin/reports - List all reports with reporter info
router.get('/reports', adminController.getAllReports);

// GET /api/admin/reports/:id - Get detailed report with status history
router.get('/reports/:id', adminController.getReportDetail);

// PATCH /api/admin/reports/:id/status - Update report status
router.patch('/reports/:id/status', adminController.updateReportStatus);

module.exports = router;
