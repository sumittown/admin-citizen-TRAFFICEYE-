/**
 * TrafficEye Backend - Nearby Reports API Regression Test Suite
 * Phase 7.5: Modernized with JWT Authentication
 *
 * Tests the GET /api/reports/nearby endpoint including:
 * - Authentication enforcement (401 when unauthenticated / invalid token)
 * - Valid nearby search (report within radius)
 * - Very small radius (excludes report)
 * - Invalid latitude, longitude, radius
 * - Missing parameters
 * - Distance in meters verification
 * - Nearest-first ordering with multiple reports
 * - Complete response field verification
 * - Regressions on health, reports list, and report detail endpoints
 *
 * Creates dedicated temporary test citizen via /api/auth/register,
 * attaches JWT Bearer token to all protected requests,
 * and thoroughly cleans up all test records afterward.
 */

require('dotenv').config();
const { Pool } = require('pg');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5000';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'trafficeye',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '976431',
});

// Test state
let testUserId = null;
let testUserEmail = null;
let authToken = null;
const testReportIds = [];

// ========== HELPER FUNCTIONS ==========

async function request(method, path, body = null, token = authToken) {
  const url = `${BASE_URL}${path}`;
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }
  if (body) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(url, options);
  let data;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }
  return { status: res.status, data };
}

function log(testName, passed, details = '') {
  const icon = passed ? '✅' : '❌';
  console.log(`${icon} ${testName}${details ? ' — ' + details : ''}`);
  return passed;
}

// ========== SETUP: Register dedicated test citizen and create test reports ==========

async function setup() {
  console.log('\n========== SETUP: Modernized Phase 7.5 ==========');

  const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  testUserEmail = `test_nearby_${uniqueSuffix}@trafficeye.local`;
  const testPassword = 'Password123!';

  // Clean up any stale user with this email just in case
  await pool.query('DELETE FROM users WHERE email = $1', [testUserEmail]);

  // Register dedicated temporary citizen account via existing registration endpoint
  const regRes = await request('POST', '/api/auth/register', {
    name: `Nearby Test Citizen ${uniqueSuffix}`,
    email: testUserEmail,
    password: testPassword,
  }, null);

  if (regRes.status !== 201 || !regRes.data?.data?.id) {
    throw new Error(`Failed to register test citizen: ${JSON.stringify(regRes.data)}`);
  }
  testUserId = regRes.data.data.id;

  // Obtain valid JWT token via login endpoint
  const loginRes = await request('POST', '/api/auth/login', {
    email: testUserEmail,
    password: testPassword,
  }, null);

  if (loginRes.status !== 200 || !loginRes.data?.data?.token) {
    throw new Error(`Failed to log in test citizen: ${JSON.stringify(loginRes.data)}`);
  }
  authToken = loginRes.data.data.token;
  console.log(`Registered temporary citizen id=${testUserId} (${testUserEmail}) and acquired JWT`);

  // Create Report 1: India Gate, New Delhi (28.6129, 77.2295) using JWT
  const report1 = await request('POST', '/api/reports', {
    category_id: 1,  // Pothole
    description: 'Test report near India Gate for nearby API testing',
    latitude: 28.6129,
    longitude: 77.2295,
  }, authToken);

  if (report1.status === 201 && report1.data?.data?.id) {
    testReportIds.push(report1.data.data.id);
    console.log(`Created test report 1 id=${report1.data.data.id} at India Gate (28.6129, 77.2295)`);
  } else {
    throw new Error(`Failed to create report 1: ${JSON.stringify(report1.data)}`);
  }

  // Create Report 2: Connaught Place, New Delhi (28.6315, 77.2167) — ~2.5 km from India Gate
  const report2 = await request('POST', '/api/reports', {
    category_id: 2,  // Accident
    description: 'Test report near Connaught Place for nearby API testing',
    latitude: 28.6315,
    longitude: 77.2167,
  }, authToken);

  if (report2.status === 201 && report2.data?.data?.id) {
    testReportIds.push(report2.data.data.id);
    console.log(`Created test report 2 id=${report2.data.data.id} at Connaught Place (28.6315, 77.2167)`);
  } else {
    throw new Error(`Failed to create report 2: ${JSON.stringify(report2.data)}`);
  }

  console.log(`Setup complete: user=${testUserId}, reports=[${testReportIds.join(', ')}]\n`);
}

// ========== CLEANUP ==========

async function cleanup() {
  console.log('\n========== CLEANUP ==========');

  try {
    // Delete test reports via API where possible
    for (const id of testReportIds) {
      if (authToken) {
        await request('DELETE', `/api/reports/${id}`, null, authToken);
      }
    }

    // Direct DB cleanup to ensure zero orphaned data
    if (testReportIds.length > 0) {
      await pool.query('DELETE FROM reports WHERE id = ANY($1::int[])', [testReportIds]);
    }
    if (testUserId) {
      await pool.query('DELETE FROM users WHERE id = $1', [testUserId]);
      console.log(`Deleted test user id=${testUserId}`);
    }
    console.log('Cleanup complete.\n');
  } catch (err) {
    console.error('Error during cleanup:', err.message);
  } finally {
    try {
      await pool.end();
    } catch (_) {}
  }
}

// ========== TESTS ==========

async function runTests() {
  let passed = 0;
  let failed = 0;
  const results = [];

  function check(name, result, details = '') {
    const p = log(name, result, details);
    if (p) passed++; else failed++;
    results.push({ name, passed: p });
  }

  console.log('========== TESTS ==========\n');

  // --- Test 0: Unauthorized Access Enforcement (Requirement 9) ---
  {
    const resNoAuth = await request('GET', '/api/reports/nearby?lat=28.6129&lng=77.2295&radius=500', null, null);
    check(
      '0a. GET /nearby without token returns 401',
      resNoAuth.status === 401,
      `status=${resNoAuth.status}`
    );

    const resBadToken = await request('GET', '/api/reports/nearby?lat=28.6129&lng=77.2295&radius=500', null, 'invalid.bearer.token');
    check(
      '0b. GET /nearby with invalid token returns 401',
      resBadToken.status === 401,
      `status=${resBadToken.status}`
    );
  }

  // --- Test A: Valid nearby search (large radius includes India Gate report) ---
  // Search from India Gate itself with 500m radius — should find report 1
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6129&lng=77.2295&radius=500');
    check(
      'A. Valid nearby search (500m from India Gate)',
      res.status === 200 && res.data?.count >= 1,
      `status=${res.status}, count=${res.data?.count}`
    );
  }

  // --- Test B: Very small radius that excludes the report ---
  // Search from a point 5km away with 10m radius — should find nothing
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.5500&lng=77.1500&radius=10');
    check(
      'B. Very small radius excludes reports',
      res.status === 200 && res.data?.count === 0,
      `status=${res.status}, count=${res.data?.count}`
    );
  }

  // --- Test C: Invalid latitude ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=100&lng=77.2090&radius=1000');
    check(
      'C. Invalid latitude (100) → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test D: Invalid longitude ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6139&lng=200&radius=1000');
    check(
      'D. Invalid longitude (200) → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test E: Missing latitude ---
  {
    const res = await request('GET', '/api/reports/nearby?lng=77.2090&radius=1000');
    check(
      'E. Missing latitude → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test F: Missing longitude ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6139&radius=1000');
    check(
      'F. Missing longitude → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test G: Missing radius ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6139&lng=77.2090');
    check(
      'G. Missing radius → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test H: Invalid radius (negative) ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6139&lng=77.2090&radius=-500');
    check(
      'H. Invalid radius (-500) → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test H2: Invalid radius (non-numeric) ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6139&lng=77.2090&radius=abc');
    check(
      'H2. Invalid radius (abc) → 400',
      res.status === 400,
      `status=${res.status}, message=${res.data?.message}`
    );
  }

  // --- Test I: Verify distance is in meters ---
  // Search from India Gate with 5000m radius — report 1 is at the same location,
  // distance should be very small (< 1m)
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6129&lng=77.2295&radius=5000');
    const report1 = res.data?.data?.find(r => r.id === testReportIds[0]);
    const distanceIsSmall = report1 && parseFloat(report1.distance_meters) < 1;
    check(
      'I. Distance is in meters (same-point distance ≈ 0m)',
      res.status === 200 && distanceIsSmall,
      `distance_meters=${report1 ? report1.distance_meters : 'N/A'}`
    );
  }

  // --- Test J: Nearest-first ordering ---
  // Search from India Gate with a large radius (10km) — both reports should be found,
  // India Gate report should be first (nearer), Connaught Place second
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6129&lng=77.2295&radius=10000');
    let ordered = false;
    if (res.data?.count >= 2) {
      const distances = res.data.data.map(r => parseFloat(r.distance_meters));
      ordered = distances[0] <= distances[1];
    }
    check(
      'J. Results ordered nearest-first',
      res.status === 200 && (res.data?.count || 0) >= 2 && ordered,
      `count=${res.data?.count}, distances=[${(res.data?.data || []).map(r => Math.round(r.distance_meters) + 'm').join(', ')}]`
    );
  }

  // --- Test K: Verify response fields ---
  {
    const res = await request('GET', '/api/reports/nearby?lat=28.6129&lng=77.2295&radius=5000');
    const r = res.data?.data?.[0];
    const hasFields = r &&
      r.id !== undefined &&
      r.user_id !== undefined &&
      r.category_id !== undefined &&
      r.category_name !== undefined &&
      r.description !== undefined &&
      r.latitude !== undefined &&
      r.longitude !== undefined &&
      r.status !== undefined &&
      r.distance_meters !== undefined &&
      r.created_at !== undefined;
    check(
      'K. Response includes all required fields',
      Boolean(hasFields),
      `fields=${r ? Object.keys(r).join(', ') : 'N/A'}`
    );
  }

  // --- Verify existing endpoints still work ---
  console.log('\n--- Existing endpoint checks ---');

  {
    const res = await request('GET', '/api/health', null, null);
    check(
      'Health endpoint still works (public, no auth required)',
      res.status === 200 && res.data?.status === 'ok',
      `status=${res.status}`
    );
  }

  {
    const resNoAuth = await request('GET', '/api/reports', null, null);
    check(
      'Reports list endpoint rejects unauthenticated request (401)',
      resNoAuth.status === 401,
      `status=${resNoAuth.status}`
    );
  }

  {
    const res = await request('GET', '/api/reports', null, authToken);
    check(
      'Reports list endpoint works with auth',
      res.status === 200 && res.data?.status === 'ok',
      `status=${res.status}, count=${res.data?.count}`
    );
  }

  {
    const res = await request('GET', `/api/reports/${testReportIds[0]}`, null, authToken);
    check(
      'Reports get-by-id endpoint works with auth',
      res.status === 200 && res.data?.status === 'ok',
      `status=${res.status}, id=${res.data?.data?.id}`
    );
  }

  console.log(`\n========== RESULTS: ${passed} passed, ${failed} failed ==========\n`);
  return failed === 0;
}

// ========== MAIN ==========

async function main() {
  let allPassed = false;
  try {
    await setup();
    allPassed = await runTests();
  } catch (err) {
    console.error('Test runner error:', err);
    allPassed = false;
  } finally {
    await cleanup();
  }

  setTimeout(() => {
    process.exit(allPassed ? 0 : 1);
  }, 50);
}

main();
