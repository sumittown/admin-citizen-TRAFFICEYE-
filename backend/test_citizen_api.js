/**
 * TrafficEye Backend - Citizen Protected Endpoints Test Suite (Step 3.8)
 *
 * Tests:
 * A. Auth Enforcement — 401 for all report endpoints without token
 * B. My Reports — GET /api/reports/me returns only the citizen's own reports
 * C. Impersonation Prevention — user_id in body is ignored, req.user.id is used
 * D. Ownership Checks — 403 when modifying another citizen's report
 * E. Full Citizen Workflow — register → login → create → /me → update → delete
 * F. Regressions — admin + auth + health endpoints still work
 *
 * Setup: Creates two citizen users + an admin user directly in DB.
 * Cleanup: Deletes all temporary data after tests.
 */

require('dotenv').config();
const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const BASE = process.env.BASE_URL || 'http://localhost:5000';

// --- Test state ---
let citizenAId, citizenBId, adminId;
let citizenAToken, citizenBToken, adminToken;
let reportAId, reportBId;
let passed = 0, failed = 0;
const results = [];

// --- DB connection for setup/teardown ---
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'trafficeye',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '976431',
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

  // Pre-cleanup in case a prior test execution terminated unexpectedly
  await pool.query(
    "DELETE FROM users WHERE email IN ('citizen_a_3.8@trafficeye.local', 'citizen_b_3.8@trafficeye.local', 'admin_3.8@trafficeye.local')"
  );

  // Create citizen A
  const hashA = await bcrypt.hash('citizen_a_pass_38', 10);
  const resultA = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'citizen')
     RETURNING id`,
    ['Citizen A 3.8', 'citizen_a_3.8@trafficeye.local', hashA]
  );
  citizenAId = resultA.rows[0].id;
  console.log(`  Created citizen A (id=${citizenAId})`);

  // Create citizen B
  const hashB = await bcrypt.hash('citizen_b_pass_38', 10);
  const resultB = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'citizen')
     RETURNING id`,
    ['Citizen B 3.8', 'citizen_b_3.8@trafficeye.local', hashB]
  );
  citizenBId = resultB.rows[0].id;
  console.log(`  Created citizen B (id=${citizenBId})`);

  // Create admin user
  const hashAdmin = await bcrypt.hash('admin_pass_38', 10);
  const resultAdmin = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     RETURNING id`,
    ['Admin 3.8', 'admin_3.8@trafficeye.local', hashAdmin]
  );
  adminId = resultAdmin.rows[0].id;
  console.log(`  Created admin (id=${adminId})`);

  // Login citizen A
  const loginA = await request('POST', '/api/auth/login', {
    email: 'citizen_a_3.8@trafficeye.local',
    password: 'citizen_a_pass_38',
  });
  citizenAToken = loginA.body.data.token;
  console.log(`  Citizen A token obtained`);

  // Login citizen B
  const loginB = await request('POST', '/api/auth/login', {
    email: 'citizen_b_3.8@trafficeye.local',
    password: 'citizen_b_pass_38',
  });
  citizenBToken = loginB.body.data.token;
  console.log(`  Citizen B token obtained`);

  // Login admin
  const loginAdmin = await request('POST', '/api/auth/login', {
    email: 'admin_3.8@trafficeye.local',
    password: 'admin_pass_38',
  });
  adminToken = loginAdmin.body.data.token;
  console.log(`  Admin token obtained`);

  // Create a report for citizen A (via DB to have known state)
  const repA = await pool.query(
    `INSERT INTO reports (user_id, category_id, description, location)
     VALUES ($1, 1, 'Citizen A test report - pothole on MG Road', ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326))
     RETURNING id`,
    [citizenAId]
  );
  reportAId = repA.rows[0].id;
  console.log(`  Created report A (id=${reportAId}) owned by citizen A`);

  // Create a report for citizen B (via DB)
  const repB = await pool.query(
    `INSERT INTO reports (user_id, category_id, description, location)
     VALUES ($1, 2, 'Citizen B test report - accident on NH48', ST_SetSRID(ST_MakePoint(77.6000, 12.9800), 4326))
     RETURNING id`,
    [citizenBId]
  );
  reportBId = repB.rows[0].id;
  console.log(`  Created report B (id=${reportBId}) owned by citizen B`);

  console.log('');
}

// ===================== Tests =====================

async function runTests() {
  // ---- A: Auth Enforcement ----
  console.log('--- A: Auth Enforcement (all report endpoints require JWT) ---');

  const a1 = await request('POST', '/api/reports', {
    category_id: 1, description: 'test', latitude: 12.97, longitude: 77.59,
  });
  assert('A1: POST /api/reports without token → 401', a1.status === 401);

  const a2 = await request('GET', '/api/reports');
  assert('A2: GET /api/reports without token → 401', a2.status === 401);

  const a3 = await request('GET', '/api/reports/me');
  assert('A3: GET /api/reports/me without token → 401', a3.status === 401);

  const a4 = await request('GET', `/api/reports/${reportAId}`);
  assert('A4: GET /api/reports/:id without token → 401', a4.status === 401);

  const a5 = await request('PATCH', `/api/reports/${reportAId}`, { description: 'updated' });
  assert('A5: PATCH /api/reports/:id without token → 401', a5.status === 401);

  const a6 = await request('DELETE', `/api/reports/${reportAId}`);
  assert('A6: DELETE /api/reports/:id without token → 401', a6.status === 401);

  const a7 = await request('GET', '/api/reports/nearby?lat=12.97&lng=77.59&radius=5000');
  assert('A7: GET /api/reports/nearby without token → 401', a7.status === 401);

  // ---- B: GET /api/reports/me ----
  console.log('\n--- B: GET /api/reports/me (My Reports) ---');

  // B1: Citizen A sees only their own report
  const b1 = await request('GET', '/api/reports/me', null, citizenAToken);
  assert('B1: Citizen A /me → 200, array with own reports',
    b1.status === 200 && Array.isArray(b1.body.data) && b1.body.count >= 1);

  const b1OwnsAll = b1.body.data.every(r => r.user_id === citizenAId);
  assert('B2: Citizen A /me → all reports belong to citizen A', b1OwnsAll);

  // B3: Citizen A's /me does NOT contain citizen B's report
  const b3HasB = b1.body.data.some(r => r.id === reportBId);
  assert('B3: Citizen A /me does NOT contain citizen B report', !b3HasB);

  // B4: Citizen B sees only their own report
  const b4 = await request('GET', '/api/reports/me', null, citizenBToken);
  const b4OwnsAll = b4.body.data.every(r => r.user_id === citizenBId);
  assert('B4: Citizen B /me → only their own reports', b4.status === 200 && b4OwnsAll);

  // B5: Reports include category_name, coordinates, status
  const b5Report = b1.body.data[0];
  assert('B5: /me reports include category_name, lat, lng, status',
    b5Report.category_name !== undefined &&
    b5Report.latitude !== undefined &&
    b5Report.longitude !== undefined &&
    b5Report.status !== undefined);

  // ---- C: Impersonation Prevention ----
  console.log('\n--- C: Impersonation Prevention ---');

  // C1: Create report with auth — user_id in body should be IGNORED
  const c1 = await request('POST', '/api/reports', {
    user_id: citizenBId, // This should be IGNORED
    category_id: 1,
    description: 'Impersonation test - should use token identity',
    latitude: 12.97,
    longitude: 77.59,
  }, citizenAToken);
  assert('C1: POST /api/reports with auth → 201',
    c1.status === 201);

  // The created report should belong to citizen A (from token), NOT citizen B
  const createdReportId = c1.body.data.id;
  assert('C2: Created report user_id matches token identity (citizen A), not body user_id',
    c1.body.data.user_id === citizenAId);

  // C3: Verify the report appears in citizen A's /me
  const c3 = await request('GET', '/api/reports/me', null, citizenAToken);
  const c3Found = c3.body.data.some(r => r.id === createdReportId);
  assert('C3: Impersonation-attempt report appears in citizen A /me', c3Found);

  // C4: Verify the report does NOT appear in citizen B's /me
  const c4 = await request('GET', '/api/reports/me', null, citizenBToken);
  const c4Found = c4.body.data.some(r => r.id === createdReportId);
  assert('C4: Impersonation-attempt report does NOT appear in citizen B /me', !c4Found);

  // Clean up the impersonation test report
  await pool.query('DELETE FROM reports WHERE id = $1', [createdReportId]);

  // ---- D: Ownership Checks (403 for cross-user operations) ----
  console.log('\n--- D: Ownership Checks (403 for cross-user) ---');

  // D1: Citizen B tries to update citizen A's report → 403
  const d1 = await request('PATCH', `/api/reports/${reportAId}`, {
    description: 'Citizen B trying to modify A report',
  }, citizenBToken);
  assert('D1: Citizen B PATCH citizen A report → 403', d1.status === 403);

  // D2: Citizen B tries to delete citizen A's report → 403
  const d2 = await request('DELETE', `/api/reports/${reportAId}`, null, citizenBToken);
  assert('D2: Citizen B DELETE citizen A report → 403', d2.status === 403);

  // D3: Citizen A CAN update their own report → 200
  const d3 = await request('PATCH', `/api/reports/${reportAId}`, {
    description: 'Updated by owner citizen A',
  }, citizenAToken);
  assert('D3: Citizen A PATCH own report → 200', d3.status === 200);

  // D4: Verify the description was actually updated
  assert('D4: Updated description matches',
    d3.body.data.description === 'Updated by owner citizen A');

  // D5: Citizen A CAN view their own report by ID → 200
  const d5 = await request('GET', `/api/reports/${reportAId}`, null, citizenAToken);
  assert('D5: Citizen A GET own report by ID → 200', d5.status === 200);

  // D6: Citizen B CAN also view citizen A's report by ID (read access is open to authenticated users)
  const d6 = await request('GET', `/api/reports/${reportAId}`, null, citizenBToken);
  assert('D6: Citizen B GET citizen A report by ID → 200 (read is open)', d6.status === 200);

  // ---- E: Full Citizen Workflow ----
  console.log('\n--- E: Full Citizen Workflow ---');

  // E1: Create a new report via API
  const e1 = await request('POST', '/api/reports', {
    category_id: 3,
    description: 'Traffic jam at Silk Board junction - full workflow test',
    latitude: 12.9172,
    longitude: 77.6230,
  }, citizenAToken);
  assert('E1: Create report via API → 201', e1.status === 201);

  const workflowReportId = e1.body.data.id;

  // E2: Report appears in /me
  const e2 = await request('GET', '/api/reports/me', null, citizenAToken);
  const e2Found = e2.body.data.some(r => r.id === workflowReportId);
  assert('E2: New report appears in /me', e2Found);

  // E3: Update the report's description
  const e3 = await request('PATCH', `/api/reports/${workflowReportId}`, {
    description: 'Updated: Traffic jam partially cleared',
  }, citizenAToken);
  assert('E3: Update report description → 200', e3.status === 200);

  // E4: Delete the report
  const e4 = await request('DELETE', `/api/reports/${workflowReportId}`, null, citizenAToken);
  assert('E4: Delete own report → 200', e4.status === 200);

  // E5: Report no longer in /me
  const e5 = await request('GET', '/api/reports/me', null, citizenAToken);
  const e5Found = e5.body.data.some(r => r.id === workflowReportId);
  assert('E5: Deleted report no longer in /me', !e5Found);

  // E6: Nearby endpoint works with auth
  const e6 = await request('GET', '/api/reports/nearby?lat=12.97&lng=77.59&radius=5000', null, citizenAToken);
  assert('E6: GET /nearby with auth → 200', e6.status === 200 && Array.isArray(e6.body.data));

  // ---- F: Regressions ----
  console.log('\n--- F: Regression Checks ---');

  // F1: Health endpoint (public, no auth)
  const f1 = await request('GET', '/api/health');
  assert('F1: GET /api/health → 200', f1.status === 200);

  // F2: Auth register validation (public)
  const f2 = await request('POST', '/api/auth/register', {});
  assert('F2: POST /api/auth/register (validation) → 400', f2.status === 400);

  // F3: Auth login wrong creds (public)
  const f3 = await request('POST', '/api/auth/login', { email: 'no@no.com', password: 'wrong' });
  assert('F3: POST /api/auth/login (wrong creds) → 401', f3.status === 401);

  // F4: Auth /me with valid token
  const f4 = await request('GET', '/api/auth/me', null, citizenAToken);
  assert('F4: GET /api/auth/me → 200', f4.status === 200);

  // F5: Admin endpoints still work with admin token
  const f5 = await request('GET', '/api/admin/reports', null, adminToken);
  assert('F5: GET /api/admin/reports (admin) → 200', f5.status === 200);

  // F6: Admin report detail
  const f6 = await request('GET', `/api/admin/reports/${reportAId}`, null, adminToken);
  assert('F6: GET /api/admin/reports/:id (admin) → 200', f6.status === 200);

  // F7: Admin status update
  const f7 = await request('PATCH', `/api/admin/reports/${reportBId}/status`, {
    status: 'under_review',
    remarks: 'Regression test from Step 3.8',
  }, adminToken);
  assert('F7: PATCH /api/admin/reports/:id/status (admin) → 200', f7.status === 200);
}

// ===================== Cleanup =====================

async function cleanup() {
  console.log('\n🧹 CLEANUP: Removing temporary test data...\n');

  // Delete test reports (cascades to status_history)
  if (reportAId) {
    await pool.query('DELETE FROM reports WHERE id = $1', [reportAId]);
    console.log(`  Deleted report A (id=${reportAId})`);
  }
  if (reportBId) {
    await pool.query('DELETE FROM reports WHERE id = $1', [reportBId]);
    console.log(`  Deleted report B (id=${reportBId})`);
  }

  // Delete any leftover reports from workflow tests
  if (citizenAId) {
    await pool.query('DELETE FROM reports WHERE user_id = $1', [citizenAId]);
  }
  if (citizenBId) {
    await pool.query('DELETE FROM reports WHERE user_id = $1', [citizenBId]);
  }

  // Delete test users
  if (citizenAId) {
    await pool.query('DELETE FROM users WHERE id = $1', [citizenAId]);
    console.log(`  Deleted citizen A (id=${citizenAId})`);
  }
  if (citizenBId) {
    await pool.query('DELETE FROM users WHERE id = $1', [citizenBId]);
    console.log(`  Deleted citizen B (id=${citizenBId})`);
  }
  if (adminId) {
    await pool.query('DELETE FROM users WHERE id = $1', [adminId]);
    console.log(`  Deleted admin (id=${adminId})`);
  }

  await pool.end();
}

// ===================== Main =====================

async function main() {
  console.log('='.repeat(60));
  console.log('  TrafficEye - Step 3.8: Citizen Protected Endpoints Tests');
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
