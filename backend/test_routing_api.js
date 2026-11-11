/**
 * TrafficEye Backend - Routing & Smart Navigation Test Suite (Phase 3)
 *
 * Implements the 15 required automated test scenarios:
 * 1. Valid origin and destination coordinates
 * 2. Missing coordinates validation
 * 3. Invalid latitude and longitude bounds/types
 * 4. Identical origin and destination rejection
 * 5. Routing provider unavailable handling (503)
 * 6. Routing provider timeout handling (504)
 * 7. Valid route with no closures
 * 8. Route intersecting an active closure
 * 9. Route intersecting a closure buffer
 * 10. Alternative route available and validated
 * 11. All candidate routes blocked (routeAvailable: false)
 * 12. Cleared closure no longer blocks a route
 * 13. Invalid routing provider geometry rejection (502)
 * 14. Malformed provider response handling (502)
 * 15. SQL parameterization and safe error handling
 *
 * Fully deterministic: Spins up an Express test server and a mock routing
 * provider on ephemeral ports. Interacts with PostgreSQL/PostGIS for genuine
 * spatial validation. Teardown cleans all test records.
 */

require('dotenv').config({ path: __dirname + '/.env' });
const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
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

let testAppServer;
let mockRoutingServer;
let testAppBaseUrl;
let mockRoutingBaseUrl;

let adminUserId;
let closureId1, closureId2;

let mockRouteMode = 'normal'; // 'normal', 'timeout', 'unavailable', 'malformed', 'invalid_geom', 'both_blocked'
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

function request(method, path) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, testAppBaseUrl);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };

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
    req.end();
  });
}

// ---------------- Mock Routing Provider Setup ----------------
function createMockRoutingServer() {
  return http.createServer((req, res) => {
    if (mockRouteMode === 'timeout') {
      // Delay response beyond timeoutMs (configured to 500ms in tests)
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: 'Ok', routes: [] }));
      }, 900);
      return;
    }

    if (mockRouteMode === 'unavailable') {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      res.end('503 Service Unavailable');
      return;
    }

    if (mockRouteMode === 'malformed') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"code": "Ok", "routes": [ INVALID JSON CONTENT ');
      return;
    }

    if (mockRouteMode === 'invalid_geom') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          code: 'Ok',
          routes: [
            {
              distance: 5000,
              duration: 600,
              geometry: {
                type: 'Point', // Invalid! Routes must be LineString
                coordinates: [77.209, 28.6139],
              },
            },
          ],
        })
      );
      return;
    }

    // Default: 'normal' routing mode
    // Candidate 1 (Direct): Passes through Ring Road Flyover segment [77.210, 28.555]
    // Candidate 2 (Alternative Detour): Bypasses north through Barapullah [77.215, 28.575]
    // Candidate 3 (Alternative 2): Bypasses south through Outer Ring Road [77.215, 28.535]
    let candidateRoutes = [
      {
        distance: 8200,
        duration: 900,
        geometry: {
          type: 'LineString',
          coordinates: [
            [77.200, 28.550],
            [77.210, 28.555], // directly passes flyover closure
            [77.225, 28.562],
          ],
        },
      },
      {
        distance: 9800,
        duration: 1080,
        geometry: {
          type: 'LineString',
          coordinates: [
            [77.200, 28.570],
            [77.215, 28.575], // clean detour path
            [77.225, 28.580],
          ],
        },
      },
    ];

    if (mockRouteMode === 'both_blocked') {
      // Both routes pass through blocked segments
      candidateRoutes = [
        {
          distance: 8200,
          duration: 900,
          geometry: {
            type: 'LineString',
            coordinates: [
              [77.200, 28.550],
              [77.210, 28.555], // blocks on closure 1 (Flyover)
              [77.225, 28.562],
            ],
          },
        },
        {
          distance: 9500,
          duration: 1100,
          geometry: {
            type: 'LineString',
            coordinates: [
              [77.240, 28.580],
              [77.250, 28.585], // blocks on closure 2 (Mathura Rd)
              [77.260, 28.590],
            ],
          },
        },
      ];
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        code: 'Ok',
        routes: candidateRoutes,
      })
    );
  });
}

async function runTests() {
  console.log('========================================================================');
  console.log('   TrafficEye Phase 3: Smart Navigation & Routing API Test Suite        ');
  console.log('========================================================================\n');

  try {
    // 1. Start mock routing provider
    mockRoutingServer = createMockRoutingServer();
    await new Promise((resolve) => {
      mockRoutingServer.listen(0, '127.0.0.1', () => {
        const port = mockRoutingServer.address().port;
        mockRoutingBaseUrl = `http://127.0.0.1:${port}`;
        console.log(`[TestSetup] Mock OSRM server running at ${mockRoutingBaseUrl}`);
        resolve();
      });
    });

    // Configure config.routing to use mock provider with 500ms timeout
    config.routing.baseUrl = mockRoutingBaseUrl;
    config.routing.timeoutMs = 500;
    config.routing.providerName = 'OSRM-TestEngine';

    // 2. Start Express app server
    testAppServer = http.createServer(app);
    await new Promise((resolve) => {
      testAppServer.listen(0, '127.0.0.1', () => {
        const port = testAppServer.address().port;
        testAppBaseUrl = `http://127.0.0.1:${port}`;
        console.log(`[TestSetup] TrafficEye API server running at ${testAppBaseUrl}\n`);
        resolve();
      });
    });

    // 3. Create Admin user for closure insertion
    const passwordHash = await bcrypt.hash('TestPass123', 10);
    const adminRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Routing Test Admin', 'routing_admin_${Date.now()}@trafficeye.local', $1, 'admin')
       RETURNING id`,
      [passwordHash]
    );
    adminUserId = adminRes.rows[0].id;

    // ------------------------------------------------------------------------
    console.log('--- Test 1: Valid Origin and Destination ---');
    // ------------------------------------------------------------------------
    mockRouteMode = 'normal';
    const t1 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t1.status === 200, 'Returns 200 OK for valid coordinates');
    assert(t1.data?.success === true, 'Response contains success: true');
    assert(t1.data?.routeAvailable === true, 'Response contains routeAvailable: true');
    assert(t1.data?.route?.geometry?.type === 'LineString', 'Returns valid GeoJSON LineString');
    assert(t1.data?.route?.provider === 'OSRM-TestEngine', 'Returns configured provider name');
    assert(typeof t1.data?.route?.distanceMeters === 'number', 'Returns distanceMeters');
    assert(typeof t1.data?.route?.durationSeconds === 'number', 'Returns durationSeconds');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 2: Missing Coordinates Validation ---');
    // ------------------------------------------------------------------------
    const t2 = await request('GET', '/api/routes/directions?originLat=28.550&originLng=77.200');
    assert(t2.status === 400, 'Returns 400 Bad Request when destination coordinates missing');
    assert(t2.data?.error === 'MISSING_COORDINATES', 'Identifies MISSING_COORDINATES error code');
    assert(t2.data?.routeAvailable === false, 'routeAvailable is false');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 3: Invalid Latitude and Longitude ---');
    // ------------------------------------------------------------------------
    const t3a = await request(
      'GET',
      '/api/routes/directions?originLat=120.5&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t3a.status === 400, 'Rejects latitude > 90 degrees (400 Bad Request)');
    assert(t3a.data?.error === 'OUT_OF_BOUNDS_LATITUDE', 'Identifies OUT_OF_BOUNDS_LATITUDE');

    const t3b = await request(
      'GET',
      '/api/routes/directions?originLat=28.55&originLng=-195.0&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t3b.status === 400, 'Rejects longitude < -180 degrees (400 Bad Request)');
    assert(t3b.data?.error === 'OUT_OF_BOUNDS_LONGITUDE', 'Identifies OUT_OF_BOUNDS_LONGITUDE');

    const t3c = await request(
      'GET',
      '/api/routes/directions?originLat=not_a_number&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t3c.status === 400, 'Rejects non-numeric coordinate values (400 Bad Request)');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 4: Identical Origin and Destination ---');
    // ------------------------------------------------------------------------
    const t4 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.550&destinationLng=77.200'
    );
    assert(t4.status === 400, 'Rejects identical origin and destination coordinates (400 Bad Request)');
    assert(t4.data?.error === 'IDENTICAL_COORDINATES', 'Identifies IDENTICAL_COORDINATES');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 5: Routing Provider Unavailable ---');
    // ------------------------------------------------------------------------
    mockRouteMode = 'unavailable';
    const t5 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t5.status === 503, 'Returns 503 Service Unavailable when routing provider is down');
    assert(t5.data?.error === 'ROUTING_PROVIDER_UNAVAILABLE', 'Returns ROUTING_PROVIDER_UNAVAILABLE error');
    assert(t5.data?.routeAvailable === false, 'routeAvailable is false (never fabricates geometry)');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 6: Routing Provider Timeout ---');
    // ------------------------------------------------------------------------
    mockRouteMode = 'timeout';
    const t6 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t6.status === 504, 'Returns 504 Gateway Timeout when provider exceeds timeout');
    assert(t6.data?.error === 'ROUTING_PROVIDER_TIMEOUT', 'Returns ROUTING_PROVIDER_TIMEOUT error');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 7: Valid Route with No Closures ---');
    // ------------------------------------------------------------------------
    mockRouteMode = 'normal';
    // Ensure no closures in test area initially
    const t7 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t7.status === 200, 'Returns 200 OK when path is clear');
    assert(t7.data?.routeAvailable === true, 'routeAvailable is true');
    assert(t7.data?.route?.alternative === false, 'Direct primary route is selected (alternative: false)');
    assert(Array.isArray(t7.data?.warnings) && t7.data.warnings.length === 0, 'Zero warnings for clear path');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 8: Route Intersecting an Active Closure ---');
    // ------------------------------------------------------------------------
    // Insert Closure 1 directly along Candidate 1: Ring Road Flyover segment [77.208, 28.554] -> [77.212, 28.556]
    const c1 = await closuresService.createClosure({
      road_name: 'Ring Road Flyover Eastbound',
      closure_reason: 'Emergency bridge expansion joint repair',
      severity: 'critical',
      buffer_meters: 25,
      created_by: adminUserId,
      geometry: {
        type: 'LineString',
        coordinates: [
          [77.208, 28.554],
          [77.212, 28.556],
        ],
      },
    });
    closureId1 = c1.id;

    // Detect intersection directly via PostGIS
    const directCoords = [
      [77.200, 28.550],
      [77.210, 28.555],
      [77.225, 28.562],
    ];
    const intersections = await closuresService.findIntersectingClosures(directCoords);
    assert(intersections.length > 0, 'PostGIS ST_DWithin detects route intersecting closed segment');
    assert(intersections[0].roadName === 'Ring Road Flyover Eastbound', 'Identifies exact blocked road name');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 9: Route Intersecting a Closure Buffer ---');
    // ------------------------------------------------------------------------
    // Route passing 20 meters away from closure geometry (within 25m buffer_meters)
    // 0.00018 deg lat ~ 20 meters
    const nearBufferCoords = [
      [77.200, 28.550],
      [77.210, 28.55518], // ~20m offset
      [77.225, 28.562],
    ];
    const bufferIntersections = await closuresService.findIntersectingClosures(nearBufferCoords);
    assert(
      bufferIntersections.length > 0,
      'PostGIS geography distance calculation correctly catches route within closure buffer_meters'
    );

    // ------------------------------------------------------------------------
    console.log('\n--- Test 10: Alternative Route Available and Validated ---');
    // ------------------------------------------------------------------------
    // Candidate 1 is blocked by Closure 1, but Candidate 2 bypasses north (clean)
    mockRouteMode = 'normal';
    const t10 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t10.status === 200, 'Returns 200 OK when safe alternative detour is found');
    assert(t10.data?.routeAvailable === true, 'routeAvailable is true for validated detour');
    assert(t10.data?.route?.alternative === true, 'Flags route as alternative detour (alternative: true)');
    assert(
      t10.data?.warnings[0]?.includes('Ring Road Flyover Eastbound'),
      'Warning explicitly names the blocked primary road segment'
    );
    assert(
      t10.data?.warnings[0]?.includes('alternative detour selected'),
      'Warning confirms safe alternative was selected'
    );

    // ------------------------------------------------------------------------
    console.log('\n--- Test 11: All Candidate Routes Blocked ---');
    // ------------------------------------------------------------------------
    // Insert Closure 2 on the detour path as well
    const c2 = await closuresService.createClosure({
      road_name: 'Mathura Road Southbound',
      closure_reason: 'Severe culvert wash away',
      severity: 'critical',
      buffer_meters: 30,
      created_by: adminUserId,
      geometry: {
        type: 'LineString',
        coordinates: [
          [77.245, 28.582],
          [77.255, 28.588],
        ],
      },
    });
    closureId2 = c2.id;

    mockRouteMode = 'both_blocked';
    const t11 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t11.status === 200, 'Returns 200 OK with clear status when all routes blocked');
    assert(t11.data?.routeAvailable === false, 'routeAvailable is false when no safe route exists');
    assert(t11.data?.route === undefined, 'Does NOT return fake or unverified route geometry');
    assert(
      t11.data?.message?.includes('No safe alternative could be verified'),
      'Clear user-facing message explaining no safe path'
    );
    assert(t11.data?.warnings.length === 2, 'Lists closure warnings for every blocked candidate');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 12: Cleared Closure No Longer Blocks Route ---');
    // ------------------------------------------------------------------------
    // Clear Closure 1 (Flyover)
    await closuresService.clearClosure(closureId1, adminUserId);

    // Now Candidate 1 is clean again!
    mockRouteMode = 'normal';
    const t12 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t12.status === 200, 'Returns 200 OK after closure clearance');
    assert(t12.data?.routeAvailable === true, 'routeAvailable is true after closure is cleared');
    assert(t12.data?.route?.alternative === false, 'Direct primary route is reinstated (alternative: false)');
    assert(t12.data?.warnings.length === 0, 'Zero warnings after closure is cleared');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 13: Invalid Routing Provider Geometry ---');
    // ------------------------------------------------------------------------
    mockRouteMode = 'invalid_geom';
    const t13 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t13.status === 502, 'Returns 502 Bad Gateway when provider geometry is invalid');
    assert(t13.data?.error === 'INVALID_PROVIDER_GEOMETRY', 'Identifies INVALID_PROVIDER_GEOMETRY');
    assert(t13.data?.routeAvailable === false, 'routeAvailable is false');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 14: Malformed Provider Response ---');
    // ------------------------------------------------------------------------
    mockRouteMode = 'malformed';
    const t14 = await request(
      'GET',
      '/api/routes/directions?originLat=28.550&originLng=77.200&destinationLat=28.562&destinationLng=77.225'
    );
    assert(t14.status === 502, 'Returns 502 Bad Gateway when provider returns malformed JSON');
    assert(t14.data?.error === 'MALFORMED_PROVIDER_RESPONSE', 'Identifies MALFORMED_PROVIDER_RESPONSE');

    // ------------------------------------------------------------------------
    console.log('\n--- Test 15: SQL Parameterization & Safe Error Handling ---');
    // ------------------------------------------------------------------------
    // Attempt SQL injection in coordinate queries
    const t15 = await request(
      'GET',
      "/api/routes/directions?originLat=28.550'%20OR%201=1--&originLng=77.200&destinationLat=28.562&destinationLng=77.225"
    );
    assert(t15.status === 400, 'Rejects SQL injection payload in query parameters (400 Bad Request)');
    assert(t15.data?.error === 'INVALID_COORDINATES', 'Safely catches invalid numeric conversion');
    assert(!t15.raw.includes('syntax error'), 'Zero SQL syntax errors leaked in response');

  } catch (err) {
    console.error('Fatal test error:', err);
    failed++;
  } finally {
    // Teardown
    console.log('\n[Teardown] Cleaning test database records and closing servers...');
    if (closureId1) {
      await pool.query('DELETE FROM road_closures WHERE id = $1', [closureId1]).catch(() => {});
    }
    if (closureId2) {
      await pool.query('DELETE FROM road_closures WHERE id = $1', [closureId2]).catch(() => {});
    }
    if (adminUserId) {
      await pool.query('DELETE FROM users WHERE id = $1', [adminUserId]).catch(() => {});
    }

    if (testAppServer) testAppServer.close();
    if (mockRoutingServer) mockRoutingServer.close();
    await pool.end();

    console.log('\n========================================================================');
    console.log(`   Phase 3 Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('========================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  }
}

runTests();

