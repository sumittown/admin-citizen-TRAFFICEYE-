/**
 * TrafficEye Backend - Auth Routes
 *
 * Defines authentication routes for /api/auth.
 * - POST /register  (public)
 * - POST /login     (public)
 * - GET  /me        (protected - requires valid JWT)
 */

const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');

// POST /api/auth/register - Register a new citizen user
router.post('/register', authController.register);

// POST /api/auth/login - Authenticate user and get JWT
router.post('/login', authController.login);

// GET /api/auth/me - Get authenticated user's info (protected)
router.get('/me', authenticate, authController.getMe);

module.exports = router;
