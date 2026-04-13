const mongoose = require('mongoose');
const crypto = require('crypto');
const { idGetter } = require('./plugins');

const lineSchema = new mongoose.Schema(
  {
    product: { type: String, required: true, trim: true },
    quantity: { type: Number, default: 1 },
    unit: { type: String, default: '', trim: true },
    unitCost: { type: Number, default: undefined },
  },
  { _id: false },
);

/** One physical colis for a campaign; QR resolves via `publicToken` (never expose Mongo _id in QR). */
const colisSchema = new mongoose.Schema(
  {
    campaignActionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CampaignAction',
      required: true,
      index: true,
    },
    section: {
      type: String,
      enum: ['social', 'jeunesse', 'diffusion', 'secourisme', 'secours_catastrophe', 'sante', 'autre'],
      default: 'social',
    },
    /** Short printable code, e.g. RAM-2026-001 (not secret). */
    label: { type: String, default: '', trim: true },
    lines: { type: [lineSchema], default: [] },
    status: {
      type: String,
      enum: ['draft', 'prepared', 'distributed', 'cancelled'],
      default: 'draft',
    },
    /** Opaque token embedded in QR / URLs (high entropy). */
    publicToken: { type: String, required: true, unique: true, index: true },
    beneficiaryFamilyId: { type: String, default: null },
    distribution: {
      status: {
        type: String,
        enum: ['none', 'planned', 'delivered', 'cancelled'],
        default: 'none',
      },
      plannedAt: { type: Date, default: null },
      deliveredAt: { type: Date, default: null },
      deliveredByUserId: { type: String, default: null },
      notes: { type: String, default: '' },
    },
    createdBy: { type: String, default: null },
    /**
     * Proposition d’un bénévole (non responsable social / non chef d’action) en attente de validation.
     * Les champs validés sont fusionnés dans le document puis ce bloc est effacé.
     */
    pendingEdit: {
      requestedByUserId: { type: String, default: null },
      requestedAt: { type: Date, default: null },
      proposed: { type: mongoose.Schema.Types.Mixed, default: undefined },
    },
  },
  { timestamps: true },
);

idGetter(colisSchema);

colisSchema.statics.generateToken = function generateToken() {
  return crypto.randomBytes(24).toString('hex');
};

module.exports = mongoose.model('Colis', colisSchema);
