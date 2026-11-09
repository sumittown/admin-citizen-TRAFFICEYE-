/**
 * TrafficEye Backend - Upload Middleware
 *
 * Configures multer for secure image upload handling.
 * - Accepts only JPEG, PNG, and WEBP images.
 * - Maximum file size: 5 MB.
 * - Generates safe unique filenames (never uses original filename).
 * - Prevents path traversal and arbitrary file storage.
 * - Stores files in backend/public/uploads/.
 */

const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

// Upload directory path (relative to backend root)
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'public', 'uploads');

// Allowed MIME types and their safe extensions
const ALLOWED_TYPES = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Map of allowed file extensions to normalized MIME types
const ALLOWED_EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

// Maximum file size: 5 MB
const MAX_FILE_SIZE = 5 * 1024 * 1024;

/**
 * Ensure the upload directory exists.
 * Called once at startup and is safe to call multiple times.
 */
function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    console.log('[Upload] Created upload directory:', UPLOAD_DIR);
  }
}

/**
 * Helper to derive safe file extension from file's MIME type or normalized extension.
 */
function getExtensionForFile(file) {
  if (!file) return null;
  let ext = ALLOWED_TYPES[file.mimetype];
  if (!ext && file.mimetype === 'application/octet-stream' && file.originalname) {
    const origExt = path.extname(file.originalname).toLowerCase();
    ext = ALLOWED_TYPES[ALLOWED_EXT_TO_MIME[origExt]];
  }
  return ext || null;
}

/**
 * Generate a safe unique filename: <uuid>.<ext>
 * Never uses user-supplied filenames to prevent path traversal.
 */
function generateSafeFilename(file) {
  const ext = getExtensionForFile(file);
  if (!ext) {
    throw new Error('Unsupported file type');
  }
  return `${crypto.randomUUID()}${ext}`;
}

/**
 * Validate and resolve a path to an upload file, strictly preventing path traversal.
 * Returns the absolute path if valid and within UPLOAD_DIR; otherwise null.
 */
function getSafeUploadPath(target) {
  if (!target || typeof target !== 'string') return null;

  // External URLs (e.g. http:// or https://) are not local files
  if (target.startsWith('http://') || target.startsWith('https://')) {
    return null;
  }

  // Extract basename to eliminate any directory traversal sequences
  const filename = path.basename(target);
  if (!filename || filename === '.' || filename === '..' || filename === 'uploads') {
    return null;
  }

  // Ensure file extension is one of the allowed image extensions
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXT_TO_MIME[ext]) {
    return null;
  }

  // Filename must consist of safe characters (alphanumeric, hyphens, underscores, dot)
  if (!/^[a-zA-Z0-9_\-\.]+$/.test(filename)) {
    return null;
  }

  const resolvedDir = path.resolve(UPLOAD_DIR);
  const resolvedPath = path.resolve(UPLOAD_DIR, filename);

  // Path containment check: target must be inside UPLOAD_DIR
  if (!resolvedPath.startsWith(resolvedDir + path.sep)) {
    return null;
  }

  return resolvedPath;
}

/**
 * Safely remove a file from UPLOAD_DIR without throwing on missing files.
 * Returns true if successfully removed, false otherwise.
 */
async function removeFileSafe(fullOrRelativePath) {
  if (!fullOrRelativePath) return false;
  const safePath = getSafeUploadPath(fullOrRelativePath);
  if (!safePath) return false;

  try {
    await fs.promises.unlink(safePath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return false; // Already deleted or doesn't exist
    }
    console.warn(`[uploadMiddleware] Warning: Could not remove file ${safePath}:`, err.message);
    return false;
  }
}

/**
 * Remove an uploaded image referenced by its public URL (e.g. /uploads/uuid.jpg).
 * Safely ignores external URLs and non-local paths.
 */
async function removeLocalUploadFile(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return false;
  if (!imageUrl.startsWith('/uploads/') && !imageUrl.startsWith('uploads/')) {
    return false;
  }
  return removeFileSafe(imageUrl);
}

/**
 * Controlled persistence: write file buffer from memory to disk inside UPLOAD_DIR.
 * Called only AFTER report existence and ownership have been verified.
 */
async function saveUploadedFile(file) {
  if (!file || !file.buffer) {
    throw new Error('No file buffer provided for saving');
  }
  ensureUploadDir();
  const filename = generateSafeFilename(file);
  const fullPath = path.join(UPLOAD_DIR, filename);
  await fs.promises.writeFile(fullPath, file.buffer);
  const imageUrl = `/uploads/${filename}`;
  return { filename, fullPath, imageUrl };
}

/**
 * Multer memory storage configuration.
 * Keeps file bytes in memory during parsing so that no file is written to disk
 * until report existence, ownership, and authorization are confirmed.
 */
const storage = multer.memoryStorage();

/**
 * File filter: reject files with unsupported MIME types.
 */
function fileFilter(_req, file, cb) {
  console.log('[UploadMiddleware] fileFilter evaluating file:', {
    fieldname: file.fieldname,
    originalname: file.originalname,
    encoding: file.encoding,
    mimetype: file.mimetype,
    headers: file.headers,
  });

  if (ALLOWED_TYPES[file.mimetype]) {
    console.log('[UploadMiddleware] Accepted by ALLOWED_TYPES:', file.mimetype);
    return cb(null, true);
  }

  // Handle generic octet-stream fallback when client provides a valid image filename
  if (file.mimetype === 'application/octet-stream' && file.originalname) {
    const origExt = path.extname(file.originalname).toLowerCase();
    const resolvedMime = ALLOWED_EXT_TO_MIME[origExt];
    if (resolvedMime) {
      console.log('[UploadMiddleware] Normalized application/octet-stream to', resolvedMime, 'based on extension', origExt);
      file.mimetype = resolvedMime;
      return cb(null, true);
    }
  }

  console.log('[UploadMiddleware] Rejected by fileFilter: mimetype', file.mimetype, 'not in ALLOWED_TYPES');
  cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'image'));
}

/**
 * Configured multer instance for single image upload with memory storage.
 * Field name: 'image', max file size: 5 MB.
 */
const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
});

module.exports = {
  upload,
  ensureUploadDir,
  UPLOAD_DIR,
  ALLOWED_TYPES,
  ALLOWED_EXT_TO_MIME,
  MAX_FILE_SIZE,
  getSafeUploadPath,
  removeFileSafe,
  removeLocalUploadFile,
  saveUploadedFile,
};
