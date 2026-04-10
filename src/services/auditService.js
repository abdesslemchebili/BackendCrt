const AuditLog = require('../models/AuditLog');

/**
 * @param {import('mongoose').Document} actor - User doc with fullName, email
 * @param {object} opts
 */
async function appendAudit(actor, { action, entityType, entityId = '', summary = '', meta = {} }) {
  await AuditLog.create({
    actorUserId: actor._id.toString(),
    actorName: actor.fullName ?? '',
    actorEmail: actor.email ?? '',
    action,
    entityType,
    entityId: String(entityId),
    summary,
    meta,
  });
}

module.exports = { appendAudit };
