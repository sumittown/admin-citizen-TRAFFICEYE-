/**
 * TrafficEye Backend - Authentication API Tests (Step 3.4)
 *
 * Tests all authentication endpoints:
 * A. Successful registration
 * B. Duplicate email
 * C. Duplicate phone
 * D. Invalid registration data
 * E. Successful login
 * F. Wrong password
 * G. Unknown email
 * H. /api/auth/me with valid token
 * I. /api/auth/me without token
 * J. /api/auth/me with invalid token
 * K. Verify password_hash is never returned
 *
 * Also verifies existing endpoints still work.
 * Cleans up all temporary test users after testing.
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

// Test user credentials (unique to avoid collision with real data)
const TEST_USER = {
  name: 'Test Auth User',
  email: `test_auth_${Date.now()}@example.com`,
  phone: `9${Date.now().toString().slice(-9)}`, // unique 10-digit phone
  password: 'TestPassword123',
};

const TEST_USER_2 = {
  name: 'Test Auth User 2',
  email: `test_auth2_${Date.now()}@example.com`,
  phone: `8${Date.now().toString().slice(-9)}`, // unique 10-digit phone
  password: 'AnotherPass456',
};

let passed = 0;
let failed = 0;
let registeredUserIds = [];
let authToken = null;

function log(testId, label, success, details = '') {
  const icon = success ? '✅' : '❌';
  console.log(`${icon} Test ${testId}: ${label}${details ? ' - ' + details : ''}`);
  if (success) passed++;
  else failed++;
}

async function request(method, path, body = null, token = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) options.body = JSON.stringify(body);
  if (token) options.headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, options);
  const data = await res.json();
  return { status: res.status, data };
}

// Helper to check no password_hash in any object
function hasPasswordHash(obj) {
  if (!obj) return false;
  if (typeof obj === 'string') return false;
  if (typeof obj !== 'object') return false;

  for (const key of Object.keys(obj)) {
    if (key === 'password_hash') return true;
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      if (hasPasswordHash(obj[key])) return true;
    }
  }
  return false;
}

async function runTests() {
  console.log('='.repeat(60));
  console.log('TrafficEye Authentication API Tests (Step 3.4)');
  console.log('='.repeat(60));
  console.log(`Test user email: ${TEST_USER.email}`);
  console.log(`Test user phone: ${TEST_USER.phone}`);
  console.log('');

  // ============================================================
  // TEST A: Successful registration
  // ============================================================
  try {
    const res = await request('POST', '/api/auth/register', {
      name: TEST_USER.name,
      email: TEST_USER.email,
      phone: TEST_USER.phone,
      password: TEST_USER.password,
    });

    const success = res.status === 201 &&
      res.data.status === 'ok' &&
      res.data.data &&
      res.data.data.id &&
      res.data.data.name === TEST_USER.name &&
      res.data.data.role === 'citizen';

    log('A', 'Successful registration', success, `HTTP ${res.status}, user ID: ${res.data.data?.id}`);

    if (res.data.data?.id) {
      registeredUserIds.push(res.data.data.id);
    }
  } catch (err) {
    log('A', 'Successful registration', false, err.message);
  }

  // ============================================================
  // TEST B: Duplicate email
  // ============================================================
  try {
    const res = await request('POST', '/api/auth/register', {
      name: 'Duplicate Email User',
      email: TEST_USER.email, // same email
      phone: `7${Date.now().toString().slice(-9)}`,
      password: 'AnotherPass123',
    });

    const success = res.status === 409 && res.data.message.includes('Email');
    log('B', 'Duplicate email rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('B', 'Duplicate email rejected', false, err.message);
  }

  // ============================================================
  // TEST C: Duplicate phone
  // ============================================================
  try {
    const res = await request('POST', '/api/auth/register', {
      name: 'Duplicate Phone User',
      email: `dup_phone_${Date.now()}@example.com`,
      phone: TEST_USER.phone, // same phone
      password: 'AnotherPass123',
    });

    const success = res.status === 409 && res.data.message.includes('Phone');
    log('C', 'Duplicate phone rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('C', 'Duplicate phone rejected', false, err.message);
  }

  // ============================================================
  // TEST D: Invalid registration data
  // ============================================================

  // D1: Missing required fields
  try {
    const res = await request('POST', '/api/auth/register', {});
    const success = res.status === 400 && res.data.errors && res.data.errors.length > 0;
    log('D1', 'Missing fields rejected', success, `HTTP ${res.status}: ${JSON.stringify(res.data.errors)}`);
  } catch (err) {
    log('D1', 'Missing fields rejected', false, err.message);
  }

  // D2: Invalid email format
  try {
    const res = await request('POST', '/api/auth/register', {
      name: 'Bad Email',
      email: 'not-an-email',
      password: 'TestPassword123',
    });
    const success = res.status === 400 && res.data.message.includes('email');
    log('D2', 'Invalid email rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('D2', 'Invalid email rejected', false, err.message);
  }

  // D3: Short password
  try {
    const res = await request('POST', '/api/auth/register', {
      name: 'Short Pass',
      email: `shortpass_${Date.now()}@example.com`,
      password: '1234567',
    });
    const success = res.status === 400 && res.data.message.includes('8 characters');
    log('D3', 'Short password rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('D3', 'Short password rejected', false, err.message);
  }

  // D4: Invalid phone format
  try {
    const res = await request('POST', '/api/auth/register', {
      name: 'Bad Phone',
      email: `badphone_${Date.now()}@example.com`,
      phone: 'abc123',
      password: 'TestPassword123',
    });
    const success = res.status === 400 && res.data.message.includes('Phone');
    log('D4', 'Invalid phone rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('D4', 'Invalid phone rejected', false, err.message);
  }

  // ============================================================
  // TEST E: Successful login
  // ============================================================
  try {
    const res = await request('POST', '/api/auth/login', {
      email: TEST_USER.email,
      password: TEST_USER.password,
    });

    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data &&
      res.data.data.token &&
      res.data.data.user &&
      res.data.data.user.id &&
      res.data.data.user.role === 'citizen';

    authToken = res.data.data?.token;
    log('E', 'Successful login', success, `HTTP ${res.status}, token received: ${!!authToken}`);
  } catch (err) {
    log('E', 'Successful login', false, err.message);
  }

  // ============================================================
  // TEST F: Wrong password
  // ============================================================
  try {
    const res = await request('POST', '/api/auth/login', {
      email: TEST_USER.email,
      password: 'WrongPassword999',
    });
    const success = res.status === 401 && res.data.message.includes('Invalid');
    log('F', 'Wrong password rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('F', 'Wrong password rejected', false, err.message);
  }

  // ============================================================
  // TEST G: Unknown email
  // ============================================================
  try {
    const res = await request('POST', '/api/auth/login', {
      email: `nonexistent_${Date.now()}@example.com`,
      password: 'AnyPassword123',
    });
    const success = res.status === 401 && res.data.message.includes('Invalid');
    log('G', 'Unknown email rejected', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('G', 'Unknown email rejected', false, err.message);
  }

  // ============================================================
  // TEST H: GET /api/auth/me with valid token
  // ============================================================
  try {
    const res = await request('GET', '/api/auth/me', null, authToken);
    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data &&
      res.data.data.name === TEST_USER.name &&
      res.data.data.email === TEST_USER.email.toLowerCase() &&
      res.data.data.role === 'citizen';

    log('H', '/me with valid token', success, `HTTP ${res.status}, user: ${res.data.data?.name}`);
  } catch (err) {
    log('H', '/me with valid token', false, err.message);
  }

  // ============================================================
  // TEST I: GET /api/auth/me without token
  // ============================================================
  try {
    const res = await request('GET', '/api/auth/me');
    const success = res.status === 401;
    log('I', '/me without token', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('I', '/me without token', false, err.message);
  }

  // ============================================================
  // TEST J: GET /api/auth/me with invalid token
  // ============================================================
  try {
    const res = await request('GET', '/api/auth/me', null, 'invalid.token.here');
    const success = res.status === 401;
    log('J', '/me with invalid token', success, `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('J', '/me with invalid token', false, err.message);
  }

  // ============================================================
  // TEST K: Verify password_hash is never returned
  // ============================================================
  try {
    // K1: Check registration response
    const regRes = await request('POST', '/api/auth/register', {
      name: TEST_USER_2.name,
      email: TEST_USER_2.email,
      phone: TEST_USER_2.phone,
      password: TEST_USER_2.password,
    });

    if (regRes.data.data?.id) {
      registeredUserIds.push(regRes.data.data.id);
    }

    const regHasHash = hasPasswordHash(regRes.data);
    log('K1', 'Registration response has no password_hash', !regHasHash,
      regHasHash ? 'FOUND password_hash!' : 'Clean');

    // K2: Check login response
    const loginRes = await request('POST', '/api/auth/login', {
      email: TEST_USER_2.email,
      password: TEST_USER_2.password,
    });

    const loginHasHash = hasPasswordHash(loginRes.data);
    log('K2', 'Login response has no password_hash', !loginHasHash,
      loginHasHash ? 'FOUND password_hash!' : 'Clean');

    // K3: Check /me response
    const meToken = loginRes.data.data?.token;
    if (meToken) {
      const meRes = await request('GET', '/api/auth/me', null, meToken);
      const meHasHash = hasPasswordHash(meRes.data);
      log('K3', '/me response has no password_hash', !meHasHash,
        meHasHash ? 'FOUND password_hash!' : 'Clean');
    } else {
      log('K3', '/me response has no password_hash', false, 'No token to test');
    }
  } catch (err) {
    log('K', 'password_hash never returned', false, err.message);
  }

  // ============================================================
  // EXISTING ENDPOINTS VERIFICATION
  // ============================================================
  console.log('');
  console.log('-'.repeat(60));
  console.log('Verifying existing endpoints still work:');
  console.log('-'.repeat(60));

  // Health check
  try {
    const res = await request('GET', '/api/health');
    const success = res.status === 200 && res.data.status === 'ok';
    log('L1', 'GET /api/health still works', success, `HTTP ${res.status}`);
  } catch (err) {
    log('L1', 'GET /api/health still works', false, err.message);
  }

  // Reports list (requires auth since Step 3.8)
  try {
    const res = await request('GET', '/api/reports', null, authToken);
    const success = res.status === 200 && res.data.status === 'ok';
    log('L2', 'GET /api/reports (with auth) still works', success, `HTTP ${res.status}, count: ${res.data.count}`);
  } catch (err) {
    log('L2', 'GET /api/reports (with auth) still works', false, err.message);
  }

  // Nearby reports (requires auth since Step 3.8)
  try {
    const res = await request('GET', '/api/reports/nearby?lat=19.0760&lng=72.8777&radius=5000', null, authToken);
    const success = res.status === 200 && res.data.status === 'ok';
    log('L3', 'GET /api/reports/nearby (with auth) still works', success, `HTTP ${res.status}, count: ${res.data.count}`);
  } catch (err) {
    log('L3', 'GET /api/reports/nearby (with auth) still works', false, err.message);
  }

  // ============================================================
  // ============================================================
  // CLEANUP
  // ============================================================
  console.log('');
  console.log('-'.repeat(60));
  console.log('Cleaning up test data...');
  console.log('-'.repeat(60));

  try {
    if (registeredUserIds.length > 0) {
      await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [registeredUserIds]);
      console.log(`  Deleted temporary test users: ${registeredUserIds.join(', ')}`);
    }
  } catch (err) {
    console.log(`  ⚠️  Failed to clean up test users: ${err.message}`);
  } finally {
    try {
      await pool.end();
    } catch (_) {}
  }

  // ============================================================
  // SUMMARY
  // ============================================================
  console.log('');
  console.log('='.repeat(60));
  console.log(`RESULTS: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('='.repeat(60));

  return failed === 0;
}

runTests()
  .then((allPassed) => {
    setTimeout(() => {
      process.exit(allPassed ? 0 : 1);
    }, 50);
  })
  .catch((err) => {
    console.error(err);
    setTimeout(() => {
      process.exit(1);
    }, 50);
  });

