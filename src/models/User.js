const mongoose = require('mongoose');
const { idGetter } = require('./plugins');
const { ROLES } = require('../constants/roles');

const formationSchema = new mongoose.Schema(
  {
    id: String,
    title: String,
    date: String,
    organisme: String,
    /** Date d’expiration ISO (alertes formations PSC1, etc.) */
    expiryDate: { type: String, default: '' },
    certificationType: { type: String, default: '' },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, default: ROLES.VOLONTAIRE_ACTIF },
    phone: { type: String, default: '' },
    /** Nom de fichier sous uploads/ (UUID + extension), géré par POST /users/:id/avatar */
    avatarStoredName: { type: String, default: null },
    formations: { type: [formationSchema], default: [] },
    mustChangePassword: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    isAdmin: { type: Boolean, default: false },
    /** Jetons Expo Push — jamais exposés dans toJSON (select: false). */
    pushExpoTokens: {
      type: [
        {
          token: { type: String, required: true },
          platform: { type: String, default: '' },
          updatedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
      select: false,
    },
  },
  { timestamps: true },
);

idGetter(userSchema);

userSchema.virtual('avatarUrl').get(function getAvatarUrl() {
  if (!this.avatarStoredName) return null;
  return `/users/${this._id.toString()}/avatar`;
});

module.exports = mongoose.model('User', userSchema);
