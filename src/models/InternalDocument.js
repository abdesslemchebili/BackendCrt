const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const internalDocumentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    attachmentId: { type: String, required: true },
    createdByUserId: { type: String, required: true },
  },
  { timestamps: true },
);

idGetter(internalDocumentSchema);

module.exports = mongoose.model('InternalDocument', internalDocumentSchema);
