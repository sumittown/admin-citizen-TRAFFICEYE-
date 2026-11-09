/**
 * TrafficEye Backend - Auth Middleware
 *
 * JWT authentication middleware.
 * Reads the Authorization: Bearer <token> header, verifies the JWT,
 * and attaches authenticated user info to req.user.
 * Returns HTTP 401 for missing, invalid, or expired tokens.
 */

const jwt = require('jsonwebtoken');
const config = require('../config');

/**
 * Middleware to protect routes that require authentication.
 * Expects: Authorization: Bearer <token>
 * On success: sets req.user = { id, role }
 * On failure: returns 401 JSON response
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      status: 'error',
      message: 'Authentication required. Please provide a valid token.',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    req.user = { id: decoded.id, role: decoded.role };
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        status: 'error',
        message: 'Token has expired. Please log in again.',
      });
    }
    return res.status(401).json({
      status: 'error',
      message: 'Invalid token. Please provide a valid token.',
    });
  }
}

/**
 * Middleware to restrict access to admin users only.
 * Must be used AFTER authenticate middleware (requires req.user to be set).
 * Returns 403 Forbidden if the authenticated user does not have the 'admin' role.
 */
function authorizeAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      status: 'error',
      message: 'Forbidden. Admin access required.',
    });
  }
  next();
}

module.exports = { authenticate, authorizeAdmin };
