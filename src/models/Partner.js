const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const partnerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['sponsor', 'logistique'], required: true, index: true },
    email: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    /** Repère GPS choisi sur la carte (siège, point de retrait…). */
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    /** Complément libre (étage, indicatif, précision…) */
    location: { type: String, default: '', trim: true },
    notes: { type: String, default: '' },
    campaignIds: { type: [String], default: [] },
    contributions: {
      type: [
        {
          at: { type: Date, default: Date.now },
          amount: { type: Number, default: 0 },
          description: { type: String, default: '' },
        },
      ],
      default: [],
    },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);

idGetter(partnerSchema);

module.exports = mongoose.model('Partner', partnerSchema);
