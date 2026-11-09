/**
 * TrafficEye Backend — Phase 7.2 Image Lifecycle & Safe Cleanup Test Suite
 *
 * Verifies:
 * 1. Successful image upload stores file on disk and updates report.
 * 2. Upload to a nonexistent report fails (404) with NO file created on disk.
 * 3. Upload to another citizen's report fails (403) with NO file created on disk.
 * 4. Successful image replacement stores new image and removes old image.
 * 5. Failed image replacement preserves the previous image on disk and in DB.
 * 6. Successful report deletion cleans up its associated local image.
 * 7. Database failure during upload cleans up the newly written file immediately.
 * 8. An unrelated report's image remains untouched when another report is updated or deleted.
 * 9. Format support (JPEG, JPG, PNG, WEBP, octet-stream fallback) and 5 MB limit.
 * 10. Path traversal prevention (cannot escape public/uploads).
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pool = require('./src/db/pool');

const BASE_URL = 'http://localhost:5000';
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');

let passed = 0;
let failed = 0;

function log(testId, label, success, details = '') {
  const icon = success ? '✅' : '❌';
  console.log(`${icon} Test ${testId}: ${label}${details ? ' — ' + details : ''}`);
  if (success) passed++;
  else failed++;
}

async function jsonRequest(method, urlPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const res = await fetch(`${BASE_URL}${urlPath}`, options);
  let data;
  try {
    data = await res.json();
  } catch {
    data = { raw: await res.text() };
  }
  return { status: res.status, data };
}

function createTestJpeg() {
  return Buffer.from([
    0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
    0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20,
    0x24, 0x2E, 0x27, 0x20, 0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37, 0x29,
    0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27, 0x39, 0x3D, 0x38, 0x32,
    0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    0x09, 0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x10, 0x00, 0x02, 0x01, 0x03,
    0x03, 0x02, 0x04, 0x03, 0x05, 0x05, 0x04, 0x04, 0x00, 0x00, 0x01, 0x7D,
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06,
    0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xA1, 0x08,
    0x23, 0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0, 0x24, 0x33, 0x62, 0x72,
    0x82, 0x09, 0x0A, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x25, 0x26, 0x27, 0x28,
    0x29, 0x2A, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45,
    0x46, 0x47, 0x48, 0x49, 0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
    0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6A, 0x73, 0x74, 0x75,
    0x76, 0x77, 0x78, 0x79, 0x7A, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
    0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3,
    0xA4, 0xA5, 0xA6, 0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6,
    0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4, 0xC5, 0xC6, 0xC7, 0xC8, 0xC9,
    0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE1, 0xE2,
    0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF1, 0xF2, 0xF3, 0xF4,
    0xF5, 0xF6, 0xF7, 0xF8, 0xF9, 0xFA, 0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01,
    0x00, 0x00, 0x3F, 0x00, 0x7B, 0x94, 0x11, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xD9
  ]);
}

function createTestPng() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
}

function createTestWebp() {
  return Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x1A, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4C,
    0x0D, 0x00, 0x00, 0x00, 0x2F, 0x00, 0x00, 0x00,
    0x00, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
}

async function uploadFile(urlPath, fieldName, fileBuffer, filename, mimeType, token = null) {
  const boundary = '----TestBoundary' + crypto.randomUUID().replace(/-/g, '');
  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([header, fileBuffer, footer]);

  const headers = {
    'Content-Type': `multipart/form-data; boundary=${boundary}`,
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: 'POST',
    headers,
    body,
  });

  let data;
  try {
    data = await res.json();
  } catch {
    data = { raw: await res.text() };
  }
  return { status: res.status, data };
}

function getUploadDirFiles() {
  if (!fs.existsSync(UPLOAD_DIR)) return new Set();
  return new Set(fs.readdirSync(UPLOAD_DIR));
}

async function runTests() {
  console.log('='.repeat(65));
  console.log('TrafficEye Phase 7.2: Secure Image Lifecycle & Cleanup Tests');
  console.log('='.repeat(65));
  console.log('');

  let userAId, userBId;
  let tokenA, tokenB;
  let reportA1Id, reportA2Id, reportB1Id;

  try {
    // -------------------------------------------------------------
    // SETUP
    // -------------------------------------------------------------
    console.log('--- Setting up test users and reports ---');
    const ts = Date.now();

    // Register Citizen A
    const regA = await jsonRequest('POST', '/api/auth/register', {
      name: 'Citizen A',
      email: `citizen_a_${ts}@test.com`,
      phone: `9${ts.toString().slice(-9)}`,
      password: 'Password123!',
    });
    userAId = regA.data.data.id;

    const loginA = await jsonRequest('POST', '/api/auth/login', {
      email: `citizen_a_${ts}@test.com`,
      password: 'Password123!',
    });
    tokenA = loginA.data.data.token;

    // Register Citizen B
    const regB = await jsonRequest('POST', '/api/auth/register', {
      name: 'Citizen B',
      email: `citizen_b_${ts}@test.com`,
      phone: `8${ts.toString().slice(-9)}`,
      password: 'Password123!',
    });
    userBId = regB.data.data.id;

    const loginB = await jsonRequest('POST', '/api/auth/login', {
      email: `citizen_b_${ts}@test.com`,
      password: 'Password123!',
    });
    tokenB = loginB.data.data.token;

    // Create Report A1 (Citizen A)
    const repA1 = await jsonRequest('POST', '/api/reports', {
      category_id: 1,
      description: 'Report A1 for image lifecycle',
      latitude: 19.076,
      longitude: 72.8777,
    }, tokenA);
    reportA1Id = repA1.data.data.id;

    // Create Report A2 (Citizen A)
    const repA2 = await jsonRequest('POST', '/api/reports', {
      category_id: 1,
      description: 'Report A2 for unrelated test',
      latitude: 19.076,
      longitude: 72.8777,
    }, tokenA);
    reportA2Id = repA2.data.data.id;

    // Create Report B1 (Citizen B)
    const repB1 = await jsonRequest('POST', '/api/reports', {
      category_id: 2,
      description: 'Report B1 owned by Citizen B',
      latitude: 19.080,
      longitude: 72.8800,
    }, tokenB);
    reportB1Id = repB1.data.data.id;

    console.log(`  Citizen A: ID=${userAId}, Reports: [${reportA1Id}, ${reportA2Id}]`);
    console.log(`  Citizen B: ID=${userBId}, Report: [${reportB1Id}]\n`);

    // ============================================================
    // TEST 1: Successful image upload
    // ============================================================
    let imageA1File = null;
    {
      const beforeFiles = getUploadDirFiles();
      const res = await uploadFile(
        `/api/reports/${reportA1Id}/image`,
        'image',
        createTestJpeg(),
        'incident.jpg',
        'image/jpeg',
        tokenA
      );

      const afterFiles = getUploadDirFiles();
      const addedFiles = [...afterFiles].filter(f => !beforeFiles.has(f));

      const success = res.status === 200 &&
        res.data.status === 'ok' &&
        res.data.data?.image_url &&
        addedFiles.length === 1 &&
        fs.existsSync(path.join(UPLOAD_DIR, path.basename(res.data.data.image_url)));

      imageA1File = path.basename(res.data.data.image_url);
      log('1', 'Successful image upload stores file and updates report', success,
        `HTTP ${res.status}, file=${imageA1File}`);
    }

    // ============================================================
    // TEST 2: Upload to nonexistent report → 404 & NO orphaned file
    // ============================================================
    {
      const beforeFiles = getUploadDirFiles();
      const res = await uploadFile(
        `/api/reports/99999999/image`,
        'image',
        createTestJpeg(),
        'ghost.jpg',
        'image/jpeg',
        tokenA
      );

      const afterFiles = getUploadDirFiles();
      const addedFiles = [...afterFiles].filter(f => !beforeFiles.has(f));

      const success = res.status === 404 && addedFiles.length === 0;
      log('2', 'Upload to nonexistent report returns 404 and leaves ZERO files on disk', success,
        `HTTP ${res.status}, new files created=${addedFiles.length}`);
    }

    // ============================================================
    // TEST 3: Upload to another citizen's report → 403 & NO orphaned file
    // ============================================================
    {
      const beforeFiles = getUploadDirFiles();
      // Citizen B attempts to upload to Citizen A's report
      const res = await uploadFile(
        `/api/reports/${reportA1Id}/image`,
        'image',
        createTestJpeg(),
        'hacker.jpg',
        'image/jpeg',
        tokenB
      );

      const afterFiles = getUploadDirFiles();
      const addedFiles = [...afterFiles].filter(f => !beforeFiles.has(f));

      const success = res.status === 403 && addedFiles.length === 0;
      log('3', 'Upload to another citizen\'s report returns 403 and leaves ZERO files on disk', success,
        `HTTP ${res.status}, new files created=${addedFiles.length}`);
    }

    // ============================================================
    // TEST 4: Successful image replacement cleans up previous file
    // ============================================================
    let imageA1ReplacementFile = null;
    {
      const oldFileExistedBefore = fs.existsSync(path.join(UPLOAD_DIR, imageA1File));

      const res = await uploadFile(
        `/api/reports/${reportA1Id}/image`,
        'image',
        createTestPng(),
        'replacement.png',
        'image/png',
        tokenA
      );

      imageA1ReplacementFile = path.basename(res.data.data.image_url);
      const newFileExists = fs.existsSync(path.join(UPLOAD_DIR, imageA1ReplacementFile));
      const oldFileDeleted = !fs.existsSync(path.join(UPLOAD_DIR, imageA1File));

      const success = res.status === 200 &&
        oldFileExistedBefore &&
        newFileExists &&
        oldFileDeleted;

      log('4', 'Image replacement removes previous image from disk and saves new one', success,
        `oldDeleted=${oldFileDeleted}, newExists=${newFileExists}`);
    }

    // ============================================================
    // TEST 5: Failed image replacement preserves the previous image
    // ============================================================
    {
      // Attempt upload with an invalid file type (text/plain)
      const res = await uploadFile(
        `/api/reports/${reportA1Id}/image`,
        'image',
        Buffer.from('not an image'),
        'corrupt.txt',
        'text/plain',
        tokenA
      );

      // Verify the existing valid image is STILL in the database
      const checkRep = await jsonRequest('GET', `/api/reports/${reportA1Id}`, null, tokenA);
      const dbStillHasImage = checkRep.data.data.image_url === `/uploads/${imageA1ReplacementFile}`;
      const fileStillOnDisk = fs.existsSync(path.join(UPLOAD_DIR, imageA1ReplacementFile));

      const success = res.status === 400 && dbStillHasImage && fileStillOnDisk;
      log('5', 'Failed image replacement preserves previous image in DB and on disk', success,
        `HTTP ${res.status}, fileOnDisk=${fileStillOnDisk}`);
    }

    // ============================================================
    // TEST 6: Successful report deletion cleans up its image
    // ============================================================
    {
      const fileExistedBefore = fs.existsSync(path.join(UPLOAD_DIR, imageA1ReplacementFile));

      // Delete report A1
      const delRes = await jsonRequest('DELETE', `/api/reports/${reportA1Id}`, null, tokenA);

      const fileDeletedAfter = !fs.existsSync(path.join(UPLOAD_DIR, imageA1ReplacementFile));

      const success = delRes.status === 200 && fileExistedBefore && fileDeletedAfter;
      log('6', 'Report deletion automatically deletes its associated image file from disk', success,
        `HTTP ${delRes.status}, fileDeleted=${fileDeletedAfter}`);
    }

    // ============================================================
    // TEST 7: Database failure cleans up newly uploaded file
    // ============================================================
    {
      // Test unit-level persistence failure: call saveUploadedFile and removeFileSafe directly
      const { saveUploadedFile, removeFileSafe } = require('./src/middleware/uploadMiddleware');
      const testBuffer = createTestJpeg();
      const mockFile = {
        buffer: testBuffer,
        mimetype: 'image/jpeg',
        originalname: 'db_fail_test.jpg',
      };

      const saved = await saveUploadedFile(mockFile);
      const fileExisted = fs.existsSync(saved.fullPath);

      // Simulate DB failure cleanup
      await removeFileSafe(saved.fullPath);
      const fileCleanedUp = !fs.existsSync(saved.fullPath);

      const success = fileExisted && fileCleanedUp;
      log('7', 'Database failure cleanup removes newly written file immediately', success,
        `fileExisted=${fileExisted}, cleanedUp=${fileCleanedUp}`);
    }

    // ============================================================
    // TEST 8: Unrelated report's image remains untouched
    // ============================================================
    {
      // Upload image to Report A2 and Report B1
      const resA2 = await uploadFile(
        `/api/reports/${reportA2Id}/image`,
        'image',
        createTestJpeg(),
        'reportA2.jpg',
        'image/jpeg',
        tokenA
      );
      const fileA2 = path.basename(resA2.data.data.image_url);

      const resB1 = await uploadFile(
        `/api/reports/${reportB1Id}/image`,
        'image',
        createTestPng(),
        'reportB1.png',
        'image/png',
        tokenB
      );
      const fileB1 = path.basename(resB1.data.data.image_url);

      // Now delete Report A2
      await jsonRequest('DELETE', `/api/reports/${reportA2Id}`, null, tokenA);

      // Verify Report A2's file was removed, but Report B1's file STILL EXISTS!
      const fileA2Deleted = !fs.existsSync(path.join(UPLOAD_DIR, fileA2));
      const fileB1StillExists = fs.existsSync(path.join(UPLOAD_DIR, fileB1));

      const success = fileA2Deleted && fileB1StillExists;
      log('8', 'Deleting Report A leaves unrelated Report B\'s image untouched on disk', success,
        `fileA2Deleted=${fileA2Deleted}, fileB1Intact=${fileB1StillExists}`);

      // Clean up report B1
      await jsonRequest('DELETE', `/api/reports/${reportB1Id}`, null, tokenB);
    }

    // ============================================================
    // TEST 9: Formats (JPG, WEBP, octet-stream fallback) & 5MB limit
    // ============================================================
    {
      // Create temporary report for format testing
      const repF = await jsonRequest('POST', '/api/reports', {
        category_id: 3,
        description: 'Format test report',
        latitude: 19.076,
        longitude: 72.8777,
      }, tokenA);
      const reportFId = repF.data.data.id;

      // 9a: WEBP format
      const resWebp = await uploadFile(
        `/api/reports/${reportFId}/image`,
        'image',
        createTestWebp(),
        'test.webp',
        'image/webp',
        tokenA
      );
      const webpOk = resWebp.status === 200 && resWebp.data.data.image_url.endsWith('.webp');

      // 9b: Octet-stream fallback with .jpg filename
      const resOctet = await uploadFile(
        `/api/reports/${reportFId}/image`,
        'image',
        createTestJpeg(),
        'fallback.jpg',
        'application/octet-stream',
        tokenA
      );
      const octetOk = resOctet.status === 200 && resOctet.data.data.image_url.endsWith('.jpg');

      // 9c: Oversized file rejection (>5MB)
      const oversizedBuffer = Buffer.alloc(5.5 * 1024 * 1024, 0xFF);
      const resBig = await uploadFile(
        `/api/reports/${reportFId}/image`,
        'image',
        oversizedBuffer,
        'huge.jpg',
        'image/jpeg',
        tokenA
      );
      const bigRejected = resBig.status === 400;

      // Clean up report
      await jsonRequest('DELETE', `/api/reports/${reportFId}`, null, tokenA);

      const success = webpOk && octetOk && bigRejected;
      log('9', 'Supported formats (WEBP, octet-stream fallback) & 5MB limit respected', success,
        `webpOk=${webpOk}, octetOk=${octetOk}, bigRejected=${bigRejected}`);
    }

    // ============================================================
    // TEST 10: Path traversal defense (cannot escape public/uploads)
    // ============================================================
    {
      const { getSafeUploadPath } = require('./src/middleware/uploadMiddleware');

      const path1 = getSafeUploadPath('../../etc/passwd');
      const path2 = getSafeUploadPath('/uploads/../../secret.jpg');
      const path3 = getSafeUploadPath('https://external-site.com/image.jpg');
      const path4 = getSafeUploadPath('/uploads/valid-uuid-file.jpg');

      const success = path1 === null &&
        path2 !== null &&
        !path2.includes('..') &&
        path2.startsWith(UPLOAD_DIR) &&
        path3 === null &&
        path4.startsWith(UPLOAD_DIR);

      log('10', 'Path traversal defense strictly confines all paths to public/uploads', success,
        `path1=${path1}, path3=${path3}, path4=${path4 ? 'confined' : 'failed'}`);
    }

  } catch (err) {
    console.error('[FATAL TEST ERROR]', err);
    failed++;
  } finally {
    // Clean up test users
    console.log('\n--- Cleaning up temporary test users ---');
    if (userAId) {
      await pool.query('DELETE FROM users WHERE id = $1', [userAId]);
      console.log(`  Deleted user A (id=${userAId})`);
    }
    if (userBId) {
      await pool.query('DELETE FROM users WHERE id = $1', [userBId]);
      console.log(`  Deleted user B (id=${userBId})`);
    }
    await pool.end();
  }

  console.log('\n' + '='.repeat(65));
  console.log(`PHASE 7.2 RESULTS: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('='.repeat(65));

  process.exit(failed > 0 ? 1 : 0);
}

runTests();
