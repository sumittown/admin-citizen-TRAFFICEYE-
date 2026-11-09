/**
 * TrafficEye Backend - Auth Service
 *
 * Database access layer for authentication operations.
 * All SQL queries are parameterized to prevent SQL injection.
 * Never returns password_hash in safe user queries.
 */

const pool = require('../db/pool');

/**
 * Find a user by email.
 * Returns the FULL row (including password_hash) for password verification.
 * The controller/caller must strip password_hash before sending to client.
 */
async function findByEmail(email) {
  const query = `
    SELECT id, name, email, phone, password_hash, role, created_at, updated_at
    FROM users
    WHERE email = $1
  `;
  const result = await pool.query(query, [email]);
  return result.rows[0] || null;
}

/**
 * Check if a phone number already exists in the database.
 * Returns true if the phone is already taken.
 */
async function phoneExists(phone) {
  const query = `SELECT id FROM users WHERE phone = $1`;
  const result = await pool.query(query, [phone]);
  return result.rows.length > 0;
}

/**
 * Create a new user.
 * Returns the created user WITHOUT password_hash.
 */
async function createUser({ name, email, phone, password_hash, role }) {
  const query = `
    INSERT INTO users (name, email, phone, password_hash, role)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, name, email, phone, role, created_at, updated_at
  `;
  const values = [name, email, phone || null, password_hash, role];
  const result = await pool.query(query, values);
  return result.rows[0];
}

/**
 * Get a user by ID.
 * Returns safe user data (no password_hash).
 */
async function findById(id) {
  const query = `
    SELECT id, name, email, phone, role, created_at, updated_at
    FROM users
    WHERE id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}

module.exports = {
  findByEmail,
  phoneExists,
  createUser,
  findById,
};
