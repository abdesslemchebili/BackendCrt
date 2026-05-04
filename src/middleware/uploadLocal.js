const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'uploads');

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_ROOT)) {
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    ensureUploadDir();
    cb(null, UPLOAD_ROOT);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname || '') || '';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

/** Photo de profil : images uniquement, 2 Mo max. */
const uploadAvatar = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (!file.mimetype || !/^image\/(jpeg|pjpeg|png|gif|webp)$/i.test(file.mimetype)) {
      cb(new Error('Format accepté : JPEG, PNG, GIF, WebP.'));
      return;
    }
    cb(null, true);
  },
});

/** Candidature publique : CV PDF ou Word, 5 Mo max. */
const uploadPublicCv = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const allowed = new Set([
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]);
    if (!file.mimetype || !allowed.has(file.mimetype)) {
      cb(new Error('CV : PDF ou Word (.doc, .docx) uniquement.'));
      return;
    }
    cb(null, true);
  },
});

module.exports = { upload, uploadAvatar, uploadPublicCv, UPLOAD_ROOT, ensureUploadDir };
