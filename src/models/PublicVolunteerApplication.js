const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const publicVolunteerApplicationSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    cvStoredName: { type: String, default: null },
    cvOriginalName: { type: String, default: '' },
    cvMimeType: { type: String, default: '' },
    cvSize: { type: Number, default: 0 },
    status: { type: String, enum: ['new', 'reviewed', 'archived'], default: 'new' },
  },
  { timestamps: true },
);

idGetter(publicVolunteerApplicationSchema);

module.exports = mongoose.model('PublicVolunteerApplication', publicVolunteerApplicationSchema);
