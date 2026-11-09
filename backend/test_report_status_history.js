/**
 * TrafficEye - Phase 7.3: Initial Report Status Audit Trail Tests
 *
 * Verifies:
 * 1. A successfully created report has exactly ONE initial 'pending' history entry.
 * 2. The history entry references the correct report and reporter user ID.
 * 3. Status timestamps and remarks remain compatible with report-details screens (Admin & Citizen).
 * 4. Custom creation remarks are supported and correctly recorded in the history log.
 * 5. GET /api/reports/:id and GET /api/admin/reports/:id expose the initial history entry.
 * 6. Admin status transitions accumulate on top of the initial entry in chronological order.
 * 7. Duplicate initial history entries are prevented (idempotency guard).
 * 8. A history-insert failure rolls back the report insert atomically (no leaked rows).
 * 9. Existing citizen and admin APIs continue to work without regression.
 */

require('dotenv').config();
const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const reportsService = require('./src/services/reportsService');

const BASE = 'http://localhost:5000';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'trafficeye',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '976431',
});

let passed = 0;
let failed = 0;
const results = [];

let citizenId, adminId;
let citizenToken, adminToken;
const createdReportIds = [];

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
  console.log('\n🔧 SETUP: Creating temporary test citizen & admin accounts...\n');

  const citizenHash = await bcrypt.hash('citizen_pass_73', 10);
  const citizenRes = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'citizen')
     RETURNING id`,
    ['Citizen Phase 7.3', 'citizen_73@trafficeye.local', citizenHash]
  );
  citizenId = citizenRes.rows[0].id;
  console.log(`  Created test citizen (id=${citizenId})`);

  const adminHash = await bcrypt.hash('admin_pass_73', 10);
  const adminRes = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     RETURNING id`,
    ['Admin Phase 7.3', 'admin_73@trafficeye.local', adminHash]
  );
  adminId = adminRes.rows[0].id;
  console.log(`  Created test admin (id=${adminId})`);

  const citizenLogin = await request('POST', '/api/auth/login', {
    email: 'citizen_73@trafficeye.local',
    password: 'citizen_pass_73',
  });
  citizenToken = citizenLogin.body.data.token;

  const adminLogin = await request('POST', '/api/auth/login', {
    email: 'admin_73@trafficeye.local',
    password: 'admin_pass_73',
  });
  adminToken = adminLogin.body.data.token;

  console.log('  Auth tokens acquired for citizen and admin\n');
}

// ===================== Tests =====================

async function runTests() {
  console.log('--- Phase 7.3: Initial Report Status Audit Trail Tests ---');

  // 1. Create Report via API
  console.log('\n[1] Report Creation & Initial History Verification');
  const createRes = await request('POST', '/api/reports', {
    category_id: 1,
    description: 'Pothole on Main St (Phase 7.3 Audit Trail Test)',
    latitude: 12.9716,
    longitude: 77.5946,
  }, citizenToken);

  assert('1.1: POST /api/reports returns 201', createRes.status === 201);
  const report1 = createRes.body?.data;
  assert('1.2: Created report has valid id and pending status',
    report1 && report1.id && report1.status === 'pending');
  createdReportIds.push(report1.id);

  // Directly inspect database for report_status_history rows
  const dbHistory1 = await pool.query(
    `SELECT * FROM report_status_history WHERE report_id = $1 ORDER BY changed_at ASC`,
    [report1.id]
  );

  assert('1.3: Report has exactly ONE initial history entry', dbHistory1.rows.length === 1);
  const entry1 = dbHistory1.rows[0];
  assert('1.4: Initial history entry has status "pending"', entry1 && entry1.status === 'pending');
  assert('1.5: Initial history entry references correct report_id', entry1 && entry1.report_id === report1.id);
  assert('1.6: Initial history entry changed_by matches reporter user_id', entry1 && entry1.changed_by === citizenId);
  assert('1.7: Initial history entry has valid changed_at timestamp',
    entry1 && entry1.changed_at instanceof Date && !isNaN(entry1.changed_at.getTime()));
  assert('1.8: Initial history entry has default remarks',
    entry1 && entry1.remarks === 'Initial report submitted');

  // 2. Custom Creation Remarks
  console.log('\n[2] Custom Creation Remarks Support');
  const customRemarksRes = await request('POST', '/api/reports', {
    category_id: 1,
    description: 'Fallen tree on Ring Road with custom initial remark',
    latitude: 12.9352,
    longitude: 77.6245,
    remarks: 'Citizen reported via mobile emergency upload',
  }, citizenToken);

  assert('2.1: Report with custom remarks returns 201', customRemarksRes.status === 201);
  const report2 = customRemarksRes.body?.data;
  createdReportIds.push(report2.id);

  const dbHistory2 = await pool.query(
    `SELECT * FROM report_status_history WHERE report_id = $1`,
    [report2.id]
  );
  assert('2.2: Custom remarks correctly recorded in report_status_history',
    dbHistory2.rows.length === 1 && dbHistory2.rows[0].remarks === 'Citizen reported via mobile emergency upload');

  // 3. Screen Compatibility: GET /api/reports/:id (Citizen & Admin)
  console.log('\n[3] Screen Compatibility: Timeline Queries');
  const citizenDetailRes = await request('GET', `/api/reports/${report1.id}`, null, citizenToken);
  assert('3.1: Citizen GET /api/reports/:id returns 200', citizenDetailRes.status === 200);
  const citizenDetail = citizenDetailRes.body?.data;
  assert('3.2: Citizen detail includes status_history array with 1 entry',
    Array.isArray(citizenDetail?.status_history) && citizenDetail.status_history.length === 1);

  const adminDetailRes = await request('GET', `/api/admin/reports/${report1.id}`, null, adminToken);
  assert('3.3: Admin GET /api/admin/reports/:id returns 200', adminDetailRes.status === 200);
  const adminDetail = adminDetailRes.body?.data;
  assert('3.4: Admin detail includes status_history array with 1 entry',
    Array.isArray(adminDetail?.status_history) && adminDetail.status_history.length === 1);
  assert('3.5: Admin detail status history includes reporter name and valid ISO date',
    adminDetail.status_history[0].admin_name === 'Citizen Phase 7.3' &&
    typeof adminDetail.status_history[0].changed_at === 'string');

  // 4. Status Progression Accumulation
  console.log('\n[4] Status Progression Accumulation');
  const patch1 = await request('PATCH', `/api/admin/reports/${report1.id}/status`, {
    status: 'under_review',
    remarks: 'Admin opened inspection ticket',
  }, adminToken);
  assert('4.1: First admin transition to under_review succeeds (200)', patch1.status === 200);

  const adminDetailAfterUpdate1 = await request('GET', `/api/admin/reports/${report1.id}`, null, adminToken);
  assert('4.2: Status history now has exactly 2 entries',
    adminDetailAfterUpdate1.body.data.status_history.length === 2);
  assert('4.3: First entry is initial pending, second is under_review',
    adminDetailAfterUpdate1.body.data.status_history[0].status === 'pending' &&
    adminDetailAfterUpdate1.body.data.status_history[1].status === 'under_review');

  const patch2 = await request('PATCH', `/api/admin/reports/${report1.id}/status`, {
    status: 'resolved',
    remarks: 'Pothole filled and verified',
  }, adminToken);
  assert('4.4: Second admin transition to resolved succeeds (200)', patch2.status === 200);

  const adminDetailAfterUpdate2 = await request('GET', `/api/admin/reports/${report1.id}`, null, adminToken);
  assert('4.5: Status history now has exactly 3 entries in chronological order',
    adminDetailAfterUpdate2.body.data.status_history.length === 3 &&
    adminDetailAfterUpdate2.body.data.status_history[0].status === 'pending' &&
    adminDetailAfterUpdate2.body.data.status_history[1].status === 'under_review' &&
    adminDetailAfterUpdate2.body.data.status_history[2].status === 'resolved');

  // 5. Duplicate Prevention / Idempotency
  console.log('\n[5] Idempotency & Duplicate Prevention');
  const duplicateAttempt = await reportsService.ensureInitialStatusHistory(
    report1.id, citizenId, 'Attempted duplicate insert'
  );
  assert('5.1: ensureInitialStatusHistory returned existing record',
    duplicateAttempt && duplicateAttempt.status === 'pending');

  const dbHistoryCount = await pool.query(
    `SELECT COUNT(*) FROM report_status_history WHERE report_id = $1 AND status = 'pending'`,
    [report1.id]
  );
  assert('5.2: Pending history count remains exactly 1 (no duplicates)',
    parseInt(dbHistoryCount.rows[0].count, 10) === 1);

  // 6. Transaction Rollback on Failure
  console.log('\n[6] Transaction Rollback Verification');
  let rollbackErrorCaught = false;
  const uniqueRollbackDesc = `Rollback Test Incident - ${Date.now()}`;

  try {
    await reportsService.createReport({
      user_id: citizenId,
      category_id: 1,
      description: uniqueRollbackDesc,
      latitude: 12.9716,
      longitude: 77.5946,
      _testHistoryFail: true,
    });
  } catch (err) {
    rollbackErrorCaught = true;
  }

  assert('6.1: Service threw error when history insert failed', rollbackErrorCaught);

  // Verify database contains NO orphaned report row
  const leakedReports = await pool.query(
    `SELECT id FROM reports WHERE description = $1`,
    [uniqueRollbackDesc]
  );
  assert('6.2: Report insert was completely rolled back (0 rows in reports table)',
    leakedReports.rows.length === 0);

  // Verify database contains NO orphaned history row
  const leakedHistory = await pool.query(
    `SELECT h.id FROM report_status_history h
     LEFT JOIN reports r ON h.report_id = r.id
     WHERE r.id IS NULL`
  );
  assert('6.3: No orphaned history entries created in database',
    leakedHistory.rows.length === 0);
}

// ===================== Teardown =====================

async function teardown() {
  console.log('\n🧹 CLEANUP: Removing temporary Phase 7.3 test data...');

  if (createdReportIds.length > 0) {
    await pool.query(
      `DELETE FROM reports WHERE id = ANY($1::int[])`,
      [createdReportIds]
    );
    console.log(`  Deleted test reports: ${createdReportIds.join(', ')}`);
  }

  if (citizenId || adminId) {
    await pool.query(
      `DELETE FROM users WHERE id IN ($1, $2)`,
      [citizenId, adminId]
    );
    console.log(`  Deleted test users: citizen=${citizenId}, admin=${adminId}`);
  }

  await pool.end();
  console.log('  Database pool closed\n');
}

// ===================== Main =====================

async function main() {
  try {
    await setup();
    await runTests();
  } catch (err) {
    console.error('Fatal test error:', err);
    failed++;
  } finally {
    await teardown();
  }

  console.log('============================================================');
  console.log(`  PHASE 7.3 RESULTS: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('============================================================');

  if (failed > 0) process.exit(1);
}

main();
