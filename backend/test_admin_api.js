/**
 * TrafficEye Backend - Admin API Test Suite
 *
 * Tests for Step 3.7: Admin API Endpoints
 * - GET    /api/admin/reports           (list all, with filters)
 * - GET    /api/admin/reports/:id       (detail with status history)
 * - PATCH  /api/admin/reports/:id/status (update status + remarks)
 *
 * Also tests access control (401 for no token, 403 for citizen token)
 * and regressions on existing endpoints.
 *
 * Setup: Creates temporary admin + citizen users and a test report.
 * Cleanup: Deletes all temporary data after tests.
 */

const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const BASE = 'http://localhost:5000';

// --- Test state ---
let adminId, citizenId, reportId;
let adminToken, citizenToken;
let passed = 0, failed = 0;
const results = [];

// --- DB connection for setup/teardown ---
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'trafficeye',
  user: 'postgres',
  password: '976431',
});

// ===================== Helpers =====================

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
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
        let parsed;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ status: res.statusCode, body: parsed });
      });
    });

    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function assert(testName, condition, detail = '') {
  if (condition) {
    passed++;
    results.push({ name: testName, result: '✅ PASS', detail });
    console.log(`  ✅ ${testName}`);
  } else {
    failed++;
    results.push({ name: testName, result: '❌ FAIL', detail });
    console.log(`  ❌ ${testName} ${detail ? '— ' + detail : ''}`);
  }
}

// ===================== Setup =====================

async function setup() {
  console.log('\n🔧 SETUP: Creating temporary test data...\n');

  // Create admin user
  const adminHash = await bcrypt.hash('admin_pass_123', 10);
  const adminResult = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     RETURNING id`,
    ['Test Admin 3.7', 'admin_test_3.7@trafficeye.local', adminHash]
  );
  adminId = adminResult.rows[0].id;
  console.log(`  Created admin user (id=${adminId})`);

  // Create citizen user
  const citizenHash = await bcrypt.hash('citizen_pass_123', 10);
  const citizenResult = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'citizen')
     RETURNING id`,
    ['Test Citizen 3.7', 'citizen_test_3.7@trafficeye.local', citizenHash]
  );
  citizenId = citizenResult.rows[0].id;
  console.log(`  Created citizen user (id=${citizenId})`);

  // Login as admin to get token
  const adminLogin = await request('POST', '/api/auth/login', {
    email: 'admin_test_3.7@trafficeye.local',
    password: 'admin_pass_123',
  });
  adminToken = adminLogin.body.data.token;
  console.log(`  Admin token obtained`);

  // Login as citizen to get token
  const citizenLogin = await request('POST', '/api/auth/login', {
    email: 'citizen_test_3.7@trafficeye.local',
    password: 'citizen_pass_123',
  });
  citizenToken = citizenLogin.body.data.token;
  console.log(`  Citizen token obtained`);

  // Create a test report
  const reportResult = await pool.query(
    `INSERT INTO reports (user_id, category_id, description, location)
     VALUES ($1, 1, 'Admin API test report - pothole on NH44', ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326))
     RETURNING id`,
    [citizenId]
  );
  reportId = reportResult.rows[0].id;
  console.log(`  Created test report (id=${reportId})`);

  console.log('');
}

// ===================== Tests =====================

async function runTests() {
  // ---- Access Control ----
  console.log('--- Access Control ---');

  // A1: No token → 401
  const a1 = await request('GET', '/api/admin/reports');
  assert('A1: GET /admin/reports without token → 401', a1.status === 401);

  // A2: Citizen token → 403
  const a2 = await request('GET', '/api/admin/reports', null, citizenToken);
  assert('A2: GET /admin/reports with citizen token → 403', a2.status === 403);

  // A3: Admin token → 200
  const a3 = await request('GET', '/api/admin/reports', null, adminToken);
  assert('A3: GET /admin/reports with admin token → 200', a3.status === 200);

  // A4: No token on detail → 401
  const a4 = await request('GET', `/api/admin/reports/${reportId}`);
  assert('A4: GET /admin/reports/:id without token → 401', a4.status === 401);

  // A5: Citizen on status update → 403
  const a5 = await request('PATCH', `/api/admin/reports/${reportId}/status`, { status: 'under_review' }, citizenToken);
  assert('A5: PATCH /admin/reports/:id/status with citizen → 403', a5.status === 403);

  // ---- List All Reports ----
  console.log('\n--- List All Reports ---');

  // B1: List all reports (unfiltered) — should include reporter_name
  const b1 = await request('GET', '/api/admin/reports', null, adminToken);
  assert('B1: List all reports → 200, has reporter_name', 
    b1.status === 200 && Array.isArray(b1.body.data) && b1.body.data.length > 0 &&
    b1.body.data[0].reporter_name !== undefined);

  // B2: Filter by status=pending
  const b2 = await request('GET', '/api/admin/reports?status=pending', null, adminToken);
  const b2AllPending = b2.body.data.every(r => r.status === 'pending');
  assert('B2: Filter by status=pending → all results pending',
    b2.status === 200 && b2AllPending);

  // B3: Filter by category
  const b3 = await request('GET', '/api/admin/reports?category=Pothole', null, adminToken);
  const b3AllPothole = b3.body.data.every(r => r.category_name === 'Pothole');
  assert('B3: Filter by category=Pothole → all results match',
    b3.status === 200 && b3AllPothole);

  // B4: Filter by both status + category
  const b4 = await request('GET', '/api/admin/reports?status=pending&category=Pothole', null, adminToken);
  assert('B4: Filter by status + category → 200',
    b4.status === 200 && Array.isArray(b4.body.data));

  // B5: Invalid status filter → 400
  const b5 = await request('GET', '/api/admin/reports?status=INVALID_STATUS', null, adminToken);
  assert('B5: Invalid status filter → 400', b5.status === 400);

  // ---- Report Detail ----
  console.log('\n--- Report Detail ---');

  // C1: Get report detail (valid id) — includes status_history array
  const c1 = await request('GET', `/api/admin/reports/${reportId}`, null, adminToken);
  assert('C1: Get report detail → 200, has status_history',
    c1.status === 200 && c1.body.data.status_history !== undefined &&
    Array.isArray(c1.body.data.status_history) &&
    c1.body.data.reporter_name !== undefined);

  // C2: Get report detail (invalid id format)
  const c2 = await request('GET', '/api/admin/reports/abc', null, adminToken);
  assert('C2: Invalid report id → 400', c2.status === 400);

  // C3: Get report detail (nonexistent id)
  const c3 = await request('GET', '/api/admin/reports/999999', null, adminToken);
  assert('C3: Nonexistent report id → 404', c3.status === 404);

  // ---- Status Update ----
  console.log('\n--- Status Update ---');

  // D1: Update status with remarks → 200
  const d1 = await request('PATCH', `/api/admin/reports/${reportId}/status`, {
    status: 'under_review',
    remarks: 'Forwarding to inspection team',
  }, adminToken);
  assert('D1: Update status → 200, report + status_log',
    d1.status === 200 && d1.body.data.report.status === 'under_review' &&
    d1.body.data.status_log.remarks === 'Forwarding to inspection team');

  // D2: Missing status field → 400
  const d2 = await request('PATCH', `/api/admin/reports/${reportId}/status`, {
    remarks: 'No status provided',
  }, adminToken);
  assert('D2: Missing status → 400', d2.status === 400);

  // D3: Invalid status value → 400
  const d3 = await request('PATCH', `/api/admin/reports/${reportId}/status`, {
    status: 'banana',
  }, adminToken);
  assert('D3: Invalid status → 400', d3.status === 400);

  // D4: Nonexistent report → 404
  const d4 = await request('PATCH', '/api/admin/reports/999999/status', {
    status: 'resolved',
  }, adminToken);
  assert('D4: Nonexistent report → 404', d4.status === 404);

  // D5: Second status update — history accumulates
  const d5 = await request('PATCH', `/api/admin/reports/${reportId}/status`, {
    status: 'in_progress',
    remarks: 'Repair crew dispatched',
  }, adminToken);
  assert('D5: Second status update → 200', d5.status === 200 && d5.body.data.report.status === 'in_progress');

  // D6: Verify status_history now has 2 entries
  const d6 = await request('GET', `/api/admin/reports/${reportId}`, null, adminToken);
  assert('D6: Status history has 2 entries',
    d6.status === 200 && d6.body.data.status_history.length === 2);

  // D7: Status update without remarks (remarks optional)
  const d7 = await request('PATCH', `/api/admin/reports/${reportId}/status`, {
    status: 'resolved',
  }, adminToken);
  assert('D7: Status update without remarks → 200',
    d7.status === 200 && d7.body.data.status_log.remarks === null);

  // D8: Status history now has 3 entries
  const d8 = await request('GET', `/api/admin/reports/${reportId}`, null, adminToken);
  assert('D8: Status history has 3 entries', d8.body.data.status_history.length === 3);

  // ---- Regressions ----
  console.log('\n--- Regression Checks ---');

  // E1: Health endpoint
  const e1 = await request('GET', '/api/health');
  assert('E1: GET /api/health → 200', e1.status === 200);

  // E2: Reports list (requires auth since Step 3.8)
  const e2 = await request('GET', '/api/reports', null, adminToken);
  assert('E2: GET /api/reports (with auth) → 200', e2.status === 200);

  // E3: Auth register (validation check)
  const e3 = await request('POST', '/api/auth/register', {});
  assert('E3: POST /api/auth/register → 400 (validation)', e3.status === 400);

  // E4: Auth login (wrong creds)
  const e4 = await request('POST', '/api/auth/login', { email: 'no@no.com', password: 'wrong' });
  assert('E4: POST /api/auth/login → 401 (wrong creds)', e4.status === 401);

  // E5: Auth /me with valid token
  const e5 = await request('GET', '/api/auth/me', null, adminToken);
  assert('E5: GET /api/auth/me → 200', e5.status === 200);
}

// ===================== Cleanup =====================

async function cleanup() {
  console.log('\n🧹 CLEANUP: Removing temporary test data...\n');

  // Delete test report (cascades to status_history)
  if (reportId) {
    await pool.query('DELETE FROM reports WHERE id = $1', [reportId]);
    console.log(`  Deleted report (id=${reportId})`);
  }

  // Delete test users
  if (citizenId) {
    await pool.query('DELETE FROM users WHERE id = $1', [citizenId]);
    console.log(`  Deleted citizen user (id=${citizenId})`);
  }
  if (adminId) {
    await pool.query('DELETE FROM users WHERE id = $1', [adminId]);
    console.log(`  Deleted admin user (id=${adminId})`);
  }

  await pool.end();
}

// ===================== Main =====================

async function main() {
  console.log('='.repeat(60));
  console.log('  TrafficEye - Step 3.7: Admin API Test Suite');
  console.log('='.repeat(60));

  try {
    await setup();
    await runTests();
  } catch (err) {
    console.error('\n💥 UNEXPECTED ERROR:', err.message);
    console.error(err.stack);
  } finally {
    await cleanup();
  }

  console.log('\n' + '='.repeat(60));
  console.log(`  RESULTS: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('='.repeat(60));

  if (failed > 0) {
    console.log('\n❌ FAILED TESTS:');
    results.filter(r => r.result.includes('FAIL')).forEach(r => {
      console.log(`   ${r.name} ${r.detail ? '— ' + r.detail : ''}`);
    });
  }

  process.exit(failed > 0 ? 1 : 0);
}

main();
