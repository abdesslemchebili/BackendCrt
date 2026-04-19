const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const newsPostSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    /** Texte libre (optionnel si `sourceUrl` pointe vers une publication Facebook). */
    body: { type: String, default: '', trim: true },
    /** Permalien d’une publication Facebook à afficher dans l’app (embed). */
    sourceUrl: { type: String, default: '', trim: true },
    authorUserId: { type: String, required: true },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true },
);

idGetter(newsPostSchema);

module.exports = mongoose.model('NewsPost', newsPostSchema);
