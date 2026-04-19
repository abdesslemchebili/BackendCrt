const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const signalReportSchema = new mongoose.Schema(
  {
    reporterUserId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ['logistique', 'securite', 'social', 'autre'],
      required: true,
    },
    description: { type: String, required: true, trim: true },
    attachmentId: { type: String, default: null },
    status: {
      type: String,
      enum: ['en_attente', 'en_cours', 'resolu'],
      default: 'en_attente',
      index: true,
    },
  },
  { timestamps: true },
);

idGetter(signalReportSchema);

module.exports = mongoose.model('SignalReport', signalReportSchema);
