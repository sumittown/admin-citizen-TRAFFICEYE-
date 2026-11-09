/**
 * TrafficEye Backend - Admin Controller
 *
 * Handles HTTP request/response logic for admin-only endpoints.
 * Delegates database operations to the admin service.
 * All endpoints require authentication + admin role (enforced by middleware).
 */

const adminService = require('../services/adminService');

/**
 * GET /api/admin/reports
 * List all reports with reporter information.
 * Supports optional query filters: ?status=pending&category=Pothole
 */
async function getAllReports(req, res) {
  try {
    const { status, category } = req.query;

    // Validate status filter if provided
    if (status && !adminService.VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        status: 'error',
        message: `Invalid status filter. Must be one of: ${adminService.VALID_STATUSES.join(', ')}`,
      });
    }

    const reports = await adminService.getAllReportsForAdmin({ status, category });

    return res.status(200).json({
      status: 'ok',
      count: reports.length,
      data: reports,
    });
  } catch (err) {
    console.error('[AdminController] getAllReports error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * GET /api/admin/reports/:id
 * Get detailed report information including status history timeline.
 */
async function getReportDetail(req, res) {
  try {
    const { id } = req.params;

    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    const report = await adminService.getReportDetailForAdmin(id);
    if (!report) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    return res.status(200).json({ status: 'ok', data: report });
  } catch (err) {
    console.error('[AdminController] getReportDetail error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * PATCH /api/admin/reports/:id/status
 * Update a report's status and record the transition with optional remarks.
 * Request body: { status: "under_review", remarks: "Assigned to team" }
 */
async function updateReportStatus(req, res) {
  try {
    const { id } = req.params;
    const { status, remarks } = req.body;

    if (!Number.isInteger(Number(id))) {
      return res.status(400).json({ status: 'error', message: 'Report id must be an integer' });
    }

    // Status is required
    if (!status) {
      return res.status(400).json({
        status: 'error',
        message: 'status is required',
      });
    }

    // Validate status value
    if (!adminService.VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        status: 'error',
        message: `Invalid status. Must be one of: ${adminService.VALID_STATUSES.join(', ')}`,
      });
    }

    // Perform transactional status update + history insert
    const result = await adminService.updateReportStatus(id, status, req.user.id, remarks);
    if (!result) {
      return res.status(404).json({ status: 'error', message: `Report with id ${id} not found` });
    }

    return res.status(200).json({
      status: 'ok',
      message: `Report ${id} status updated to '${status}'`,
      data: result,
    });
  } catch (err) {
    console.error('[AdminController] updateReportStatus error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

module.exports = { getAllReports, getReportDetail, updateReportStatus };
