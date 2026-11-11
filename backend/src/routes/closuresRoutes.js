/**
 * TrafficEye Backend - Public Closures Routes
 *
 * Exposes active road closures publicly for mapping and awareness.
 * Sanitized to never leak admin user IDs or PII.
 */

const express = require('express');
const router = express.Router();
const closuresController = require('../controllers/closuresController');

// GET /api/closures - List all currently active road closures
router.get('/', closuresController.getPublicActiveClosures);

module.exports = router;

