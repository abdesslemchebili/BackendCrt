const AuditLog = require('../models/AuditLog');
const { getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');

function assertAuditAccess(user) {
  if (user.isAdmin || getRolePermissions(user.role).canViewFullActivityTrace) return;
  throw new HttpError(403, 'Accès refusé au journal d’audit.');
}

function buildFilter(req) {
  const q = {};
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to)) : null;
  if (from && !Number.isNaN(from.getTime())) {
    q.createdAt = { ...(q.createdAt || {}), $gte: from };
  }
  if (to && !Number.isNaN(to.getTime())) {
    q.createdAt = { ...(q.createdAt || {}), $lte: to };
  }
  if (req.query.actorUserId) {
    q.actorUserId = String(req.query.actorUserId);
  }
  if (req.query.entityType) {
    q.entityType = String(req.query.entityType);
  }
  if (req.query.action) {
    q.action = new RegExp(String(req.query.action).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  return q;
}

function csvEscape(cell) {
  const s = cell == null ? '' : String(cell);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const list = asyncHandler(async (req, res) => {
  assertAuditAccess(req.user);
  const limit = Math.min(Number(req.query.limit) || 80, 500);
  const filter = buildFilter(req);
  const docs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  res.json(
    docs.map((d) => ({
      ...d,
      id: d._id.toString(),
      _id: undefined,
    })),
  );
});

const exportCsv = asyncHandler(async (req, res) => {
  assertAuditAccess(req.user);
  const limit = Math.min(Number(req.query.limit) || 5000, 20000);
  const filter = buildFilter(req);
  const docs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();

  const header = ['createdAt', 'actorUserId', 'actorName', 'actorEmail', 'action', 'entityType', 'entityId', 'summary'];
  const lines = [header.join(',')];
  for (const d of docs) {
    const row = [
      d.createdAt?.toISOString?.() ?? '',
      d.actorUserId,
      d.actorName,
      d.actorEmail,
      d.action,
      d.entityType,
      d.entityId,
      d.summary,
    ].map(csvEscape);
    lines.push(row.join(','));
  }
  const fname = `audit-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.send('\uFEFF' + lines.join('\n'));
});

module.exports = { list, exportCsv };
