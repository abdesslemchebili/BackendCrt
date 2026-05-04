const Family = require('../models/Family');
const { getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');
const { isPointInCrtZone } = require('../utils/geoValidation');
const { isTerritoryFamilyRadesZone } = require('../constants/familyRadesZones');
const {
  CRT_FAMILY_DIRECTORY_GOVERNORATE,
  CRT_FAMILY_DIRECTORY_DELEGATION,
} = require('../constants/territory');

function requireTerritoryRadesZone(bodyValue) {
  const z = String(bodyValue ?? '').trim();
  if (!isTerritoryFamilyRadesZone(z)) {
    throw new HttpError(
      400,
      'Quartier CRT (Radès / Ben Arous) obligatoire : choisir une zone parmi la liste officielle du périmètre.',
    );
  }
  return z;
}

function pickCoordinates(body) {
  const lat = body.coordinates?.latitude;
  const lng = body.coordinates?.longitude;
  if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { latitude: lat, longitude: lng };
  }
  return undefined;
}

async function assertCoordinatesAllowed(req, coordinates, outsideTerritory, territoryNote) {
  const lat = coordinates?.latitude;
  const lng = coordinates?.longitude;
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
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
  const radesZone = requireTerritoryRadesZone(body.radesZone);
  const members = Array.isArray(body.members) ? body.members : [];
  const coordinates = pickCoordinates(body);
  const outsideTerritory = !!body.outsideTerritory;
  await assertCoordinatesAllowed(req, coordinates, outsideTerritory, body.territoryNote);

  const address = String(body.address ?? body.location ?? '').trim();
  const location = String(body.location ?? address).trim();

  const doc = await Family.create({
    familyIdentifier,
    name,
    phonePrimary: String(body.phonePrimary ?? '').trim(),
    phoneSecondary: String(body.phoneSecondary ?? '').trim(),
    nationalId: String(body.nationalId ?? '').trim(),
    governorate: CRT_FAMILY_DIRECTORY_GOVERNORATE,
    delegation: CRT_FAMILY_DIRECTORY_DELEGATION,
    address,
    location: location || address,
    radesZone,
    coordinates,
    membersCount: body.membersCount != null ? Number(body.membersCount) : members.length || 1,
    childrenCount: body.childrenCount ?? null,
    elderlyCount: body.elderlyCount ?? null,
    disabledCount: body.disabledCount ?? null,
    incomeSource: body.incomeSource && ['none', 'daily', 'fixed', 'aid'].includes(body.incomeSource)
      ? body.incomeSource
      : 'none',
    monthlyIncome: body.monthlyIncome != null && Number.isFinite(Number(body.monthlyIncome)) ? Number(body.monthlyIncome) : null,
    employmentStatus: String(body.employmentStatus ?? '').trim(),
    housingStatus: String(body.housingStatus ?? '').trim(),
    waterAccess: body.waterAccess !== false,
    electricityAccess: body.electricityAccess !== false,
    sanitationAccess: body.sanitationAccess !== false,
    housingCondition: ['good', 'average', 'critical'].includes(body.housingCondition)
      ? body.housingCondition
      : 'average',
    needs: Array.isArray(body.needs) ? body.needs.map(String) : [],
    needsOtherDetail:
      Array.isArray(body.needs) && body.needs.map(String).includes('other')
        ? String(body.needsOtherDetail ?? '').trim()
        : '',
    priority: ['low', 'medium', 'high', 'urgent'].includes(body.priority) ? body.priority : 'medium',
    lastVisit: body.lastVisit ?? new Date().toISOString().slice(0, 10),
    lastHelpReceived: body.lastHelpReceived ?? '-',
    lastContact: body.lastContact ?? new Date().toISOString().slice(0, 10),
    notes: String(body.notes ?? ''),
    members,
    householdHistory: Array.isArray(body.householdHistory) ? body.householdHistory : [],
    status: 'pending',
    timeline: Array.isArray(body.timeline) && body.timeline.length ? body.timeline : ['Fiche foyer créée'],
    outsideTerritory,
    territoryNote: String(body.territoryNote ?? '').trim(),
  });
  const json = doc.toJSON();
  res.status(201).json(json);
});

/**
 * Mise à jour terrain (fiche complète ou partielle).
 */
const update = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const body = req.body ?? {};
  const p = getRolePermissions(req.user.role);
  if (!p.canEditFamily) {
    throw new HttpError(403, 'Modification de fiche non autorisée pour ce rôle.');
  }
  const family = await Family.findById(id);
  if (!family) throw new HttpError(404, 'Famille introuvable.');

  if (body.name != null) {
    const n = String(body.name).trim();
    if (!n) throw new HttpError(400, 'Le nom ne peut pas être vide.');
    family.name = n;
  }
  if (body.familyIdentifier != null) family.familyIdentifier = String(body.familyIdentifier).trim();
  if (body.phonePrimary != null) family.phonePrimary = String(body.phonePrimary).trim();
  if (body.phoneSecondary != null) family.phoneSecondary = String(body.phoneSecondary).trim();
  if (body.nationalId != null) family.nationalId = String(body.nationalId).trim();
  if (body.address != null) {
    family.address = String(body.address).trim();
    if (!family.location) family.location = family.address;
  }
  if (body.location != null) family.location = String(body.location).trim();
  if (body.radesZone != null) {
    family.radesZone = requireTerritoryRadesZone(body.radesZone);
  }
  if (body.coordinates !== undefined) {
    const c = pickCoordinates({ coordinates: body.coordinates });
    if (c) {
      await assertCoordinatesAllowed(req, c, body.outsideTerritory ?? family.outsideTerritory, body.territoryNote);
      family.coordinates = c;
    }
  }
  if (body.outsideTerritory != null) family.outsideTerritory = !!body.outsideTerritory;
  if (body.territoryNote != null) family.territoryNote = String(body.territoryNote).trim();

  if (body.membersCount != null) family.membersCount = Number(body.membersCount) || 0;
  if (body.childrenCount !== undefined) family.childrenCount = body.childrenCount == null ? null : Number(body.childrenCount);
  if (body.elderlyCount !== undefined) family.elderlyCount = body.elderlyCount == null ? null : Number(body.elderlyCount);
  if (body.disabledCount !== undefined) family.disabledCount = body.disabledCount == null ? null : Number(body.disabledCount);

  if (body.incomeSource != null && ['none', 'daily', 'fixed', 'aid', ''].includes(body.incomeSource)) {
    family.incomeSource = body.incomeSource || 'none';
  }
  if (body.monthlyIncome !== undefined) {
    family.monthlyIncome = body.monthlyIncome == null || body.monthlyIncome === '' ? null : Number(body.monthlyIncome);
  }
  if (body.employmentStatus != null) family.employmentStatus = String(body.employmentStatus).trim();
  if (body.housingStatus != null) family.housingStatus = String(body.housingStatus).trim();
  if (body.waterAccess != null) family.waterAccess = !!body.waterAccess;
  if (body.electricityAccess != null) family.electricityAccess = !!body.electricityAccess;
  if (body.sanitationAccess != null) family.sanitationAccess = !!body.sanitationAccess;
  if (body.housingCondition != null && ['good', 'average', 'critical', ''].includes(body.housingCondition)) {
    family.housingCondition = body.housingCondition || 'average';
  }
  if (body.needs != null) {
    family.needs = Array.isArray(body.needs) ? body.needs.map(String) : [];
    if (!family.needs.includes('other')) family.needsOtherDetail = '';
  }
  if (body.needsOtherDetail !== undefined) {
    family.needsOtherDetail = family.needs.includes('other')
      ? String(body.needsOtherDetail ?? '').trim()
      : '';
  }
  if (body.priority != null && ['low', 'medium', 'high', 'urgent'].includes(body.priority)) {
    family.priority = body.priority;
  }
  if (body.lastVisit != null) family.lastVisit = String(body.lastVisit);
  if (body.lastHelpReceived != null) family.lastHelpReceived = String(body.lastHelpReceived);
  if (body.lastContact != null) family.lastContact = String(body.lastContact);
  if (body.notes != null) family.notes = String(body.notes);
  if (body.members != null) {
    if (!Array.isArray(body.members)) throw new HttpError(400, 'members doit être un tableau.');
    family.members = body.members;
    if (body.membersCount == null) {
      family.membersCount = body.members.length;
    }
  }
  if (body.householdHistory != null) {
    family.householdHistory = Array.isArray(body.householdHistory) ? body.householdHistory : [];
  }

  family.governorate = CRT_FAMILY_DIRECTORY_GOVERNORATE;
  family.delegation = CRT_FAMILY_DIRECTORY_DELEGATION;
  family.timeline = [...(family.timeline ?? []), 'Fiche mise à jour'];
  await family.save();
  await appendAudit(req.user, {
    action: 'family.updated',
    entityType: 'family',
    entityId: id,
    summary: `Mise à jour fiche ${family.familyIdentifier ?? family.name}`,
  });
  res.json(family.toJSON());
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
  family.governorate = CRT_FAMILY_DIRECTORY_GOVERNORATE;
  family.delegation = CRT_FAMILY_DIRECTORY_DELEGATION;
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

module.exports = { list, create, update, updateStatus };
