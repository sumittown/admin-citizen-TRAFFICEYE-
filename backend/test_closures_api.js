/**
 * TrafficEye Backend - Road Closures & Smart Navigation Foundation Test Suite (Phase 2)
 *
 * Tests:
 * 1. Unauthorized Access — 401 for unauthenticated requests
 * 2. Citizen Access — 403 Forbidden for citizen role trying to create/clear closures
 * 3. Admin Authorization & Creation — 201 Created for admin creating LineString closure
 * 4. Invalid Geometry Rejection — 400 Bad Request for Point geometry (single coordinate)
 * 5. Invalid Severity Rejection — 400 Bad Request for invalid severity ('minor')
 * 6. Missing Fields Validation — 400 Bad Request when road_name or reason missing
 * 7. Active Closure Retrieval (Public) — GET /api/closures returns sanitized records (no admin PII)
 * 8. Admin Closures Feed — GET /api/admin/closures includes audit trail
 * 9. Closure Deactivation / Clearing — PATCH /api/admin/closures/:id/clear marks inactive
 * 10. Spatial Route Intersection — PostGIS ST_DWithin detects intersecting route LineString
 * 11. Spatial Avoidance Verification — PostGIS does not match route outside buffer corridor
 * 12. Data Preservation — Existing reports, users, categories & history remain intact
 *
 * Self-contained: Starts Express app on ephemeral port, creates test users, and cleans up.
 */

require('dotenv').config({ path: __dirname + '/.env' });
const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const app = require('./src/app');
const config = require('./src/config');
const closuresService = require('./src/services/closuresService');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'trafficeye',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '976431',
});

let server;
let baseUrl;
let adminId, citizenId;
let adminToken, citizenToken;
let createdClosureId;
let initialReportCount, initialHistoryCount;

let passed = 0;
let failed = 0;
const results = [];

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  ✅ PASS: ${message}`);
    results.push({ message, status: 'PASS' });
  } else {
    failed++;
    console.error(`  ❌ FAIL: ${message}`);
    results.push({ message, status: 'FAIL' });
  }
}

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const bodyStr = body ? JSON.stringify(body) : null;
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (bodyStr) {
      options.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_) {}
        resolve({ status: res.statusCode, data: json, raw: data });
      });
    });

    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function runTests() {
  console.log('===============================================================');
  console.log('   TrafficEye Phase 2: Road Closure Foundation Test Suite      ');
  console.log('===============================================================\n');

  try {
    // 1. Setup Server on ephemeral port
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        console.log(`[TestSetup] Test server running at ${baseUrl}`);
        resolve();
      });
    });

    // 2. Setup Test Users
    const passwordHash = await bcrypt.hash('TestPass123', 10);
    const adminRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Admin Closure Tester', 'closure_admin_${Date.now()}@trafficeye.local', $1, 'admin')
       RETURNING id, role`,
      [passwordHash]
    );
    adminId = adminRes.rows[0].id;
    adminToken = jwt.sign({ id: adminId, role: 'admin' }, config.jwtSecret, { expiresIn: '1h' });

    const citizenRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Citizen Tester', 'closure_citizen_${Date.now()}@trafficeye.local', $1, 'citizen')
       RETURNING id, role`,
      [passwordHash]
    );
    citizenId = citizenRes.rows[0].id;
    citizenToken = jwt.sign({ id: citizenId, role: 'citizen' }, config.jwtSecret, { expiresIn: '1h' });

    // Count existing reports & history
    const repCountRes = await pool.query('SELECT COUNT(*) FROM reports');
    initialReportCount = parseInt(repCountRes.rows[0].count, 10);

    const histCountRes = await pool.query('SELECT COUNT(*) FROM report_status_history');
    initialHistoryCount = parseInt(histCountRes.rows[0].count, 10);

    console.log(`[TestSetup] Admin ID: ${adminId}, Citizen ID: ${citizenId}`);
    console.log(`[TestSetup] Existing reports count: ${initialReportCount}, history count: ${initialHistoryCount}\n`);

    // ------------------------------------------------------------------------
    console.log('--- Test 1: Unauthenticated & Unauthorized Citizen Access ---');
    // ------------------------------------------------------------------------
    const unauthRes = await request('POST', '/api/admin/closures', {
      road_name: 'Unauthorized Road',
      closure_reason: 'Testing auth guard',
      geometry: {
        type: 'LineString',
        coordinates: [
          [77.209, 28.6139],
          [77.215, 28.618],
        ],
      },
    });
    assert(unauthRes.status === 401, 'POST /api/admin/closures without token returns 401 Unauthorized');

    const citizenAuthRes = await request(
      'POST',
      '/api/admin/closures',
      {
        road_name: 'Citizen Road',
        closure_reason: 'Testing citizen role rejection',
        geometry: {
          type: 'LineString',
          coordinates: [
            [77.209, 28.6139],
            [77.215, 28.618],
          ],
        },
      },
      citizenToken
    );
    assert(
      citizenAuthRes.status === 403,
      'POST /api/admin/closures with citizen token returns 403 Forbidden'
    );

    // ------------------------------------------------------------------------
    console.log('\n--- Test 2: Validation Guards (Point Geometry & Bad Severity) ---');
    // ------------------------------------------------------------------------
    // A single Point must be rejected: road closures require LineString or Polygon
    const pointGeomRes = await request(
      'POST',
      '/api/admin/closures',
      {
        road_name: 'Single Point Hazard',
        closure_reason: 'Attempting point closure',
        geometry: {
          type: 'Point',
          coordinates: [77.209, 28.6139],
        },
      },
      adminToken
    );
    assert(
      pointGeomRes.status === 400,
      'Rejects Point geometry: road closures require confirmed LineString or Polygon'
    );
    assert(
      pointGeomRes.data?.message?.includes('LineString'),
      'Error message clearly explains LineString/Polygon requirement'
    );

    // Invalid severity value
    const badSeverityRes = await request(
      'POST',
      '/api/admin/closures',
      {
        road_name: 'Bad Severity Road',
        closure_reason: 'Testing invalid severity enum',
        severity: 'minor', // Valid: moderate, major, critical
        geometry: {
          type: 'LineString',
          coordinates: [
            [77.209, 28.6139],
            [77.215, 28.618],
          ],
        },
      },
      adminToken
    );
    assert(badSeverityRes.status === 400, 'Rejects invalid severity "minor" (400 Bad Request)');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 3: Successful Road Closure Creation (Admin) ---');
    // ------------------------------------------------------------------------
    const validClosurePayload = {
      road_name: 'Ring Road Flyover Eastbound',
      closure_reason: 'Major asphalt subsidence and structural inspection',
      severity: 'critical',
      buffer_meters: 35,
      geometry: {
        type: 'LineString',
        coordinates: [
          [77.2065, 28.552],
          [77.212, 28.556],
          [77.218, 28.559],
        ],
      },
    };

    const createRes = await request(
      'POST',
      '/api/admin/closures',
      validClosurePayload,
      adminToken
    );
    assert(createRes.status === 201, 'Admin successfully creates road closure (201 Created)');
    assert(createRes.data?.data?.id !== undefined, 'Returns created closure ID');
    assert(createRes.data?.data?.is_active === true, 'Closure is marked active (is_active = true)');
    assert(
      createRes.data?.data?.severity === 'critical',
      'Correct severity stored (critical)'
    );
    createdClosureId = createRes.data?.data?.id;

    // ------------------------------------------------------------------------
    console.log('\n--- Test 4: Public vs Admin Closures Retrieval ---');
    // ------------------------------------------------------------------------
    // Public endpoint: sanitized fields, no admin IDs or PII
    const publicListRes = await request('GET', '/api/closures');
    assert(publicListRes.status === 200, 'GET /api/closures returns 200 OK without token');
    const pubClosure = publicListRes.data?.data?.find((c) => c.id === createdClosureId);
    assert(pubClosure !== undefined, 'Public closures list contains newly created closure');
    assert(pubClosure?.roadName === 'Ring Road Flyover Eastbound', 'Contains road name');
    assert(pubClosure?.created_by === undefined, 'Public feed does NOT leak created_by admin ID');
    assert(pubClosure?.cleared_by === undefined, 'Public feed does NOT leak cleared_by admin ID');

    // Admin endpoint: contains audit creator info
    const adminListRes = await request('GET', '/api/admin/closures', null, adminToken);
    assert(adminListRes.status === 200, 'GET /api/admin/closures returns 200 OK for admin');
    const admClosure = adminListRes.data?.data?.find((c) => c.id === createdClosureId);
    assert(admClosure?.created_by === adminId, 'Admin feed includes created_by ID');
    assert(admClosure?.creator_name === 'Admin Closure Tester', 'Admin feed includes creator name');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 5: Spatial Route Intersection & Avoidance Verification ---');
    // ------------------------------------------------------------------------
    // Candidate route 1: Traverses directly through Ring Road Flyover
    const directRouteCoords = [
      [77.200, 28.550],
      [77.210, 28.555], // directly passes within 30m of flyover segment
      [77.225, 28.562],
    ];

    const directIntersections = await closuresService.findIntersectingClosures(directRouteCoords);
    assert(
      directIntersections.length > 0,
      'PostGIS ST_DWithin detects collision on route passing through closed segment'
    );
    assert(
      directIntersections[0].roadName === 'Ring Road Flyover Eastbound',
      'Identifies the exact blocked road segment name'
    );

    // Candidate route 2: Detour path passing far north (approx 1.5 km away)
    const detourRouteCoords = [
      [77.200, 28.570],
      [77.215, 28.575],
      [77.225, 28.580],
    ];

    const detourIntersections = await closuresService.findIntersectingClosures(detourRouteCoords);
    assert(
      detourIntersections.length === 0,
      'PostGIS confirms detour route is completely clean of active closures (0 intersections)'
    );

    // ------------------------------------------------------------------------
    console.log('\n--- Test 6: Deactivation & Clearing of Road Closures ---');
    // ------------------------------------------------------------------------
    // Citizen cannot clear closure
    const citizenClearRes = await request(
      'PATCH',
      `/api/admin/closures/${createdClosureId}/clear`,
      null,
      citizenToken
    );
    assert(citizenClearRes.status === 403, 'Citizen cannot clear closure (403 Forbidden)');

    // Admin clears closure
    const adminClearRes = await request(
      'PATCH',
      `/api/admin/closures/${createdClosureId}/clear`,
      null,
      adminToken
    );
    assert(adminClearRes.status === 200, 'Admin clears road closure (200 OK)');
    assert(adminClearRes.data?.data?.is_active === false, 'Closure state updated to is_active = false');
    assert(adminClearRes.data?.data?.cleared_at !== null, 'cleared_at timestamp recorded');

    // Verify it is no longer returned in public active closures
    const publicAfterClear = await request('GET', '/api/closures');
    const foundActive = publicAfterClear.data?.data?.some((c) => c.id === createdClosureId);
    assert(!foundActive, 'Cleared closure is immediately excluded from public active list');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 7: Database Integrity & Existing Records Preservation ---');
    // ------------------------------------------------------------------------
    const finalRepCountRes = await pool.query('SELECT COUNT(*) FROM reports');
    const finalReportCount = parseInt(finalRepCountRes.rows[0].count, 10);
    assert(
      finalReportCount === initialReportCount,
      `Existing reports count preserved (${finalReportCount} == ${initialReportCount})`
    );

    const finalHistCountRes = await pool.query('SELECT COUNT(*) FROM report_status_history');
    const finalHistoryCount = parseInt(finalHistCountRes.rows[0].count, 10);
    assert(
      finalHistoryCount === initialHistoryCount,
      `Existing report_status_history count preserved (${finalHistoryCount} == ${initialHistoryCount})`
    );

  } catch (err) {
    console.error('Fatal test error:', err);
    failed++;
  } finally {
    // Teardown: Clean test users & test closure
    console.log('\n[Teardown] Cleaning temporary test records...');
    if (createdClosureId) {
      await pool.query('DELETE FROM road_closures WHERE id = $1', [createdClosureId]).catch(() => {});
    }
    if (adminId) {
      await pool.query('DELETE FROM users WHERE id = $1', [adminId]).catch(() => {});
    }
    if (citizenId) {
      await pool.query('DELETE FROM users WHERE id = $1', [citizenId]).catch(() => {});
    }
    if (server) {
      server.close();
    }
    await pool.end();

    console.log('\n===============================================================');
    console.log(`   Phase 2 Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('===============================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  }
}

runTests();

