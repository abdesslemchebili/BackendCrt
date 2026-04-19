const path = require('path');
const fs = require('fs');
const Attachment = require('../models/Attachment');
const { getRolePermissions } = require('../constants/roles');
const { hasPermission } = require('../services/effectivePermissions');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { UPLOAD_ROOT } = require('../middleware/uploadLocal');
const { convertUploadToWebpIfImage } = require('../utils/imageWebp');

function canUploadToEntity(req, entityType) {
  const p = getRolePermissions(req.user.role);
  if (entityType === 'family') {
    return p.canCreateFamily || p.canValidateFamily || p.canEditFamily;
  }
  if (entityType === 'campaign') {
    return p.canModerateAction || p.canCreateDirectAction;
  }
  if (entityType === 'signal_report') {
    return hasPermission(req.user, 'canCreateSignalReport');
  }
  if (entityType === 'internal_resource') {
    return hasPermission(req.user, 'canManageInternalResources');
  }
  if (entityType === 'volunteer_certificate') {
    return req.user.isAdmin || hasPermission(req.user, 'canValidateCertificates');
  }
  return false;
}

const listByEntity = asyncHandler(async (req, res) => {
  const { entityType, entityId } = req.query;
  if (!entityType || !entityId) {
    throw new HttpError(400, 'entityType et entityId requis.');
  }
  const items = await Attachment.find({ entityType, entityId }).sort({ createdAt: -1 }).lean();
  res.json(
    items.map((a) => ({
      ...a,
      id: a._id.toString(),
      _id: undefined,
      downloadPath: `/api/v1/attachments/${a._id.toString()}/file`,
    })),
  );
});

const uploadFile = asyncHandler(async (req, res) => {
  const entityType = req.body?.entityType;
  const entityId = req.body?.entityId;
  const allowed = new Set(['family', 'campaign', 'signal_report', 'internal_resource', 'volunteer_certificate']);
  if (!entityType || !entityId || !allowed.has(entityType)) {
    throw new HttpError(400, 'entityType ou entityId invalide.');
  }
  if (!canUploadToEntity(req, entityType)) {
    throw new HttpError(403, 'Accès refusé pour joindre un fichier.');
  }
  const file = req.file;
  if (!file) {
    throw new HttpError(400, 'Fichier manquant (champ file).');
  }
  const normalized = await convertUploadToWebpIfImage(file);
  const doc = await Attachment.create({
    entityType,
    entityId,
    storedName: normalized.storedName,
    originalName: file.originalname ?? '',
    mimeType: normalized.mimeType,
    size: normalized.size,
    uploadedByUserId: req.userId,
  });
  const json = doc.toJSON();
  res.status(201).json({
    ...json,
    downloadPath: `/api/v1/attachments/${doc.id}/file`,
  });
});

const download = asyncHandler(async (req, res) => {
  const doc = await Attachment.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Fichier introuvable.');
  const safeName = path.basename(doc.storedName || '');
  const abs = path.join(UPLOAD_ROOT, safeName);
  if (!fs.existsSync(abs)) {
    throw new HttpError(404, 'Fichier introuvable sur le disque.');
  }
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.originalName || 'file')}"`);
  fs.createReadStream(abs).pipe(res);
});

module.exports = {
  listByEntity,
  uploadFile,
  download,
};
