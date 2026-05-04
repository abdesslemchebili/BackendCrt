const fs = require('fs');
const { logger } = require('../logger');
const path = require('path');
const sharp = require('sharp');
const { UPLOAD_ROOT } = require('../middleware/uploadLocal');

/** Types image matriciels convertibles en WebP (hors SVG). */
function isConvertibleImageMime(mime) {
  if (!mime || typeof mime !== 'string') return false;
  if (!mime.startsWith('image/')) return false;
  if (mime === 'image/svg+xml') return false;
  return true;
}

/**
 * Après multer : convertit les images en WebP sur disque et supprime l’original.
 * PDF et autres non-images sont laissés tels quels.
 *
 * @param {import('multer').File} file
 * @returns {Promise<{ storedName: string, mimeType: string, size: number }>}
 */
async function convertUploadToWebpIfImage(file) {
  const abs = path.join(UPLOAD_ROOT, file.filename);
  if (!fs.existsSync(abs)) {
    throw new Error('Fichier téléversé introuvable sur le disque.');
  }

  if (!isConvertibleImageMime(file.mimetype)) {
    return {
      storedName: file.filename,
      mimeType: file.mimetype || 'application/octet-stream',
      size: file.size ?? 0,
    };
  }

  if (file.mimetype === 'image/webp') {
    return {
      storedName: file.filename,
      mimeType: 'image/webp',
      size: file.size ?? 0,
    };
  }

  const base = path.parse(file.filename).name;
  const webpName = `${base}.webp`;
  const absWebp = path.join(UPLOAD_ROOT, webpName);

  try {
    await sharp(abs)
      .rotate()
      .webp({ quality: 82, effort: 4 })
      .toFile(absWebp);

    fs.unlinkSync(abs);
    const stat = fs.statSync(absWebp);
    return {
      storedName: webpName,
      mimeType: 'image/webp',
      size: stat.size,
    };
  } catch (err) {
    // Formats exotiques / erreur sharp : conserver le fichier original
    logger.warn({ err }, '[imageWebp] conversion WebP ignorée');
    return {
      storedName: file.filename,
      mimeType: file.mimetype || 'application/octet-stream',
      size: file.size ?? 0,
    };
  }
}

module.exports = { convertUploadToWebpIfImage, isConvertibleImageMime };
