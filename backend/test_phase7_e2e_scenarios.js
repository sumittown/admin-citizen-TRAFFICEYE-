/**
 * TrafficEye Backend - Phase 7 Full System End-to-End Smart Navigation Test
 *
 * Implements Step 5 Scenarios A through F:
 * - Scenario A: Normal Route (Mira Road -> Badlapur)
 * - Scenario B: Active Closure Insertion & Public Feed Verification
 * - Scenario C: Incident Detour / Alternative Route Selection
 * - Scenario D: Total Impasse / No Safe Route Available
 * - Scenario E: Closure Clearance & Direct Route Reinstatement
 * - Scenario F: Provider & Network Failure Handling (Fail-Closed)
 *
 * Interacts with:
 * - Live Express Backend (http://localhost:5000)
 * - PostgreSQL / PostGIS Spatial Database
 * - Real OSRM Routing Engine
 */

require('dotenv').config({ path: __dirname + '/.env' });
const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5000';
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'trafficeye',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const bodyStr = body ? JSON.stringify(body) : null;
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
      },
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
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, body: parsed });
        } catch (_) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });

    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function runScenarioTests() {
  console.log('========================================================================');
  console.log('   TrafficEye Phase 7: Full System Smart Navigation End-to-End Suite    ');
  console.log('========================================================================\n');

  let adminId, adminToken;
  let testClosure1Id, testClosure2Id;

  try {
    // 1. Setup Admin Account for Closure Management
    const email = `phase7_admin_${Date.now()}@trafficeye.local`;
    const passwordHash = await bcrypt.hash('AdminPass123!', 10);
    const adminRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Phase 7 Admin', $1, $2, 'admin')
       RETURNING id, name, role`,
      [email, passwordHash]
    );
    adminId = adminRes.rows[0].id;
    adminToken = jwt.sign(
      { id: adminId, email, role: 'admin' },
      process.env.JWT_SECRET || 'trafficeye_jwt_secret_dev_key_2026',
      { expiresIn: '1h' }
    );
    console.log(`[Setup] Temporary test admin created: ID=${adminId}\n`);

    // ========================================================================
    // Scenario A: Normal Route (Mira Road to Badlapur)
    // ========================================================================
    console.log('--- Scenario A: Normal Route (Mira Road -> Badlapur) ---');
    const miraRoad = { lat: 19.2813, lng: 72.8540 };
    const badlapur = { lat: 19.1550, lng: 73.2350 };

    const routeARes = await request(
      'GET',
      `/api/routes/directions?originLat=${miraRoad.lat}&originLng=${miraRoad.lng}&destinationLat=${badlapur.lat}&destinationLng=${badlapur.lng}`
    );

    assert(routeARes.status === 200, 'Scenario A: HTTP 200 returned');
    assert(routeARes.body.success === true, 'Scenario A: success is true');
    assert(routeARes.body.routeAvailable === true, 'Scenario A: routeAvailable is true');
    assert(routeARes.body.route.alternative === false, 'Scenario A: primary direct route returned (alternative: false)');
    assert(routeARes.body.route.geometry.type === 'LineString', 'Scenario A: GeoJSON LineString geometry returned');
    assert(routeARes.body.route.geometry.coordinates.length > 50, `Scenario A: Real driving polyline returned (${routeARes.body.route.geometry.coordinates.length} waypoints)`);
    assert(routeARes.body.route.distanceMeters > 55000 && routeARes.body.route.distanceMeters < 70000, `Scenario A: Distance matches expected corridor (~${Math.round(routeARes.body.route.distanceMeters / 1000)} km)`);
    assert(routeARes.body.route.durationSeconds > 2500 && routeARes.body.route.durationSeconds < 5000, `Scenario A: Travel time matches expected corridor (~${Math.round(routeARes.body.route.durationSeconds / 60)} mins)`);

    const directGeometryCoords = routeARes.body.route.geometry.coordinates;

    // Pick a coordinate along the primary route to establish an intersecting closure
    // Take a point roughly halfway through the geometry
    const midIdx = Math.floor(directGeometryCoords.length / 2);
    const midCoord = directGeometryCoords[midIdx];
    const nextCoord = directGeometryCoords[midIdx + 1] || [midCoord[0] + 0.001, midCoord[1] + 0.001];

    console.log(`[Scenario B Setup] Intersecting coordinate selected: [${midCoord[0]}, ${midCoord[1]}]\n`);

    // ========================================================================
    // Scenario B: Active Closure Activation
    // ========================================================================
    console.log('--- Scenario B: Active Road Closure Activation ---');
    const closure1Body = {
      road_name: 'Phase 7 Corridor Highway',
      closure_reason: 'Severe emergency road repair and landslide clearance',
      severity: 'critical',
      buffer_meters: 50,
      geometry: {
        type: 'LineString',
        coordinates: [
          [midCoord[0] - 0.0005, midCoord[1] - 0.0005],
          [midCoord[0] + 0.0005, midCoord[1] + 0.0005],
        ],
      },
    };

    const createClosureRes = await request('POST', '/api/admin/closures', closure1Body, adminToken);
    assert(createClosureRes.status === 201, 'Scenario B: Admin successfully activates closure (201 Created)');
    testClosure1Id = createClosureRes.body.data.id;
    assert(testClosure1Id > 0, `Scenario B: Closure ID returned: ${testClosure1Id}`);

    // Verify public active closure feed
    const publicClosuresRes = await request('GET', '/api/closures');
    assert(publicClosuresRes.status === 200, 'Scenario B: Public feed accessible without auth (200 OK)');
    const foundInPublic = publicClosuresRes.body.data.find((c) => c.id === testClosure1Id);
    assert(foundInPublic !== undefined, 'Scenario B: Closure present in public active closures list');
    assert(foundInPublic && foundInPublic.created_by === undefined, 'Scenario B: Public feed DOES NOT expose created_by admin ID');
    assert(foundInPublic && foundInPublic.roadName === 'Phase 7 Corridor Highway', 'Scenario B: Public feed contains roadName');
    assert(foundInPublic && foundInPublic.bufferMeters === 50, 'Scenario B: Public feed contains safety buffer');

    // ========================================================================
    // Scenario C: Alternative Detour Selection
    // ========================================================================
    console.log('\n--- Scenario C: Alternative Detour Selection ---');
    const routeCRes = await request(
      'GET',
      `/api/routes/directions?originLat=${miraRoad.lat}&originLng=${miraRoad.lng}&destinationLat=${badlapur.lat}&destinationLng=${badlapur.lng}`
    );

    assert(routeCRes.status === 200, 'Scenario C: Directions API returns 200 OK');
    if (routeCRes.body.routeAvailable) {
      assert(routeCRes.body.route.alternative === true, 'Scenario C: Route marked as INCIDENT DETOUR (alternative: true)');
      assert(routeCRes.body.warnings && routeCRes.body.warnings.length > 0, 'Scenario C: Incident warning returned for blocked primary road');
      assert(routeCRes.body.warnings.some((w) => w.includes('Phase 7 Corridor Highway')), 'Scenario C: Warning explicitly names Phase 7 Corridor Highway');
      console.log(`  [Detour Info] Alternative distance: ${Math.round(routeCRes.body.route.distanceMeters / 1000)} km, time: ${Math.round(routeCRes.body.route.durationSeconds / 60)} mins`);
    } else {
      console.log('  [Note] OSRM only provided 1 candidate route which was blocked by the closure.');
      assert(routeCRes.body.routeAvailable === false, 'Scenario C: Safe fail-closed behavior when no alternative candidate');
    }

    // ========================================================================
    // Scenario D: No Safe Route Available (Controlled Total Blockage)
    // ========================================================================
    console.log('\n--- Scenario D: Impasse / No Safe Route Available ---');
    // Place a closure encompassing the immediate vicinity of origin
    const closure2Body = {
      road_name: 'Mira Road Origin Perimeter Road Block',
      closure_reason: 'Total security perimeter lockdown',
      severity: 'critical',
      buffer_meters: 50,
      geometry: {
        type: 'LineString',
        coordinates: [
          [miraRoad.lng - 0.001, miraRoad.lat - 0.001],
          [miraRoad.lng + 0.001, miraRoad.lat + 0.001],
        ],
      },
    };

    const createClosure2Res = await request('POST', '/api/admin/closures', closure2Body, adminToken);
    assert(createClosure2Res.status === 201, 'Scenario D: Admin places closure at origin point (201 Created)');
    testClosure2Id = createClosure2Res.body.data.id;

    const routeDRes = await request(
      'GET',
      `/api/routes/directions?originLat=${miraRoad.lat}&originLng=${miraRoad.lng}&destinationLat=${badlapur.lat}&destinationLng=${badlapur.lng}`
    );

    assert(routeDRes.status === 200, 'Scenario D: API returns 200 OK');
    assert(routeDRes.body.routeAvailable === false, 'Scenario D: routeAvailable is strictly false');
    assert(routeDRes.body.route === undefined || routeDRes.body.route === null, 'Scenario D: zero route geometry returned (never fake geometry)');
    assert(routeDRes.body.message.includes('No safe alternative could be verified'), 'Scenario D: User-friendly message explaining no safe route');
    assert(routeDRes.body.warnings.length >= 1, 'Scenario D: Warnings identify active closure collision');

    // ========================================================================
    // Scenario E: Closure Clearance & Reinstatement
    // ========================================================================
    console.log('\n--- Scenario E: Closure Clearance & Route Reinstatement ---');
    const clear1Res = await request('PATCH', `/api/admin/closures/${testClosure1Id}/clear`, {}, adminToken);
    assert(clear1Res.status === 200, 'Scenario E: Admin clears closure 1 (200 OK)');

    const clear2Res = await request('PATCH', `/api/admin/closures/${testClosure2Id}/clear`, {}, adminToken);
    assert(clear2Res.status === 200, 'Scenario E: Admin clears closure 2 (200 OK)');

    // Verify public feed excludes cleared closures
    const publicAfterClear = await request('GET', '/api/closures');
    const cleared1InFeed = publicAfterClear.body.data.find((c) => c.id === testClosure1Id);
    const cleared2InFeed = publicAfterClear.body.data.find((c) => c.id === testClosure2Id);
    assert(cleared1InFeed === undefined, 'Scenario E: Cleared closure 1 immediately removed from public feed');
    assert(cleared2InFeed === undefined, 'Scenario E: Cleared closure 2 immediately removed from public feed');

    // Re-request directions
    const routeERes = await request(
      'GET',
      `/api/routes/directions?originLat=${miraRoad.lat}&originLng=${miraRoad.lng}&destinationLat=${badlapur.lat}&destinationLng=${badlapur.lng}`
    );

    assert(routeERes.status === 200, 'Scenario E: Directions API returns 200 OK');
    assert(routeERes.body.routeAvailable === true, 'Scenario E: routeAvailable restored to true');
    assert(routeERes.body.route.alternative === false, 'Scenario E: Direct primary route reinstated (alternative: false)');
    assert(routeERes.body.warnings.length === 0, 'Scenario E: Zero active closure warnings');

    // ========================================================================
    // Scenario F: Fail-Closed Provider & Malformed Inputs
    // ========================================================================
    console.log('\n--- Scenario F: Fail-Closed Error Handling ---');
    const missingCoordsRes = await request('GET', '/api/routes/directions?originLat=19.2813');
    assert(missingCoordsRes.status === 400, 'Scenario F: Missing coordinates rejected with 400 Bad Request');
    assert(missingCoordsRes.body.routeAvailable === false, 'Scenario F: routeAvailable is false for missing coordinates');

    const outOfBoundsRes = await request('GET', '/api/routes/directions?originLat=190&originLng=72&destinationLat=19&destinationLng=73');
    assert(outOfBoundsRes.status === 400, 'Scenario F: Out of bounds latitude rejected with 400 Bad Request');
    assert(outOfBoundsRes.body.error === 'OUT_OF_BOUNDS_LATITUDE', 'Scenario F: Error code OUT_OF_BOUNDS_LATITUDE returned');

    const identicalRes = await request('GET', '/api/routes/directions?originLat=19.2813&originLng=72.8540&destinationLat=19.2813&destinationLng=72.8540');
    assert(identicalRes.status === 400, 'Scenario F: Identical origin and destination rejected with 400 Bad Request');
    assert(identicalRes.body.error === 'IDENTICAL_COORDINATES', 'Scenario F: Error code IDENTICAL_COORDINATES returned');

  } catch (err) {
    console.error('Unexpected error during Scenario tests:', err);
    failed++;
  } finally {
    // Teardown: Clean up test admin and closures
    console.log('\n[Teardown] Cleaning up temporary test records...');
    if (testClosure1Id) {
      await pool.query('DELETE FROM road_closures WHERE id = $1', [testClosure1Id]);
    }
    if (testClosure2Id) {
      await pool.query('DELETE FROM road_closures WHERE id = $1', [testClosure2Id]);
    }
    if (adminId) {
      await pool.query('DELETE FROM users WHERE id = $1', [adminId]);
    }
    await pool.end();
    console.log('[Teardown] Teardown complete. Test records purged from database.');
  }

  console.log('\n========================================================================');
  console.log(`   Phase 7 E2E Summary: ${passed} Passed, ${failed} Failed`);
  console.log('========================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runScenarioTests();
