const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const faqEntrySchema = new mongoose.Schema(
  {
    category: { type: String, required: true, trim: true, index: true },
    question: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

idGetter(faqEntrySchema);

module.exports = mongoose.model('FaqEntry', faqEntrySchema);
