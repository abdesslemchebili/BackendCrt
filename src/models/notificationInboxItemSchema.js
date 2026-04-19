const mongoose = require('mongoose');

/** Entrées d’historique des notifications push (sous-documents User). */
const notificationInboxItemSchema = new mongoose.Schema(
  {
    title: { type: String, default: '' },
    body: { type: String, default: '' },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

module.exports = { notificationInboxItemSchema };
