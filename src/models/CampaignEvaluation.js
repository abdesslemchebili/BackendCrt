const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const campaignEvaluationSchema = new mongoose.Schema(
  {
    actionId: { type: String, required: true, index: true },
    authorUserId: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    feedback: { type: String, default: '' },
  },
  { timestamps: true },
);

idGetter(campaignEvaluationSchema);

campaignEvaluationSchema.index({ actionId: 1, authorUserId: 1 }, { unique: true });

module.exports = mongoose.model('CampaignEvaluation', campaignEvaluationSchema);
