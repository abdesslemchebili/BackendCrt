const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const Colis = require('../models/Colis');
const CampaignAction = require('../models/CampaignAction');
const Family = require('../models/Family');
const { getRolePermissions, ROLES } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { syncCampaignDeliveredPacksCount } = require('../utils/colisSync');
const { appendAudit } = require('../services/auditService');

function assertCampaignAccess(user, action) {
  if (!action) throw new HttpError(404, 'Campagne introuvable.');
  const seeAll = user.isAdmin || getRolePermissions(user.role).canViewFullActivityTrace;
  const allowed =
    seeAll ||
    action.owner?.responsibleUserId === user.id ||
    (action.participantVolunteerIds ?? []).includes(user.id);
  if (!allowed) {
    throw new HttpError(403, 'Accès refusé à cette campagne.');
  }
}

function assertCanManageColis(user, action) {
  assertCampaignAccess(user, action);
  const p = getRolePermissions(user.role);
  if (p.canModerateAction || user.isAdmin) return;
  if (action.owner?.responsibleUserId === user.id) return;
  throw new HttpError(403, 'Seuls le pilotage ou le responsable peuvent gérer les colis.');
}

/** Modifications colis appliquées tout de suite : responsable section social, chef d’action, ou admin. */
function isColisDirectApprover(user, campaign) {
  if (!user || !campaign) return false;
  if (user.isAdmin) return true;
  if (user.role === ROLES.RESPONSABLE_SOCIALE) return true;
  if (campaign.owner?.responsibleUserId === user.id) return true;
  return false;
}

function assertColisNotDistributed(colis) {
  if (colis.status === 'distributed') {
    throw new HttpError(400, 'Colis déjà distribué : modification impossible.');
  }
}

function extractProposedFromPatchBody(body) {
  const proposed = {};
  if (body.label !== undefined) proposed.label = String(body.label).trim();
  if (body.section !== undefined) proposed.section = body.section;
  if (Array.isArray(body.lines)) proposed.lines = body.lines;
  if (body.status !== undefined) proposed.status = body.status;
  if (body.beneficiaryFamilyId !== undefined) proposed.beneficiaryFamilyId = body.beneficiaryFamilyId || null;
  if (body.distributionNotes !== undefined) proposed.distributionNotes = String(body.distributionNotes ?? '');
  return proposed;
}

function validateProposedStatus(status) {
  if (status == null) return;
  if (status === 'distributed') {
    throw new HttpError(400, 'La livraison s’enregistre via l’endpoint dédié (deliver).');
  }
  if (!['draft', 'prepared', 'cancelled'].includes(status)) {
    throw new HttpError(400, 'Statut colis invalide dans la proposition.');
  }
}

/** Applique un objet `proposed` (patch ou pending validé) sur le document colis. */
function mergeProposedIntoColis(colis, proposed) {
  if (proposed.label != null) colis.label = proposed.label;
  if (proposed.section != null) colis.section = proposed.section;
  if (proposed.lines != null) colis.lines = proposed.lines;
  if (proposed.status != null) {
    validateProposedStatus(proposed.status);
    colis.status = proposed.status;
  }
  if (proposed.beneficiaryFamilyId !== undefined) {
    colis.beneficiaryFamilyId = proposed.beneficiaryFamilyId || null;
    colis.distribution = colis.distribution || {};
    if (colis.beneficiaryFamilyId) {
      colis.distribution.status = 'planned';
      colis.distribution.plannedAt = new Date();
    } else {
      colis.distribution.status = 'none';
    }
  }
  if (proposed.distributionNotes !== undefined) {
    colis.distribution = colis.distribution || {};
    colis.distribution.notes = proposed.distributionNotes;
  }
  if (colis.beneficiaryFamilyId && colis.status === 'draft') {
    colis.status = 'prepared';
  }
}

/** Applique le corps PATCH (même règles que merge) pour un approbateur. */
function applyPatchBodyToColis(colis, body) {
  const proposed = extractProposedFromPatchBody(body);
  if (proposed.status != null) validateProposedStatus(proposed.status);
  mergeProposedIntoColis(colis, proposed);
}

function qrPayloadForColis(colis) {
  const scheme = process.env.COLIS_QR_SCHEME || 'crt';
  return `${scheme}://colis/${colis.publicToken}`;
}

/** Public URL shown on PDF for tests (opens JSON in browser if scanned with a generic scanner). */
function publicApiUrl(req, token) {
  const base =
    process.env.PUBLIC_API_BASE_URL?.replace(/\/$/, '') ||
    `${req.protocol}://${req.get('host')}`;
  return `${base}/api/v1/public/colis/${token}`;
}

function serializeColisPublic(colis, campaign, family) {
  const familyPublic =
    family?.familyIdentifier ||
    (family?.name ? 'Famille (identité réservée aux membres connectés)' : null);
  return {
    scope: 'public',
    campaignActionId: campaign?._id?.toString?.() ?? null,
    campaignTitle: campaign?.title ?? '',
    label: colis.label,
    section: colis.section,
    lines: colis.lines ?? [],
    status: colis.status,
    createdAt: colis.createdAt,
    distribution: {
      status: colis.distribution?.status ?? 'none',
      deliveredAt: colis.distribution?.deliveredAt ?? null,
    },
    beneficiaryHint: familyPublic,
  };
}

function serializeColisFull(colis, campaign, family, user) {
  const hasPending = colis.pendingEdit && colis.pendingEdit.proposed != null;
  return {
    scope: 'full',
    id: colis.id,
    campaignActionId: colis.campaignActionId?.toString?.() ?? String(colis.campaignActionId),
    campaignTitle: campaign?.title ?? '',
    label: colis.label,
    section: colis.section,
    lines: colis.lines ?? [],
    status: colis.status,
    createdAt: colis.createdAt,
    updatedAt: colis.updatedAt,
    publicToken: colis.publicToken,
    beneficiaryFamilyId: colis.beneficiaryFamilyId,
    family: family
      ? {
          id: family.id,
          familyIdentifier: family.familyIdentifier,
          name: family.name,
          location: family.location,
        }
      : null,
    distribution: colis.distribution ?? {},
    createdBy: colis.createdBy,
    pendingEdit: hasPending ? colis.pendingEdit : null,
    canApprovePending: Boolean(user && isColisDirectApprover(user, campaign)),
  };
}

const list = asyncHandler(async (req, res) => {
  const { actionId } = req.params;
  const campaign = await CampaignAction.findById(actionId).lean();
  assertCampaignAccess(req.user, campaign);
  const rows = await Colis.find({ campaignActionId: actionId }).sort({ createdAt: 1 }).lean();
  res.json(
    rows.map((c) => {
      const { _id, __v, ...rest } = c;
      return {
        ...rest,
        id: _id.toString(),
        campaignActionId: c.campaignActionId.toString(),
      };
    }),
  );
});

const create = asyncHandler(async (req, res) => {
  const { actionId } = req.params;
  const campaign = await CampaignAction.findById(actionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  assertCanManageColis(req.user, campaign);
  const body = req.body ?? {};
  const lines = Array.isArray(body.lines) ? body.lines : [];
  const token = Colis.generateToken();
  const doc = await Colis.create({
    campaignActionId: actionId,
    section: body.section ?? 'social',
    label: String(body.label ?? '').trim() || `COLIS-${Date.now().toString().slice(-6)}`,
    lines,
    status: ['draft', 'prepared', 'distributed', 'cancelled'].includes(body.status) ? body.status : 'draft',
    publicToken: token,
    beneficiaryFamilyId: body.beneficiaryFamilyId ?? null,
    distribution: {
      status: body.beneficiaryFamilyId ? 'planned' : 'none',
      plannedAt: body.beneficiaryFamilyId ? new Date() : null,
    },
    createdBy: req.userId,
  });
  await syncCampaignDeliveredPacksCount(actionId);
  await appendAudit(req.user, {
    action: 'colis.created',
    entityType: 'colis',
    entityId: doc._id.toString(),
    summary: `Colis ${doc.label} — campagne ${campaign.title}`,
    meta: { campaignActionId: actionId },
  });
  res.status(201).json(doc.toJSON());
});

const getById = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId).lean();
  assertCampaignAccess(req.user, campaign);
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId }).lean();
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  let family = null;
  if (colis.beneficiaryFamilyId) {
    family = await Family.findById(colis.beneficiaryFamilyId).lean();
    if (family) family = { ...family, id: family._id.toString(), _id: undefined };
  }
  res.json(
    serializeColisFull({ ...colis, id: colis._id.toString() }, campaign, family, req.user),
  );
});

const patch = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(req.user, campaign);
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  assertColisNotDistributed(colis);
  const body = req.body ?? {};
  const proposed = extractProposedFromPatchBody(body);
  if (Object.keys(proposed).length === 0) {
    throw new HttpError(400, 'Aucun champ modifiable fourni.');
  }
  if (proposed.status != null) validateProposedStatus(proposed.status);

  if (isColisDirectApprover(req.user, campaign)) {
    applyPatchBodyToColis(colis, body);
    colis.set('pendingEdit', undefined);
    await colis.save();
    await syncCampaignDeliveredPacksCount(actionId);
    await appendAudit(req.user, {
      action: 'colis.updated',
      entityType: 'colis',
      entityId: colis._id.toString(),
      summary: `Colis ${colis.label} modifié (validation directe)`,
      meta: { campaignActionId: actionId },
    });
    return res.json(colis.toJSON());
  }

  colis.pendingEdit = {
    requestedByUserId: req.userId,
    requestedAt: new Date(),
    proposed,
  };
  await colis.save();
  await appendAudit(req.user, {
    action: 'colis.pending_edit',
    entityType: 'colis',
    entityId: colis._id.toString(),
    summary: `Colis ${colis.label} — modification en attente`,
    meta: { campaignActionId: actionId },
  });
  const json = colis.toJSON();
  json.awaitingApproval = true;
  return res.json(json);
});

const approvePending = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  if (!isColisDirectApprover(req.user, campaign)) {
    throw new HttpError(403, 'Seule la responsable social ou le chef d’action peut valider cette modification.');
  }
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  const pending = colis.pendingEdit?.proposed;
  if (pending == null) {
    throw new HttpError(400, 'Aucune modification en attente.');
  }
  const requestedBy = colis.pendingEdit?.requestedByUserId;
  validateProposedStatus(pending.status);
  mergeProposedIntoColis(colis, pending);
  if (colis.beneficiaryFamilyId && colis.status === 'draft') colis.status = 'prepared';
  colis.set('pendingEdit', undefined);
  await colis.save();
  await syncCampaignDeliveredPacksCount(actionId);
  await appendAudit(req.user, {
    action: 'colis.pending_approved',
    entityType: 'colis',
    entityId: colis._id.toString(),
    summary: `Colis ${colis.label} — proposition approuvée`,
    meta: { campaignActionId: actionId, originallyRequestedBy: requestedBy },
  });
  res.json(colis.toJSON());
});

const rejectPending = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  if (!isColisDirectApprover(req.user, campaign)) {
    throw new HttpError(403, 'Seule la responsable social ou le chef d’action peut rejeter cette proposition.');
  }
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  if (colis.pendingEdit?.proposed == null) {
    throw new HttpError(400, 'Aucune modification en attente.');
  }
  colis.set('pendingEdit', undefined);
  await colis.save();
  await appendAudit(req.user, {
    action: 'colis.pending_rejected',
    entityType: 'colis',
    entityId: colis._id.toString(),
    summary: `Colis ${colis.label} — proposition rejetée`,
    meta: { campaignActionId: actionId },
  });
  res.json(colis.toJSON());
});

const assignFamily = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(req.user, campaign);
  const { beneficiaryFamilyId, notes } = req.body ?? {};
  if (!beneficiaryFamilyId) throw new HttpError(400, 'beneficiaryFamilyId requis.');
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  assertColisNotDistributed(colis);
  const fam = await Family.findById(beneficiaryFamilyId);
  if (!fam) throw new HttpError(404, 'Famille introuvable.');

  const proposed = {
    beneficiaryFamilyId,
    distributionNotes: notes != null ? String(notes) : undefined,
  };

  if (isColisDirectApprover(req.user, campaign)) {
    mergeProposedIntoColis(colis, proposed);
    if (colis.beneficiaryFamilyId && colis.status === 'draft') colis.status = 'prepared';
    colis.set('pendingEdit', undefined);
    await colis.save();
    await appendAudit(req.user, {
      action: 'colis.assigned',
      entityType: 'colis',
      entityId: colis._id.toString(),
      summary: `Colis ${colis.label} → famille ${fam.familyIdentifier ?? fam.name}`,
      meta: { beneficiaryFamilyId },
    });
    return res.json(colis.toJSON());
  }

  colis.pendingEdit = {
    requestedByUserId: req.userId,
    requestedAt: new Date(),
    proposed,
  };
  await colis.save();
  await appendAudit(req.user, {
    action: 'colis.pending_assign',
    entityType: 'colis',
    entityId: colis._id.toString(),
    summary: `Colis ${colis.label} — affectation famille en attente`,
    meta: { beneficiaryFamilyId },
  });
  const json = colis.toJSON();
  json.awaitingApproval = true;
  return res.json(json);
});

async function performDeliver(req, colis, campaign) {
  if (colis.pendingEdit?.proposed != null) {
    throw new HttpError(
      400,
      'Une modification est en attente de validation. Approuvez-la ou rejetez-la avant la livraison.',
    );
  }
  const actionId = campaign._id.toString();
  const { notes, beneficiaryFamilyId } = req.body ?? {};
  if (beneficiaryFamilyId) {
    colis.beneficiaryFamilyId = beneficiaryFamilyId;
  }
  colis.status = 'distributed';
  colis.distribution = colis.distribution || {};
  colis.distribution.status = 'delivered';
  colis.distribution.deliveredAt = new Date();
  colis.distribution.deliveredByUserId = req.userId;
  if (notes != null) colis.distribution.notes = String(notes);
  await colis.save();
  await syncCampaignDeliveredPacksCount(actionId);
  await appendAudit(req.user, {
    action: 'colis.delivered',
    entityType: 'colis',
    entityId: colis._id.toString(),
    summary: `Livraison colis ${colis.label}`,
    meta: { campaignActionId: actionId },
  });
  const updated = await CampaignAction.findById(actionId);
  return { colis, campaignJson: updated ? updated.toJSON() : null };
}

const deliver = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(req.user, campaign);
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  const { colis: c, campaignJson } = await performDeliver(req, colis, campaign);
  res.json({ colis: c.toJSON(), campaign: campaignJson });
});

/** Same as deliver but addressed by opaque QR token (no Mongo id required in the app). */
const deliverByToken = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const colis = await Colis.findOne({ publicToken: token });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  const campaign = await CampaignAction.findById(colis.campaignActionId);
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(req.user, campaign);
  const { colis: c, campaignJson } = await performDeliver(req, colis, campaign);
  res.json({ colis: c.toJSON(), campaign: campaignJson });
});

const exportTagsPdf = asyncHandler(async (req, res) => {
  const { actionId } = req.params;
  const campaign = await CampaignAction.findById(actionId).lean();
  assertCanManageColis(req.user, campaign);
  const items = await Colis.find({ campaignActionId: actionId, status: { $ne: 'cancelled' } }).sort({
    createdAt: 1,
  });
  if (items.length === 0) {
    throw new HttpError(400, 'Aucun colis à imprimer pour cette campagne.');
  }
  const familyIds = [...new Set(items.map((c) => c.beneficiaryFamilyId).filter(Boolean))];
  const families = await Family.find({ _id: { $in: familyIds } }).lean();
  const famById = Object.fromEntries(families.map((f) => [f._id.toString(), f]));

  const doc = new PDFDocument({ size: 'A6', margin: 32 });
  const filename = `colis-tags-${actionId}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);

  for (let i = 0; i < items.length; i += 1) {
    const colis = items[i];
    if (i > 0) doc.addPage();
    const fam = colis.beneficiaryFamilyId ? famById[colis.beneficiaryFamilyId] : null;
    const qrData = qrPayloadForColis(colis);
    const qrPng = await QRCode.toBuffer(qrData, { type: 'png', width: 220, margin: 1 });

    doc.fontSize(11).fillColor('#333').text('CRT — Colis', { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(10).text(campaign.title ?? '', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(12).font('Helvetica-Bold').text(colis.label || 'Colis', { align: 'center' });
    doc.font('Helvetica');
    doc.fontSize(9).text(`Section : ${colis.section}`, { align: 'center' });
    if (fam) {
      doc.moveDown(0.3);
      doc.fontSize(9).text(`Bénéficiaire : ${fam.name}`, { align: 'center' });
      doc.fontSize(8).fillColor('#666').text(fam.familyIdentifier ?? '', { align: 'center' });
      doc.fillColor('#333');
    }
    const qrSize = 130;
    doc.image(qrPng, doc.page.width / 2 - qrSize / 2, doc.y + 8, { width: qrSize, height: qrSize });
    doc.moveDown(11);
    doc.fontSize(7).fillColor('#888').text(qrData, { align: 'center', width: doc.page.width - 64 });
    doc.moveDown(0.3);
    doc.fontSize(6).text(`Scan app CRT : ${qrData}`, { align: 'center', width: doc.page.width - 64 });
    doc.fontSize(6).text(`API test : ${publicApiUrl(req, colis.publicToken)}`, {
      align: 'center',
      width: doc.page.width - 64,
    });
  }

  doc.end();
  await appendAudit(req.user, {
    action: 'colis.tags_pdf',
    entityType: 'campaign',
    entityId: actionId,
    summary: `Export PDF étiquettes colis (${items.length})`,
    meta: {},
  });
});

/** Image PNG du seul QR (même charge utile que les étiquettes PDF) — tout participant autorisé sur la campagne. */
const exportQrPng = asyncHandler(async (req, res) => {
  const { actionId, colisId } = req.params;
  const campaign = await CampaignAction.findById(actionId).lean();
  if (!campaign) throw new HttpError(404, 'Campagne introuvable.');
  assertCampaignAccess(req.user, campaign);
  const colis = await Colis.findOne({ _id: colisId, campaignActionId: actionId });
  if (!colis) throw new HttpError(404, 'Colis introuvable.');
  const qrData = qrPayloadForColis(colis);
  const pngBuffer = await QRCode.toBuffer(qrData, {
    type: 'png',
    width: 640,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  const safe = String(colis.label || colisId)
    .replace(/[^\w.\-]+/g, '_')
    .slice(0, 60);
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="crt-colis-${safe}-qr.png"`);
  res.send(Buffer.from(pngBuffer));
});

const publicGetByToken = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const colis = await Colis.findOne({ publicToken: token }).lean();
  if (!colis) {
    throw new HttpError(404, 'Colis introuvable ou lien expiré.');
  }
  const campaign = await CampaignAction.findById(colis.campaignActionId).lean();
  let family = null;
  if (colis.beneficiaryFamilyId) {
    family = await Family.findById(colis.beneficiaryFamilyId).lean();
    if (family) family = { ...family, id: family._id.toString(), _id: undefined };
  }

  const user = req.user;
  if (user) {
    try {
      assertCampaignAccess(user, campaign);
      return res.json(
        serializeColisFull({ ...colis, id: colis._id.toString() }, campaign, family, user),
      );
    } catch {
      // fall through to public
    }
  }
  res.json(serializeColisPublic({ ...colis, id: colis._id.toString() }, campaign, family));
});

module.exports = {
  list,
  create,
  getById,
  patch,
  approvePending,
  rejectPending,
  assignFamily,
  deliver,
  deliverByToken,
  exportTagsPdf,
  exportQrPng,
  publicGetByToken,
};
