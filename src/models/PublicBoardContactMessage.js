const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const publicBoardContactMessageSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, default: '', trim: true },
    subject: { type: String, default: '', trim: true },
    message: { type: String, required: true, trim: true },
    status: { type: String, enum: ['new', 'reviewed', 'archived'], default: 'new' },
  },
  { timestamps: true },
);

idGetter(publicBoardContactMessageSchema);

module.exports = mongoose.model('PublicBoardContactMessage', publicBoardContactMessageSchema);
