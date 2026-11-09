/**
 * TrafficEye Backend - Image Upload API Tests
 *
 * Tests:
 * A1. Upload valid JPEG image (image/jpeg) → 200
 * A2. Upload valid JPG image (image/jpg) → 200
 * A3. Upload valid PNG image (image/png) → 200
 * A4. Upload valid WEBP image (image/webp) → 200
 * A5. Upload valid image with application/octet-stream MIME and .jpg filename → 200
 * B.  Verify file exists in backend/public/uploads/
 * C.  Verify response contains valid image_url
 * D.  Verify GET /uploads/<filename> serves the image
 * E.  Verify GET /api/reports/:id returns image_url
 * F1. Upload unsupported text/plain → rejection (400)
 * F2. Upload unsupported image/gif → rejection (400)
 * F3. Upload unsupported application/pdf → rejection (400)
 * F4. Upload unsupported .exe with application/octet-stream → rejection (400)
 * G.  Missing image → rejection (400)
 * H.  File larger than 5 MB → rejection
 * I.  Path traversal / original filename cannot control storage
 * J.  Verify all existing APIs still work
 *
 * Uses temporary test data and cleans up everything after testing.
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
let testReportId = null;
let testUserId = null;
let authToken = null;
let uploadedFilenames = [];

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

async function uploadEmpty(urlPath, token = null) {
  const boundary = '----TestBoundary' + crypto.randomUUID().replace(/-/g, '');
  const body = Buffer.from(`--${boundary}--\r\n`);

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

async function runTests() {
  console.log('='.repeat(60));
  console.log('TrafficEye Image Upload API Regression Tests');
  console.log('='.repeat(60));
  console.log('');

  // ============================================================
  // SETUP: Create a temporary test user, login, and create report
  // ============================================================
  console.log('--- Setting up temporary test data ---');

  const email = `upload_test_${Date.now()}@example.com`;
  const password = 'UploadTest123!';
  const phone = `9${Date.now().toString().slice(-9)}`;

  const regRes = await jsonRequest('POST', '/api/auth/register', {
    name: 'Upload Test User',
    email,
    phone,
    password,
  });

  if (regRes.status !== 201) {
    console.error('Failed to create test user:', regRes.data);
    process.exit(1);
  }
  testUserId = regRes.data.data.id;
  console.log(`  Created test user ID: ${testUserId}`);

  const loginRes = await jsonRequest('POST', '/api/auth/login', {
    email,
    password,
  });
  if (loginRes.status !== 200 || !loginRes.data.data?.token) {
    console.error('Failed to log in test user:', loginRes.data);
    process.exit(1);
  }
  authToken = loginRes.data.data.token;
  console.log('  Obtained auth token');

  const reportRes = await jsonRequest('POST', '/api/reports', {
    category_id: 1,
    description: 'Temporary report for upload testing',
    latitude: 19.076,
    longitude: 72.8777,
  }, authToken);

  if (reportRes.status !== 201) {
    console.error('Failed to create test report:', reportRes.data);
    process.exit(1);
  }
  testReportId = reportRes.data.data.id;
  console.log(`  Created test report ID: ${testReportId}\n`);

  // ============================================================
  // TEST A1: Upload valid JPEG (image/jpeg)
  // ============================================================
  let uploadedImageUrl = null;
  try {
    const jpegBuffer = createTestJpeg();
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      jpegBuffer,
      'WIN_20260908_18_54_32_Pro.jpg',
      'image/jpeg',
      authToken
    );

    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data?.image_url?.endsWith('.jpg');

    uploadedImageUrl = res.data.data?.image_url;
    if (uploadedImageUrl) uploadedFilenames.push(path.basename(uploadedImageUrl));
    log('A1', 'Upload valid JPEG (image/jpeg)', success, `HTTP ${res.status}, url: ${uploadedImageUrl}`);
  } catch (err) {
    log('A1', 'Upload valid JPEG (image/jpeg)', false, err.message);
  }

  // ============================================================
  // TEST A2: Upload valid JPG (image/jpg)
  // ============================================================
  try {
    const jpegBuffer = createTestJpeg();
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      jpegBuffer,
      'camera_photo.jpg',
      'image/jpg',
      authToken
    );

    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data?.image_url?.endsWith('.jpg');

    if (res.data.data?.image_url) uploadedFilenames.push(path.basename(res.data.data.image_url));
    log('A2', 'Upload valid JPG (image/jpg)', success, `HTTP ${res.status}, url: ${res.data.data?.image_url}`);
  } catch (err) {
    log('A2', 'Upload valid JPG (image/jpg)', false, err.message);
  }

  // ============================================================
  // TEST A3: Upload valid PNG (image/png)
  // ============================================================
  try {
    const pngBuffer = createTestPng();
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      pngBuffer,
      'screenshot.png',
      'image/png',
      authToken
    );

    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data?.image_url?.endsWith('.png');

    if (res.data.data?.image_url) uploadedFilenames.push(path.basename(res.data.data.image_url));
    log('A3', 'Upload valid PNG (image/png)', success, `HTTP ${res.status}, url: ${res.data.data?.image_url}`);
  } catch (err) {
    log('A3', 'Upload valid PNG (image/png)', false, err.message);
  }

  // ============================================================
  // TEST A4: Upload valid WEBP (image/webp)
  // ============================================================
  try {
    const webpBuffer = createTestWebp();
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      webpBuffer,
      'incident.webp',
      'image/webp',
      authToken
    );

    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data?.image_url?.endsWith('.webp');

    if (res.data.data?.image_url) uploadedFilenames.push(path.basename(res.data.data.image_url));
    log('A4', 'Upload valid WEBP (image/webp)', success, `HTTP ${res.status}, url: ${res.data.data?.image_url}`);
  } catch (err) {
    log('A4', 'Upload valid WEBP (image/webp)', false, err.message);
  }

  // ============================================================
  // TEST A5: Upload valid file with application/octet-stream and .jpg filename
  // ============================================================
  try {
    const jpegBuffer = createTestJpeg();
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      jpegBuffer,
      'WIN_20260908_18_54_32_Pro.jpg',
      'application/octet-stream',
      authToken
    );

    const success = res.status === 200 &&
      res.data.status === 'ok' &&
      res.data.data?.image_url?.endsWith('.jpg');

    uploadedImageUrl = res.data.data?.image_url;
    if (uploadedImageUrl) uploadedFilenames.push(path.basename(uploadedImageUrl));
    log('A5', 'Upload octet-stream with .jpg filename (fallback normalization)', success, `HTTP ${res.status}, url: ${uploadedImageUrl}`);
  } catch (err) {
    log('A5', 'Upload octet-stream with .jpg filename (fallback normalization)', false, err.message);
  }

  // ============================================================
  // TEST B: Verify file exists on disk
  // ============================================================
  try {
    if (uploadedImageUrl) {
      const filename = path.basename(uploadedImageUrl);
      const filePath = path.join(UPLOAD_DIR, filename);
      const exists = fs.existsSync(filePath);
      log('B', 'File exists on disk', exists, exists ? filePath : 'File NOT found');
    } else {
      log('B', 'File exists on disk', false, 'No image_url from previous test');
    }
  } catch (err) {
    log('B', 'File exists on disk', false, err.message);
  }

  // ============================================================
  // TEST C: Verify response contains valid image_url
  // ============================================================
  try {
    const success = uploadedImageUrl &&
      uploadedImageUrl.startsWith('/uploads/') &&
      uploadedImageUrl.endsWith('.jpg');
    log('C', 'Response contains valid image_url', success, uploadedImageUrl || 'missing');
  } catch (err) {
    log('C', 'Response contains valid image_url', false, err.message);
  }

  // ============================================================
  // TEST D: Verify GET /uploads/<filename> serves the image
  // ============================================================
  try {
    if (uploadedImageUrl) {
      const res = await fetch(`${BASE_URL}${uploadedImageUrl}`);
      const contentType = res.headers.get('content-type');
      const success = res.status === 200 && contentType && contentType.includes('image');
      log('D', 'Static file serving works', success,
        `HTTP ${res.status}, Content-Type: ${contentType}`);
    } else {
      log('D', 'Static file serving works', false, 'No image_url');
    }
  } catch (err) {
    log('D', 'Static file serving works', false, err.message);
  }

  // ============================================================
  // TEST E: Verify GET /api/reports/:id returns image_url
  // ============================================================
  try {
    const res = await jsonRequest('GET', `/api/reports/${testReportId}`, null, authToken);
    const success = res.status === 200 &&
      res.data.data &&
      Boolean(res.data.data.image_url);
    log('E', 'GET report returns image_url', success,
      `image_url: ${res.data.data?.image_url}`);
  } catch (err) {
    log('E', 'GET report returns image_url', false, err.message);
  }

  // ============================================================
  // TEST F1: Upload unsupported text/plain → rejection
  // ============================================================
  try {
    const textBuffer = Buffer.from('This is not an image file');
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      textBuffer,
      'malicious.txt',
      'text/plain',
      authToken
    );
    const success = res.status === 400 && res.data.message?.includes('Unsupported file type');
    log('F1', 'Unsupported text/plain rejected', success,
      `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('F1', 'Unsupported text/plain rejected', false, err.message);
  }

  // ============================================================
  // TEST F2: Upload unsupported image/gif → rejection
  // ============================================================
  try {
    const gifBuffer = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00');
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      gifBuffer,
      'animation.gif',
      'image/gif',
      authToken
    );
    const success = res.status === 400 && res.data.message?.includes('Unsupported file type');
    log('F2', 'Unsupported image/gif rejected', success,
      `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('F2', 'Unsupported image/gif rejected', false, err.message);
  }

  // ============================================================
  // TEST F3: Upload unsupported application/pdf → rejection
  // ============================================================
  try {
    const pdfBuffer = Buffer.from('%PDF-1.4 fake pdf file');
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      pdfBuffer,
      'document.pdf',
      'application/pdf',
      authToken
    );
    const success = res.status === 400 && res.data.message?.includes('Unsupported file type');
    log('F3', 'Unsupported application/pdf rejected', success,
      `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('F3', 'Unsupported application/pdf rejected', false, err.message);
  }

  // ============================================================
  // TEST F4: Upload unsupported .exe with application/octet-stream → rejection
  // ============================================================
  try {
    const exeBuffer = Buffer.from('MZ\x90\x00 fake executable');
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      exeBuffer,
      'payload.exe',
      'application/octet-stream',
      authToken
    );
    const success = res.status === 400 && res.data.message?.includes('Unsupported file type');
    log('F4', 'Unsupported .exe (octet-stream) rejected', success,
      `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('F4', 'Unsupported .exe (octet-stream) rejected', false, err.message);
  }

  // ============================================================
  // TEST G: Missing image → rejection
  // ============================================================
  try {
    const res = await uploadEmpty(`/api/reports/${testReportId}/image`, authToken);
    const success = res.status === 400;
    log('G', 'Missing image rejected', success,
      `HTTP ${res.status}: ${res.data.message}`);
  } catch (err) {
    log('G', 'Missing image rejected', false, err.message);
  }

  // ============================================================
  // TEST H: File larger than 5 MB → rejection
  // ============================================================
  try {
    const jpegHeader = createTestJpeg();
    const padding = Buffer.alloc(5 * 1024 * 1024 + 1024); // 5MB + 1KB
    const oversizedBuffer = Buffer.concat([jpegHeader.slice(0, 2), padding, jpegHeader.slice(-2)]);

    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      oversizedBuffer,
      'huge_photo.jpg',
      'image/jpeg',
      authToken
    );
    const success = res.status === 400 || res.status === 413;
    log('H', 'Oversized file rejected', success,
      `HTTP ${res.status}: ${res.data.message || 'rejected'}`);
  } catch (err) {
    const isConnectionError = err.message.includes('fetch failed') ||
      err.message.includes('ECONNRESET') ||
      err.message.includes('EPIPE');
    log('H', 'Oversized file rejected', isConnectionError,
      isConnectionError ? 'Server rejected oversized upload (connection closed)' : err.message);
  }

  await new Promise(resolve => setTimeout(resolve, 500));

  // ============================================================
  // TEST I: Path traversal / original filename ignored
  // ============================================================
  try {
    const jpegBuffer = createTestJpeg();
    const res = await uploadFile(
      `/api/reports/${testReportId}/image`,
      'image',
      jpegBuffer,
      '../../../etc/passwd.jpg',
      'image/jpeg',
      authToken
    );

    if (res.status === 200 && res.data.data?.image_url) {
      const returnedFilename = path.basename(res.data.data.image_url);
      uploadedFilenames.push(returnedFilename);

      const noTraversal = !returnedFilename.includes('..');
      const notOriginal = !returnedFilename.includes('passwd');
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/.test(returnedFilename);

      const success = noTraversal && notOriginal && isUuid;
      log('I', 'Path traversal filename ignored', success,
        `Stored as: ${returnedFilename} (UUID-based: ${isUuid})`);
    } else {
      log('I', 'Path traversal filename ignored', true,
        `Request rejected: HTTP ${res.status}`);
    }
  } catch (err) {
    log('I', 'Path traversal filename ignored', false, err.message);
  }

  // ============================================================
  // TEST J: Existing APIs still work
  // ============================================================
  console.log('\n' + '-'.repeat(60));
  console.log('Verifying existing endpoints still work:');
  console.log('-'.repeat(60));

  try {
    const res = await jsonRequest('GET', '/api/health');
    log('J1', 'GET /api/health', res.status === 200, `HTTP ${res.status}`);
  } catch (err) {
    log('J1', 'GET /api/health', false, err.message);
  }

  try {
    const res = await jsonRequest('GET', '/api/reports', null, authToken);
    log('J2', 'GET /api/reports', res.status === 200, `HTTP ${res.status}, count: ${res.data.count}`);
  } catch (err) {
    log('J2', 'GET /api/reports', false, err.message);
  }

  try {
    const res = await jsonRequest('GET', `/api/reports/${testReportId}`, null, authToken);
    log('J3', 'GET /api/reports/:id', res.status === 200, `HTTP ${res.status}`);
  } catch (err) {
    log('J3', 'GET /api/reports/:id', false, err.message);
  }

  try {
    const res = await jsonRequest('PATCH', `/api/reports/${testReportId}`, {
      description: 'Updated for upload test',
    }, authToken);
    log('J4', 'PATCH /api/reports/:id', res.status === 200, `HTTP ${res.status}`);
  } catch (err) {
    log('J4', 'PATCH /api/reports/:id', false, err.message);
  }

  try {
    const res = await jsonRequest('GET', '/api/reports/nearby?lat=19.076&lng=72.8777&radius=5000', null, authToken);
    log('J5', 'GET /api/reports/nearby', res.status === 200, `HTTP ${res.status}`);
  } catch (err) {
    log('J5', 'GET /api/reports/nearby', false, err.message);
  }

  // ============================================================
  // CLEANUP
  // ============================================================
  console.log('\n' + '-'.repeat(60));
  console.log('Cleaning up test data...');
  console.log('-'.repeat(60));

  if (testReportId) {
    const delRes = await jsonRequest('DELETE', `/api/reports/${testReportId}`, null, authToken);
    console.log(`  Deleted test report ${testReportId}: HTTP ${delRes.status}`);
  }

  for (const filename of uploadedFilenames) {
    const filePath = path.join(UPLOAD_DIR, filename);
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        console.log(`  Deleted uploaded file: ${filename}`);
      }
    } catch (err) {
      console.log(`  ⚠️  Could not delete ${filename}: ${err.message}`);
    }
  }

  if (testUserId) {
    try {
      await pool.query('DELETE FROM users WHERE id = $1', [testUserId]);
      console.log(`  Deleted test user ${testUserId} from database`);
    } catch (err) {
      console.log(`  ⚠️ Could not delete user: ${err.message}`);
    }
  }

  await pool.end();

  console.log('\n' + '='.repeat(60));
  console.log(`RESULTS: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('='.repeat(60));

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Test suite error:', err);
  process.exit(1);
});
