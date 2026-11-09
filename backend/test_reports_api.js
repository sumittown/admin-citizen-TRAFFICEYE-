/**
 * TrafficEye - Reports API Regression Test Suite
 * Phase 7.5: Modernized with JWT Authentication
 *
 * Tests all CRUD endpoints for the Reports API:
 * - Authentication enforcement (401 for unauthenticated requests)
 * - Validation on report creation (missing fields, invalid categories)
 * - Impersonation defense (user_id in body ignored, JWT identity used)
 * - Report retrieval (list and by ID)
 * - Report update (status, description, ownership validation)
 * - Report deletion (ownership validation, already deleted 404)
 * - Cross-user permission restrictions (403 for unauthorized modifications)
 * - Invalid ID handling (400 for non-integer IDs)
 *
 * Usage: node test_reports_api.js (run from backend directory)
 * Requires: server running on http://localhost:5000
 */

require('dotenv').config();
const { Pool } = require('pg');

const BASE_URL = process.env.BASE_URL ? `${process.env.BASE_URL}/api` : 'http://localhost:5000/api';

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
let testReportId = null;

// Secondary user for cross-user permission checks
let citizenBId = null;
let citizenBEmail = null;
let citizenBToken = null;

const createdReportIds = [];

async function apiCall(method, path, body = null, token = authToken) {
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

function log(label, result) {
  console.log(`\n--- ${label} ---`);
  console.log(`Status: ${result.status}`);
  console.log(`Response: ${JSON.stringify(result.data, null, 2)}`);
}

function assert(condition, message) {
  if (!condition) {
    console.error(`  ✗ FAIL: ${message}`);
    return false;
  }
  console.log(`  ✓ PASS: ${message}`);
  return true;
}

// ========== SETUP: Register isolated temporary citizen test accounts ==========

async function setupTestUsers() {
  console.log('\n[Setup] Registering dedicated temporary citizen accounts...');

  const uniqueA = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}_a`;
  testUserEmail = `test_reports_${uniqueA}@trafficeye.local`;
  const passwordA = 'TestPass123!';

  // Register Citizen A
  const regA = await apiCall('POST', '/auth/register', {
    name: `Reports Test Citizen A`,
    email: testUserEmail,
    password: passwordA,
  }, null);

  if (regA.status !== 201 || !regA.data?.data?.id) {
    throw new Error(`Failed to register Citizen A: ${JSON.stringify(regA.data)}`);
  }
  testUserId = regA.data.data.id;

  // Login Citizen A to acquire JWT
  const loginA = await apiCall('POST', '/auth/login', {
    email: testUserEmail,
    password: passwordA,
  }, null);

  if (loginA.status !== 200 || !loginA.data?.data?.token) {
    throw new Error(`Failed to login Citizen A: ${JSON.stringify(loginA.data)}`);
  }
  authToken = loginA.data.data.token;
  console.log(`[Setup] Citizen A registered (id=${testUserId}) and authenticated`);

  // Register Citizen B for cross-user permission checks
  const uniqueB = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}_b`;
  citizenBEmail = `test_reports_${uniqueB}@trafficeye.local`;
  const passwordB = 'TestPass456!';

  const regB = await apiCall('POST', '/auth/register', {
    name: `Reports Test Citizen B`,
    email: citizenBEmail,
    password: passwordB,
  }, null);

  if (regB.status !== 201 || !regB.data?.data?.id) {
    throw new Error(`Failed to register Citizen B: ${JSON.stringify(regB.data)}`);
  }
  citizenBId = regB.data.data.id;

  // Login Citizen B
  const loginB = await apiCall('POST', '/auth/login', {
    email: citizenBEmail,
    password: passwordB,
  }, null);

  if (loginB.status !== 200 || !loginB.data?.data?.token) {
    throw new Error(`Failed to login Citizen B: ${JSON.stringify(loginB.data)}`);
  }
  citizenBToken = loginB.data.data.token;
  console.log(`[Setup] Citizen B registered (id=${citizenBId}) for cross-user tests`);
}

// ========== CLEANUP ==========

async function cleanupTestData() {
  console.log('\n[Cleanup] Cleaning up temporary test reports and users...');
  try {
    if (createdReportIds.length > 0) {
      await pool.query('DELETE FROM reports WHERE id = ANY($1::int[])', [createdReportIds]);
    }
    const emailsToDelete = [testUserEmail, citizenBEmail].filter(Boolean);
    if (emailsToDelete.length > 0) {
      await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [emailsToDelete]);
    }
    console.log('[Cleanup] Removed temporary test users and associated reports');
  } catch (err) {
    console.error('[Cleanup Error]', err.message);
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

  function check(condition, message) {
    if (assert(condition, message)) passed++;
    else failed++;
  }

  // TEST 1: GET /api/reports (list all with auth)
  const t1 = await apiCall('GET', '/reports');
  log('TEST 1: GET /api/reports (list all with auth)', t1);
  check(t1.status === 200, 'Status is 200');
  check(t1.data?.status === 'ok', 'Response status is ok');
  check(Array.isArray(t1.data?.data), 'Data is an array');

  // TEST 2: POST /api/reports — missing fields
  const t2 = await apiCall('POST', '/reports', {});
  log('TEST 2: POST /api/reports (missing fields)', t2);
  check(t2.status === 400, 'Status is 400 for missing fields');
  check(t2.data?.errors && t2.data.errors.length > 0, 'Validation errors returned');

  // TEST 3a: POST /api/reports — unauthenticated request rejected (Requirement 9)
  const t3a = await apiCall('POST', '/reports', {
    category_id: 1,
    description: 'Unauthorized submission attempt',
    latitude: 12.9716,
    longitude: 77.5946,
  }, null);
  log('TEST 3a: POST /api/reports without token → 401', t3a);
  check(t3a.status === 401, 'Status is 401 for unauthenticated request');

  // TEST 3b: POST /api/reports — impersonation prevention (user_id in body ignored, token used)
  const t3b = await apiCall('POST', '/reports', {
    user_id: 999999, // Should be ignored to prevent impersonation
    category_id: 1,
    description: 'Impersonation defense test report',
    latitude: 12.9716,
    longitude: 77.5946,
  });
  log('TEST 3b: POST /api/reports (ignores body user_id, binds to token identity)', t3b);
  check(t3b.status === 201, 'Status is 201 Created');
  check(t3b.data?.data?.user_id === testUserId, 'Report is bound to authenticated user_id, not body user_id');
  if (t3b.data?.data?.id) {
    createdReportIds.push(t3b.data.data.id);
  }

  // TEST 4: POST /api/reports — invalid category_id
  const t4 = await apiCall('POST', '/reports', {
    category_id: 999999,
    description: 'Test report',
    latitude: 12.9716,
    longitude: 77.5946,
  });
  log('TEST 4: POST /api/reports (invalid category_id)', t4);
  check(t4.status === 404, 'Status is 404 for nonexistent category');

  // TEST 5: POST /api/reports — valid creation
  const t5 = await apiCall('POST', '/reports', {
    category_id: 1,
    description: 'Test pothole on MG Road - API test',
    latitude: 12.9716,
    longitude: 77.5946,
  });
  log('TEST 5: POST /api/reports (valid creation)', t5);
  check(t5.status === 201, 'Status is 201 Created');
  check(t5.data?.data && t5.data.data.id, 'Report has an id');
  check(t5.data?.data?.status === 'pending', 'Default status is pending');
  check(t5.data?.data?.longitude !== undefined, 'Longitude is returned');
  check(t5.data?.data?.latitude !== undefined, 'Latitude is returned');

  if (t5.data?.data?.id) {
    testReportId = t5.data.data.id;
    createdReportIds.push(testReportId);
  }

  // TEST 6: GET /api/reports/:id — existing report
  const t6 = await apiCall('GET', `/reports/${testReportId}`);
  log('TEST 6: GET /api/reports/:id (existing)', t6);
  check(t6.status === 200, 'Status is 200');
  check(t6.data?.data?.id === testReportId, 'Correct report returned');
  check(t6.data?.data?.category_name !== undefined, 'Category name is included');

  // TEST 7: GET /api/reports/:id — nonexistent
  const t7 = await apiCall('GET', '/reports/999999');
  log('TEST 7: GET /api/reports/:id (nonexistent)', t7);
  check(t7.status === 404, 'Status is 404 for nonexistent report');

  // TEST 8: PATCH /api/reports/:id — valid status update
  const t8 = await apiCall('PATCH', `/reports/${testReportId}`, {
    status: 'under_review',
  });
  log('TEST 8: PATCH /api/reports/:id (valid status)', t8);
  check(t8.status === 200, 'Status is 200');
  check(t8.data?.data?.status === 'under_review', 'Status updated to under_review');

  // TEST 9: PATCH /api/reports/:id — invalid status
  const t9 = await apiCall('PATCH', `/reports/${testReportId}`, {
    status: 'invalid_status',
  });
  log('TEST 9: PATCH /api/reports/:id (invalid status)', t9);
  check(t9.status === 400, 'Status is 400 for invalid status value');

  // TEST 10: PATCH /api/reports/:id — nonexistent report
  const t10 = await apiCall('PATCH', '/reports/999999', {
    status: 'resolved',
  });
  log('TEST 10: PATCH /api/reports/:id (nonexistent)', t10);
  check(t10.status === 404, 'Status is 404 for nonexistent report');

  // TEST 11: PATCH /api/reports/:id — no fields
  const t11 = await apiCall('PATCH', `/reports/${testReportId}`, {});
  log('TEST 11: PATCH /api/reports/:id (no fields)', t11);
  check(t11.status === 400, 'Status is 400 when no update fields provided');

  // TEST 12: PATCH /api/reports/:id — update description
  const t12 = await apiCall('PATCH', `/reports/${testReportId}`, {
    description: 'Updated description - API test',
  });
  log('TEST 12: PATCH /api/reports/:id (update description)', t12);
  check(t12.status === 200, 'Status is 200');
  check(t12.data?.data?.description === 'Updated description - API test', 'Description updated');

  // TEST 13: Cross-user permission & Unauthenticated access restrictions (Requirements 6 & 9)
  // 13a: Cross-user PATCH rejected with 403
  const t13a = await apiCall('PATCH', `/reports/${testReportId}`, {
    description: 'Malicious modification by Citizen B',
  }, citizenBToken);
  log('TEST 13a: Citizen B PATCH Citizen A report → 403 Forbidden', t13a);
  check(t13a.status === 403, 'Status is 403 when updating another user report');

  // 13b: Cross-user DELETE rejected with 403
  const t13b = await apiCall('DELETE', `/reports/${testReportId}`, null, citizenBToken);
  log('TEST 13b: Citizen B DELETE Citizen A report → 403 Forbidden', t13b);
  check(t13b.status === 403, 'Status is 403 when deleting another user report');

  // 13c: Unauthenticated GET /reports/:id rejected with 401
  const t13c = await apiCall('GET', `/reports/${testReportId}`, null, null);
  log('TEST 13c: GET /reports/:id without token → 401 Unauthorized', t13c);
  check(t13c.status === 401, 'Status is 401 for unauthenticated report fetch');

  // 13d: Unauthenticated PATCH rejected with 401
  const t13d = await apiCall('PATCH', `/reports/${testReportId}`, { description: 'No token' }, null);
  log('TEST 13d: PATCH /reports/:id without token → 401 Unauthorized', t13d);
  check(t13d.status === 401, 'Status is 401 for unauthenticated patch');

  // 13e: Unauthenticated DELETE rejected with 401
  const t13e = await apiCall('DELETE', `/reports/${testReportId}`, null, null);
  log('TEST 13e: DELETE /reports/:id without token → 401 Unauthorized', t13e);
  check(t13e.status === 401, 'Status is 401 for unauthenticated delete');

  // TEST 14: DELETE /api/reports/:id — existing report (owner)
  const t14 = await apiCall('DELETE', `/reports/${testReportId}`);
  log('TEST 14: DELETE /api/reports/:id (existing)', t14);
  check(t14.status === 200, 'Status is 200 for owner deleting report');

  // TEST 15: DELETE /api/reports/:id — already deleted
  const t15 = await apiCall('DELETE', `/reports/${testReportId}`);
  log('TEST 15: DELETE /api/reports/:id (already deleted)', t15);
  check(t15.status === 404, 'Status is 404 for already-deleted report');

  // TEST 16: GET /api/reports/:id — invalid id format
  const t16 = await apiCall('GET', '/reports/abc');
  log('TEST 16: GET /api/reports/:id (invalid id format)', t16);
  check(t16.status === 400, 'Status is 400 for non-integer id');

  // SUMMARY
  console.log('\n============================================');
  console.log(`RESULTS: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('============================================');

  return failed === 0;
}

async function main() {
  let allPassed = false;
  try {
    await setupTestUsers();
    allPassed = await runTests();
  } catch (err) {
    console.error('\n[Fatal Error]', err.message);
    allPassed = false;
  } finally {
    await cleanupTestData();
  }

  setTimeout(() => {
    process.exit(allPassed ? 0 : 1);
  }, 50);
}

main();
