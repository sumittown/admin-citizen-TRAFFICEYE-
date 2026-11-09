/**
 * TrafficEye Backend - Auth Controller
 *
 * Handles HTTP request/response logic for authentication endpoints.
 * Delegates database operations to the auth service.
 * Uses bcryptjs for password hashing and jsonwebtoken for JWT generation.
 * Never returns password_hash in any response.
 */

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const authService = require('../services/authService');

// --- Validation Helpers ---

/**
 * Simple email format validation.
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Simple phone validation: digits only, 7-15 characters.
 */
function isValidPhone(phone) {
  const phoneRegex = /^\d{7,15}$/;
  return phoneRegex.test(phone);
}

/**
 * POST /api/auth/register
 * Register a new citizen user.
 */
async function register(req, res) {
  try {
    const { name, email, phone, password } = req.body;

    // --- Validate required fields ---
    const errors = [];

    if (!name || name.trim() === '') errors.push('name is required');
    if (!email || email.trim() === '') errors.push('email is required');
    if (!password) errors.push('password is required');

    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    // --- Validate email format ---
    if (!isValidEmail(email)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid email format',
      });
    }

    // --- Validate password length ---
    if (password.length < 8) {
      return res.status(400).json({
        status: 'error',
        message: 'Password must be at least 8 characters long',
      });
    }

    // --- Validate phone format (if provided) ---
    if (phone && !isValidPhone(phone)) {
      return res.status(400).json({
        status: 'error',
        message: 'Phone must be 7-15 digits',
      });
    }

    // --- Check for duplicate email ---
    const existingUser = await authService.findByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        status: 'error',
        message: 'Email is already registered',
      });
    }

    // --- Check for duplicate phone (if provided) ---
    if (phone) {
      const phoneExists = await authService.phoneExists(phone);
      if (phoneExists) {
        return res.status(409).json({
          status: 'error',
          message: 'Phone number is already registered',
        });
      }
    }

    // --- Hash password ---
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    // --- Create user with role 'citizen' (never allow public role selection) ---
    const user = await authService.createUser({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone || null,
      password_hash,
      role: 'citizen',
    });

    return res.status(201).json({
      status: 'ok',
      message: 'User registered successfully',
      data: user,
    });
  } catch (err) {
    console.error('[AuthController] register error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * POST /api/auth/login
 * Authenticate a user and return a JWT.
 */
async function login(req, res) {
  try {
    const { email, password } = req.body;

    // --- Validate required fields ---
    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email and password are required',
      });
    }

    // --- Find user by email ---
    const user = await authService.findByEmail(email.trim().toLowerCase());
    if (!user) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    // --- Compare password ---
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    // --- Generate JWT ---
    const token = jwt.sign(
      { id: user.id, role: user.role },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );

    // --- Return token and safe user info (no password_hash) ---
    return res.status(200).json({
      status: 'ok',
      message: 'Login successful',
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          created_at: user.created_at,
          updated_at: user.updated_at,
        },
      },
    });
  } catch (err) {
    console.error('[AuthController] login error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * GET /api/auth/me
 * Return the authenticated user's safe information.
 * Requires valid JWT (enforced by auth middleware).
 */
async function getMe(req, res) {
  try {
    const user = await authService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found',
      });
    }

    return res.status(200).json({
      status: 'ok',
      data: user,
    });
  } catch (err) {
    console.error('[AuthController] getMe error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

module.exports = { register, login, getMe };
