const Family = require('../models/Family');
const { getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');
const { isPointInCrtZone } = require('../utils/geoValidation');

const list = asyncHandler(async (req, res) => {
  const families = await Family.find({}).sort({ updatedAt: -1 }).lean();
  const mapped = families.map((f) => ({
    ...f,
    id: f._id.toString(),
    _id: undefined,
  }));
  res.json(mapped);
});

const create = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const familyIdentifier =
    body.familyIdentifier?.trim() ||
    `CRT-FAM-${Date.now().toString().slice(-6)}`;
  const name = String(body.name ?? '').trim();
  if (!name) {
    throw new HttpError(400, 'Le nom de la famille est requis.');
  }
  const members = Array.isArray(body.members) ? body.members : [];
  const lat = body.coordinates?.latitude;
  const lng = body.coordinates?.longitude;
  const outsideTerritory = !!body.outsideTerritory;
  if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    if (!isPointInCrtZone(lat, lng)) {
      if (!outsideTerritory) {
        throw new HttpError(
          400,
          'Coordonnées hors zone Radès / Ben Arous. Cochez « hors zone » si la coordination l’autorise.',
        );
      }
      if (!getRolePermissions(req.user.role).canValidateFamily) {
        throw new HttpError(403, 'Seule la coordination peut enregistrer une famille hors zone.');
      }
    }
  }
  const doc = await Family.create({
    familyIdentifier,
    name,
    location: body.location ?? '',
    coordinates: body.coordinates ?? undefined,
    membersCount: body.membersCount ?? (members.length || 1),
    lastVisit: body.lastVisit ?? new Date().toISOString(),
    lastHelpReceived: body.lastHelpReceived ?? '-',
    lastContact: body.lastContact ?? new Date().toISOString(),
    notes: body.notes ?? '',
    members,
    status: 'pending',
    timeline: ['Family request created'],
    outsideTerritory,
    territoryNote: String(body.territoryNote ?? '').trim(),
  });
  const json = doc.toJSON();
  res.status(201).json(json);
});

const updateStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const status = req.body?.status;
  const allowed = ['pending', 'approved', 'rejected', 'needs revision', 'archived'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, 'Statut invalide.');
  }
  const family = await Family.findById(id);
  if (!family) throw new HttpError(404, 'Famille introuvable.');
  const previousStatus = family.status;
  family.status = status;
  family.timeline = [...(family.timeline ?? []), `Status set to ${status}`];
  await family.save();
  await appendAudit(req.user, {
    action: 'family.status_changed',
    entityType: 'family',
    entityId: id,
    summary: `Famille ${family.name}: ${previousStatus} → ${status}`,
    meta: { previousStatus, status, familyIdentifier: family.familyIdentifier },
  });
  res.json(family.toJSON());
});

module.exports = { list, create, updateStatus };
