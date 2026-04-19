const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const volunteerCertificateRequestSchema = new mongoose.Schema(
  {
    volunteerUserId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['en_validation', 'valide', 'refuse'],
      default: 'en_validation',
      index: true,
    },
    /** Signatures bureau (3 requis pour émission). */
    validations: {
      type: [
        {
          userId: { type: String, required: true },
          signedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    pdfAttachmentId: { type: String, default: null },
    refusalReason: { type: String, default: '' },
  },
  { timestamps: true },
);

idGetter(volunteerCertificateRequestSchema);

module.exports = mongoose.model('VolunteerCertificateRequest', volunteerCertificateRequestSchema);
