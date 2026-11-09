/**
 * TrafficEye Backend - Admin Service
 *
 * Database access layer for admin-only operations.
 * Provides queries for viewing all reports (with reporter info),
 * fetching detailed report data (with status history), and
 * updating report status within a transaction.
 *
 * All SQL queries are parameterized to prevent SQL injection.
 */

const pool = require('../db/pool');

// Valid status values matching the CHECK constraint in the schema
const VALID_STATUSES = ['pending', 'under_review', 'in_progress', 'resolved', 'rejected'];

/**
 * Get all reports for the admin dashboard.
 * JOINs reports with categories and users to include reporter name and email.
 * Supports optional filtering by status and/or category name.
 *
 * @param {Object} filters - Optional filters
 * @param {string} [filters.status] - Filter by report status
 * @param {string} [filters.category] - Filter by category name
 * @returns {Array} Array of report objects with reporter info
 */
async function getAllReportsForAdmin({ status, category } = {}) {
  const conditions = [];
  const values = [];
  let paramIndex = 1;

  if (status) {
    conditions.push(`r.status = $${paramIndex++}`);
    values.push(status);
  }
  if (category) {
    conditions.push(`c.name = $${paramIndex++}`);
    values.push(category);
  }

  const whereClause = conditions.length > 0
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  const query = `
    SELECT r.id, r.user_id, r.category_id, c.name AS category_name,
           r.description, r.image_url,
           ST_X(r.location) AS longitude, ST_Y(r.location) AS latitude,
           r.status, r.created_at, r.updated_at,
           u.name AS reporter_name, u.email AS reporter_email
    FROM reports r
    JOIN categories c ON r.category_id = c.id
    JOIN users u ON r.user_id = u.id
    ${whereClause}
    ORDER BY r.created_at DESC
  `;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Get detailed information for a single report, including its status history timeline.
 * Returns null if the report does not exist.
 *
 * @param {number} reportId - The report ID
 * @returns {Object|null} Report object with embedded status_history array, or null
 */
async function getReportDetailForAdmin(reportId) {
  // 1. Fetch the main report with category + reporter info
  const reportQuery = `
    SELECT r.id, r.user_id, r.category_id, c.name AS category_name,
           r.description, r.image_url,
           ST_X(r.location) AS longitude, ST_Y(r.location) AS latitude,
           r.status, r.created_at, r.updated_at,
           u.name AS reporter_name, u.email AS reporter_email, u.phone AS reporter_phone
    FROM reports r
    JOIN categories c ON r.category_id = c.id
    JOIN users u ON r.user_id = u.id
    WHERE r.id = $1
  `;
  const reportResult = await pool.query(reportQuery, [reportId]);

  if (reportResult.rows.length === 0) {
    return null;
  }

  const report = reportResult.rows[0];

  // 2. Fetch the status history timeline for this report
  const historyQuery = `
    SELECT h.id, h.report_id, h.status, h.remarks, h.changed_at, h.changed_by,
           u.id AS admin_id, u.name AS admin_name
    FROM report_status_history h
    LEFT JOIN users u ON h.changed_by = u.id
    WHERE h.report_id = $1
    ORDER BY h.changed_at ASC
  `;
  const historyResult = await pool.query(historyQuery, [reportId]);

  report.status_history = historyResult.rows;
  return report;
}

/**
 * Update a report's status and record the transition in report_status_history.
 * Uses a database transaction to ensure both operations succeed or both fail.
 *
 * @param {number} reportId - The report ID to update
 * @param {string} newStatus - The new status value
 * @param {number} adminId - The admin user ID making the change
 * @param {string|null} remarks - Optional admin notes/remarks
 * @returns {Object|null} Object with updated report and status log entry, or null if report not found
 */
async function updateReportStatus(reportId, newStatus, adminId, remarks) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Update the report's status and updated_at
    const updateQuery = `
      UPDATE reports
      SET status = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING id, user_id, category_id, description, image_url,
                ST_X(location) AS longitude, ST_Y(location) AS latitude,
                status, created_at, updated_at
    `;
    const updateResult = await client.query(updateQuery, [newStatus, reportId]);

    if (updateResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    // 2. Insert into report_status_history
    const historyQuery = `
      INSERT INTO report_status_history (report_id, status, changed_by, remarks)
      VALUES ($1, $2, $3, $4)
      RETURNING id, report_id, status, changed_by, remarks, changed_at
    `;
    const historyResult = await client.query(historyQuery, [
      reportId, newStatus, adminId, remarks || null,
    ]);

    await client.query('COMMIT');

    return {
      report: updateResult.rows[0],
      status_log: historyResult.rows[0],
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  VALID_STATUSES,
  getAllReportsForAdmin,
  getReportDetailForAdmin,
  updateReportStatus,
};
