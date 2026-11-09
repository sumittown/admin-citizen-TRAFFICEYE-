/**
 * TrafficEye Backend - Database Configuration
 *
 * Creates a PostgreSQL connection pool using the `pg` package.
 * Reads connection parameters from environment variables.
 */

const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT, 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// Log when the pool connects successfully
pool.on('connect', () => {
  console.log('[DB] New client connected to PostgreSQL');
});

// Log pool errors (e.g., idle client errors)
pool.on('error', (err) => {
  console.error('[DB] Unexpected pool error:', err.message);
});

module.exports = pool;
