const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const actionDemandSchema = new mongoose.Schema(
  {
    actionId: { type: String, default: null },
    proposalMode: { type: String, default: 'existing_action' },
    proposedActionDraft: { type: mongoose.Schema.Types.Mixed, default: null },
    fiche: { type: mongoose.Schema.Types.Mixed, default: {} },
    applicantUserId: { type: String, required: true },
    applicantRole: { type: String, default: '' },
    motivation: { type: String, default: '' },
    requestedResponsibility: { type: String, default: '' },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'needs_revision'],
      default: 'pending',
    },
    reviewNote: { type: String, default: '' },
    timeline: { type: [String], default: [] },
  },
  { timestamps: true },
);

idGetter(actionDemandSchema);

module.exports = mongoose.model('ActionDemand', actionDemandSchema);
