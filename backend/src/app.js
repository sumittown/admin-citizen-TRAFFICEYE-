/**
 * TrafficEye Backend - Main Application Entry Point
 *
 * Sets up the Express server with CORS, JSON parsing,
 * routes, static file serving, and error handling.
 * Starts the server and verifies the database connection on startup.
 */

// Load environment variables FIRST
require('dotenv').config();

const express = require('express');
const path = require('path');
const cors = require('cors');
const config = require('./config');
const pool = require('./db/pool');
const healthRoutes = require('./routes/healthRoutes');
const reportsRoutes = require('./routes/reportsRoutes');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const closuresRoutes = require('./routes/closuresRoutes');
const routesRoutes = require('./routes/routesRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { ensureUploadDir } = require('./middleware/uploadMiddleware');

const app = express();

// --- Middleware ---
app.use(cors());
app.use(express.json());

// --- Static File Serving ---
// Serve uploaded images from backend/public/ directory
// Images accessible at: GET /uploads/<filename>
app.use(express.static(path.join(__dirname, '..', 'public')));

// --- Routes ---
app.use('/api', healthRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/closures', closuresRoutes);
app.use('/api/routes', routesRoutes);

// --- Error Handling ---
app.use(notFoundHandler);
app.use(errorHandler);

// --- Start Server ---
async function startServer() {
  try {
    // Ensure upload directory exists
    ensureUploadDir();

    // Verify database connection before starting
    const result = await pool.query('SELECT 1');
    console.log('[Startup] PostgreSQL connection verified');

    app.listen(config.port, () => {
      console.log(`[Startup] TrafficEye backend running on http://localhost:${config.port}`);
      console.log(`[Startup] Health check: http://localhost:${config.port}/api/health`);
      console.log(`[Startup] Uploads served at: http://localhost:${config.port}/uploads/`);
    });
  } catch (err) {
    console.error('[Startup] Failed to connect to PostgreSQL:', err.message);
    console.error('[Startup] Please check your database configuration in .env');
    process.exit(1);
  }
}

// Only auto-listen if executed directly (not when required by tests)
if (require.main === module) {
  startServer();
}

module.exports = app;
