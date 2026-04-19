const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const attachmentSchema = new mongoose.Schema(
  {
    /** family | campaign | signal_report | internal_resource | volunteer_certificate */
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true, index: true },
    storedName: { type: String, required: true },
    originalName: { type: String, default: '' },
    mimeType: { type: String, default: 'application/octet-stream' },
    size: { type: Number, default: 0 },
    uploadedByUserId: { type: String, required: true },
  },
  { timestamps: true },
);

idGetter(attachmentSchema);

module.exports = mongoose.model('Attachment', attachmentSchema);
