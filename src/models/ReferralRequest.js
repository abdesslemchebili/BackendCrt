const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const referralRequestSchema = new mongoose.Schema(
  {
    sponsorUserId: { type: String, required: true, index: true },
    inviteeName: { type: String, required: true, trim: true },
    inviteeEmail: { type: String, required: true, trim: true, lowercase: true },
    inviteePhone: { type: String, default: '' },
    message: { type: String, default: '' },
    status: {
      type: String,
      enum: ['en_attente', 'accepte', 'refuse'],
      default: 'en_attente',
      index: true,
    },
    decidedAt: { type: Date, default: null },
    decidedByUserId: { type: String, default: null },
    linkedVolunteerUserId: { type: String, default: null },
  },
  { timestamps: true },
);

idGetter(referralRequestSchema);

module.exports = mongoose.model('ReferralRequest', referralRequestSchema);
