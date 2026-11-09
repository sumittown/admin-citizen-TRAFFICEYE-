/**
 * TrafficEye Backend - Reports Service
 *
 * Database access layer for the reports table.
 * All SQL queries are parameterized to prevent SQL injection.
 */

const pool = require('../db/pool');

// Valid status values matching the CHECK constraint in the schema
const VALID_STATUSES = ['pending', 'under_review', 'in_progress', 'resolved', 'rejected'];

/**
 * Ensure an initial 'pending' status history record exists for a report.
 * Safe against duplicates. Can run on pool or within a provided client transaction.
 *
 * @param {number} reportId - The report ID
 * @param {number} userId - The citizen/actor user ID
 * @param {string|null} [remarks] - Optional initial remarks
 * @param {import('pg').PoolClient|null} [client] - Optional active transaction client
 * @returns {Promise<Object>} The inserted or existing history row
 */
async function ensureInitialStatusHistory(reportId, userId, remarks, client = null) {
  const runner = client || pool;
  const existing = await runner.query(
    `SELECT id, report_id, status, changed_by, remarks, changed_at
     FROM report_status_history
     WHERE report_id = $1 AND status = 'pending'
     ORDER BY changed_at ASC
     LIMIT 1`,
    [reportId]
  );
  if (existing.rows.length > 0) {
    return existing.rows[0];
  }

  const historyRemarks = remarks !== undefined && remarks !== null ? String(remarks).trim() : 'Initial report submitted';
  const query = `
    INSERT INTO report_status_history (report_id, status, changed_by, remarks)
    VALUES ($1, 'pending', $2, $3)
    RETURNING id, report_id, status, changed_by, remarks, changed_at
  `;
  const result = await runner.query(query, [reportId, userId, historyRemarks || null]);
  return result.rows[0];
}

/**
 * Create a new report and its initial 'pending' status audit history entry.
 * Both operations occur in a single PostgreSQL transaction.
 * If either insert fails, the transaction is rolled back so no orphaned
 * report or history record is left behind.
 *
 * @param {Object} reportData
 * @param {number} reportData.user_id - Reporter user ID
 * @param {number} reportData.category_id - Report category ID
 * @param {string} reportData.description - Issue description
 * @param {number} reportData.latitude - GPS latitude
 * @param {number} reportData.longitude - GPS longitude
 * @param {string|null} [reportData.image_url] - Optional image URL
 * @param {string|null} [reportData.remarks] - Optional remarks for initial history entry
 * @param {boolean} [reportData._testHistoryFail] - Internal flag to test rollback on history failure
 * @returns {Promise<Object>} The newly created report
 */
async function createReport({
  user_id,
  category_id,
  description,
  latitude,
  longitude,
  image_url,
  remarks,
  _testHistoryFail = false,
}) {
  console.log(`[ReportsService] createReport persisting PostGIS POINT(lng=${longitude}, lat=${latitude}) for user=${user_id}`);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const reportQuery = `
      INSERT INTO reports (user_id, category_id, description, image_url, location)
      VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326))
      RETURNING id, user_id, category_id, description, image_url,
                ST_X(location) AS longitude, ST_Y(location) AS latitude,
                status, created_at, updated_at
    `;
    const reportValues = [user_id, category_id, description, image_url || null, longitude, latitude];
    const reportResult = await client.query(reportQuery, reportValues);
    const newReport = reportResult.rows[0];

    // For testing atomic rollback behavior: simulate a history insert failure
    if (_testHistoryFail) {
      await client.query(
        `INSERT INTO report_status_history (report_id, status, changed_by) VALUES ($1, $2, $3)`,
        [newReport.id, '__invalid_status_for_rollback_test__', user_id]
      );
    }

    // Insert initial 'pending' history entry using the same transaction client
    await ensureInitialStatusHistory(newReport.id, user_id, remarks, client);

    await client.query('COMMIT');
    return newReport;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Get all reports with category name joined.
 * Returns location as separate latitude/longitude fields for frontend convenience.
 */
async function getAllReports() {
  const query = `
    SELECT r.id, r.user_id, r.category_id, c.name AS category_name,
           r.description, r.image_url,
           ST_X(r.location) AS longitude, ST_Y(r.location) AS latitude,
           r.status, r.created_at, r.updated_at
    FROM reports r
    JOIN categories c ON r.category_id = c.id
    ORDER BY r.created_at DESC
  `;
  const result = await pool.query(query);
  return result.rows;
}

/**
 * Get a single report by ID with category name.
 * Returns null if not found.
 */
async function getReportById(id) {
  const query = `
    SELECT r.id, r.user_id, r.category_id, c.name AS category_name,
           r.description, r.image_url,
           ST_X(r.location) AS longitude, ST_Y(r.location) AS latitude,
           r.status, r.created_at, r.updated_at
    FROM reports r
    JOIN categories c ON r.category_id = c.id
    WHERE r.id = $1
  `;
  const result = await pool.query(query, [id]);
  if (!result.rows[0]) return null;

  const report = result.rows[0];
  const historyQuery = `
    SELECT h.id, h.report_id, h.status, h.remarks, h.changed_at, h.changed_by,
           u.id AS admin_id, u.name AS admin_name
    FROM report_status_history h
    LEFT JOIN users u ON h.changed_by = u.id
    WHERE h.report_id = $1
    ORDER BY h.changed_at ASC
  `;
  const historyResult = await pool.query(historyQuery, [id]);
  report.status_history = historyResult.rows;
  return report;
}

/**
 * Update a report's status (and optionally description).
 * Updates the updated_at timestamp automatically.
 * Returns null if the report does not exist.
 */
async function updateReport(id, { status, description }) {
  // Build dynamic SET clause based on provided fields
  const setClauses = [];
  const values = [];
  let paramIndex = 1;

  if (status !== undefined) {
    setClauses.push(`status = $${paramIndex++}`);
    values.push(status);
  }
  if (description !== undefined) {
    setClauses.push(`description = $${paramIndex++}`);
    values.push(description);
  }

  // Always update the updated_at timestamp
  setClauses.push(`updated_at = CURRENT_TIMESTAMP`);

  values.push(id);

  const query = `
    UPDATE reports
    SET ${setClauses.join(', ')}
    WHERE id = $${paramIndex}
    RETURNING id, user_id, category_id, description, image_url,
              ST_X(location) AS longitude, ST_Y(location) AS latitude,
              status, created_at, updated_at
  `;
  const result = await pool.query(query, values);
  return result.rows[0] || null;
}

/**
 * Delete a report by ID.
 * The schema cascades deletes to report_status_history, so this is safe.
 * Returns the deleted row (including image_url for file cleanup) or null if not found.
 */
async function deleteReport(id) {
  const query = `
    DELETE FROM reports WHERE id = $1
    RETURNING id, image_url
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}

/**
 * Check if a user exists by ID.
 */
async function userExists(userId) {
  const result = await pool.query('SELECT id FROM users WHERE id = $1', [userId]);
  return result.rows.length > 0;
}

/**
 * Check if a category exists by ID.
 */
async function categoryExists(categoryId) {
  const result = await pool.query('SELECT id FROM categories WHERE id = $1', [categoryId]);
  return result.rows.length > 0;
}

/**
 * Get all reports submitted by a specific user.
 * Used for the GET /api/reports/me endpoint (FR-6: citizens view only their own reports).
 * Returns reports with category name, coordinates, status, sorted newest first.
 *
 * @param {number} userId - The authenticated user's ID
 * @returns {Array} Array of report objects belonging to the user
 */
async function getReportsByUserId(userId) {
  const query = `
    SELECT r.id, r.user_id, r.category_id, c.name AS category_name,
           r.description, r.image_url,
           ST_X(r.location) AS longitude, ST_Y(r.location) AS latitude,
           r.status, r.created_at, r.updated_at
    FROM reports r
    JOIN categories c ON r.category_id = c.id
    WHERE r.user_id = $1
    ORDER BY r.created_at DESC
  `;
  const result = await pool.query(query, [userId]);
  return result.rows;
}

/**
 * Find reports within a given radius (in meters) of a point.
 * Uses PostGIS ST_DWithin on geography casts for meter-based distance.
 * Returns reports sorted by distance (nearest first).
 */
async function getNearbyReports(latitude, longitude, radiusMeters) {
  const query = `
    SELECT r.id, r.user_id, r.category_id, c.name AS category_name,
           r.description,
           ST_X(r.location) AS longitude, ST_Y(r.location) AS latitude,
           r.status, r.created_at,
           ST_Distance(
             r.location::geography,
             ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
           ) AS distance_meters
    FROM reports r
    JOIN categories c ON r.category_id = c.id
    WHERE ST_DWithin(
      r.location::geography,
      ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
      $3
    )
    ORDER BY distance_meters ASC
  `;
  const values = [longitude, latitude, radiusMeters];
  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Update a report's image_url field.
 * Returns the updated report or null if not found.
 */
async function updateReportImageUrl(id, imageUrl) {
  const query = `
    UPDATE reports
    SET image_url = $1, updated_at = CURRENT_TIMESTAMP
    WHERE id = $2
    RETURNING id, user_id, category_id, description, image_url,
              ST_X(location) AS longitude, ST_Y(location) AS latitude,
              status, created_at, updated_at
  `;
  const result = await pool.query(query, [imageUrl, id]);
  return result.rows[0] || null;
}

/**
 * Get all available report categories.
 * Returns all rows from the categories table ordered by id ascending.
 * Used by the GET /api/reports/categories endpoint (Flutter app needs this
 * to populate the category dropdown in the citizen report submission form).
 *
 * @returns {Array} Array of { id, name, description } objects
 */
async function getAllCategories() {
  const query = `
    SELECT id, name, description
    FROM categories
    ORDER BY id ASC
  `;
  const result = await pool.query(query);
  return result.rows;
}

/**
 * Check if an image URL is referenced by any report in the database.
 * Used to ensure we do not delete an image file that is still referenced by another report.
 *
 * @param {string} imageUrl - The image URL to check (e.g. '/uploads/abc.jpg')
 * @param {number|null} [excludeReportId] - Optional report ID to exclude from the check
 * @returns {Promise<boolean>} True if another report references this image URL
 */
async function isImageReferencedByOtherReports(imageUrl, excludeReportId = null) {
  if (!imageUrl || typeof imageUrl !== 'string') return false;
  let query = 'SELECT 1 FROM reports WHERE image_url = $1';
  const params = [imageUrl];
  if (excludeReportId !== null && excludeReportId !== undefined) {
    query += ' AND id != $2';
    params.push(excludeReportId);
  }
  query += ' LIMIT 1';
  const result = await pool.query(query, params);
  return result.rows.length > 0;
}

module.exports = {
  VALID_STATUSES,
  createReport,
  ensureInitialStatusHistory,
  getAllReports,
  getReportById,
  getReportsByUserId,
  updateReport,
  updateReportImageUrl,
  deleteReport,
  userExists,
  categoryExists,
  getNearbyReports,
  getAllCategories,
  isImageReferencedByOtherReports,
};
