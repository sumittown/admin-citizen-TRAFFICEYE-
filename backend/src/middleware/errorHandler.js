/**
 * TrafficEye Backend - Error Handling Middleware
 *
 * Handles unknown routes (404) and general server errors (500).
 */

// Middleware for unknown routes
function notFoundHandler(req, res, _next) {
  res.status(404).json({
    status: 'error',
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// General error handler (must have 4 parameters for Express to recognize it)
function errorHandler(err, _req, res, _next) {
  console.error('[Error]', err.message);

  res.status(err.status || 500).json({
    status: 'error',
    message: err.message || 'Internal server error',
  });
}

module.exports = { notFoundHandler, errorHandler };
