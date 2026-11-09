/**
 * TrafficEye Backend - Health Controller
 *
 * Handles the GET /api/health endpoint.
 * Returns server status and database connection status.
 */

const pool = require('../db/pool');

async function healthCheck(req, res) {
  const response = {
    status: 'ok',
    message: 'TrafficEye backend is running',
    timestamp: new Date().toISOString(),
    database: {
      status: 'unknown',
    },
  };

  try {
    // Test the database connection with a simple query
    const result = await pool.query('SELECT NOW() AS current_time');
    response.database.status = 'connected';
    response.database.time = result.rows[0].current_time;
  } catch (err) {
    response.database.status = 'disconnected';
    response.database.error = err.message;
    // Still return 200 for server health; DB being down is reported in the body
    return res.status(503).json(response);
  }

  return res.status(200).json(response);
}

module.exports = { healthCheck };
