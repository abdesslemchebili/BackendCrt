const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const auditLogSchema = new mongoose.Schema(
  {
    actorUserId: { type: String, required: true, index: true },
    actorName: { type: String, default: '' },
    actorEmail: { type: String, default: '' },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, default: '', index: true },
    summary: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

idGetter(auditLogSchema);

module.exports = mongoose.model('AuditLog', auditLogSchema);
