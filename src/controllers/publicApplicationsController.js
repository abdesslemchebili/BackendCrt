const fs = require('fs');
const path = require('path');
const PublicVolunteerApplication = require('../models/PublicVolunteerApplication');
const { sendPublicVolunteerApplicationReceivedEmail } = require('../services/transactionalEmails');
const { logger } = require('../logger');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');

function isValidEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

const createVolunteerApplication = asyncHandler(async (req, res) => {
  const fullName = String(req.body?.fullName ?? '').trim();
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const phone = String(req.body?.phone ?? '').trim();
  const address = String(req.body?.address ?? '').trim();

  if (fullName.length < 2) {
    throw new HttpError(400, 'Nom et prénom requis.');
  }
  if (!email || !isValidEmail(email)) {
    throw new HttpError(400, 'Adresse e-mail invalide.');
  }
  if (phone.length < 6) {
    throw new HttpError(400, 'Numéro de téléphone requis.');
  }
  if (address.length < 5) {
    throw new HttpError(400, 'Adresse requise.');
  }

  const file = req.file;
  if (file) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = new Set(['.pdf', '.doc', '.docx']);
    if (!allowedExt.has(ext)) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        /* ignore */
      }
      throw new HttpError(400, 'CV : fichier .pdf, .doc ou .docx uniquement.');
    }
  }

  const doc = await PublicVolunteerApplication.create({
    fullName,
    email,
    phone,
    address,
    cvStoredName: file ? file.filename : null,
    cvOriginalName: file ? (file.originalname ?? '') : '',
    cvMimeType: file ? (file.mimetype ?? '') : '',
    cvSize: file ? (file.size ?? 0) : 0,
  });

  sendPublicVolunteerApplicationReceivedEmail({
    to: email,
    fullName,
    hasCv: Boolean(file),
  }).catch((err) => logger.error({ err }, '[publicApplications] confirmation email failed'));

  res.status(201).json({ ok: true, id: doc.id });
});

module.exports = { createVolunteerApplication };
