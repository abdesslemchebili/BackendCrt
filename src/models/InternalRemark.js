const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const internalRemarkSchema = new mongoose.Schema(
  {
    authorUserId: { type: String, required: true },
    body: { type: String, required: true, trim: true },
    comments: {
      type: [
        {
          userId: { type: String, required: true },
          body: { type: String, required: true },
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    treated: { type: Boolean, default: false },
    treatedAt: { type: Date, default: null },
    treatedByUserId: { type: String, default: null },
    /** Optimistic locking (multi-utilisateurs). */
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);

idGetter(internalRemarkSchema);

module.exports = mongoose.model('InternalRemark', internalRemarkSchema);
