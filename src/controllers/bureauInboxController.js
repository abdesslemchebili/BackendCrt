const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const PublicVolunteerApplication = require('../models/PublicVolunteerApplication');
const PublicBoardContactMessage = require('../models/PublicBoardContactMessage');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { UPLOAD_ROOT } = require('../middleware/uploadLocal');

const STATUSES = new Set(['new', 'reviewed', 'archived']);

function requireObjectId(param) {
  if (!mongoose.isValidObjectId(param)) {
    throw new HttpError(400, 'Identifiant invalide.');
  }
}

function mapVolunteerApp(doc) {
  const o = doc && typeof doc.toJSON === 'function' ? doc.toJSON() : doc || {};
  const id = o.id != null ? String(o.id) : o._id != null ? String(o._id) : '';
  return {
    id,
    fullName: o.fullName,
    email: o.email,
    phone: o.phone,
    address: o.address,
    hasCv: Boolean(o.cvStoredName),
    cvOriginalName: o.cvOriginalName || '',
    status: o.status,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

function mapBoardMessage(doc) {
  const o = doc && typeof doc.toJSON === 'function' ? doc.toJSON() : doc || {};
  const id = o.id != null ? String(o.id) : o._id != null ? String(o._id) : '';
  return {
    id,
    fullName: o.fullName,
    email: o.email,
    phone: o.phone || '',
    subject: o.subject || '',
    message: o.message,
    status: o.status,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

function parseStatusFilter(raw) {
  if (raw == null || raw === '' || raw === 'all') return null;
  const s = String(raw).trim();
  if (!STATUSES.has(s)) {
    throw new HttpError(400, 'Filtre de statut invalide.');
  }
  return s;
}

const summary = asyncHandler(async (_req, res) => {
  const [
    applicationsNew,
    applicationsTotal,
    messagesNew,
    messagesTotal,
  ] = await Promise.all([
    PublicVolunteerApplication.countDocuments({ status: 'new' }),
    PublicVolunteerApplication.countDocuments({}),
    PublicBoardContactMessage.countDocuments({ status: 'new' }),
    PublicBoardContactMessage.countDocuments({}),
  ]);
  res.json({
    volunteerApplications: { newCount: applicationsNew, total: applicationsTotal },
    boardMessages: { newCount: messagesNew, total: messagesTotal },
  });
});

const listVolunteerApplications = asyncHandler(async (req, res) => {
  const status = parseStatusFilter(req.query.status);
  const q = status ? { status } : {};
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '80'), 10) || 80));
  const items = await PublicVolunteerApplication.find(q).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ items: items.map((row) => mapVolunteerApp(row)) });
});

const listBoardMessages = asyncHandler(async (req, res) => {
  const status = parseStatusFilter(req.query.status);
  const q = status ? { status } : {};
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '80'), 10) || 80));
  const items = await PublicBoardContactMessage.find(q).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ items: items.map((row) => mapBoardMessage(row)) });
});

const patchVolunteerApplication = asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);
  const status = req.body?.status;
  if (!STATUSES.has(String(status))) {
    throw new HttpError(400, 'Statut requis : new, reviewed ou archived.');
  }
  const doc = await PublicVolunteerApplication.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Candidature introuvable.');
  doc.status = status;
  await doc.save();
  res.json(mapVolunteerApp(doc));
});

const patchBoardMessage = asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);
  const status = req.body?.status;
  if (!STATUSES.has(String(status))) {
    throw new HttpError(400, 'Statut requis : new, reviewed ou archived.');
  }
  const doc = await PublicBoardContactMessage.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Message introuvable.');
  doc.status = status;
  await doc.save();
  res.json(mapBoardMessage(doc));
});

const downloadVolunteerCv = asyncHandler(async (req, res) => {
  requireObjectId(req.params.id);
  const doc = await PublicVolunteerApplication.findById(req.params.id).lean();
  if (!doc) throw new HttpError(404, 'Candidature introuvable.');
  if (!doc.cvStoredName) throw new HttpError(404, 'Aucun CV joint.');
  const abs = path.join(UPLOAD_ROOT, path.basename(doc.cvStoredName));
  if (!fs.existsSync(abs)) throw new HttpError(404, 'Fichier introuvable sur le serveur.');
  const mime = doc.cvMimeType || 'application/octet-stream';
  const safeName = (doc.cvOriginalName || 'cv.pdf').replace(/[^\w.\- ()\u00C0-\u024F]+/g, '_');
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  fs.createReadStream(abs).pipe(res);
});

module.exports = {
  summary,
  listVolunteerApplications,
  listBoardMessages,
  patchVolunteerApplication,
  patchBoardMessage,
  downloadVolunteerCv,
};
