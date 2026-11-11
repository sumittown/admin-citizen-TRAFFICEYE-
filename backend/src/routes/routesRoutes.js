/**
 * TrafficEye Backend - Routes & Smart Navigation Router
 *
 * Mounts:
 * - GET /api/routes/directions -> routingController.getDirections
 */

const express = require('express');
const router = express.Router();
const routingController = require('../controllers/routingController');

// GET /api/routes/directions
router.get('/directions', routingController.getDirections);

module.exports = router;
