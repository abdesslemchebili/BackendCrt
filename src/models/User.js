const mongoose = require('mongoose');
const { idGetter } = require('./plugins');
const { ROLES } = require('../constants/roles');
const { notificationInboxItemSchema } = require('./notificationInboxItemSchema');
const {
  volunteerConfirmedForUser,
  secouristeForUser,
  secouriste2emeNiveauForUser,
} = require('../utils/volunteerConfirmation');

const formationSchema = new mongoose.Schema(
  {
    id: String,
    title: String,
    date: String,
    organisme: String,
    /** Date d’expiration ISO (alertes formations PSC1, etc.) */
    expiryDate: { type: String, default: '' },
    certificationType: { type: String, default: '' },
    /** Présence à la séance (ex. formation de diffusion). */
    attended: { type: Boolean, default: false },
    /** Validation / réussite de la formation. */
    passed: { type: Boolean, default: false },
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
    /** Signature du règlement interne (obligatoire pour statut « bénévole confirmé »). */
    internalRegulationSignedAt: { type: Date, default: null },
    mustChangePassword: { type: Boolean, default: false },
    /** Réinitialisation mot de passe (oubli) — jeton à usage unique, court délai. */
    passwordResetToken: { type: String, select: false, default: null },
    passwordResetExpires: { type: Date, default: null },
    archived: { type: Boolean, default: false },
    isAdmin: { type: Boolean, default: false },
    /** Délégation temporaire : accès annuaire familles (attribuée par la responsable sociale). */
    familyDirectoryAccessExpiresAt: { type: Date, default: null },
    familyDirectoryGrantedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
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
    /** Historique in-app (aligné sur les envois push côté serveur). Jamais exposé par défaut (select: false). */
    notificationInbox: {
      type: [notificationInboxItemSchema],
      default: [],
      select: false,
    },
    /** Mis à jour lors des périodes d’absence (volontaire inactif le temps d’une absence). */
    volunteerOperationalStatus: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    gamification: {
      points: { type: Number, default: 0 },
      badges: {
        type: [
          {
            key: { type: String, required: true },
            label: { type: String, default: '' },
            earnedAt: { type: Date, default: Date.now },
          },
        ],
        default: [],
      },
      /** Crédits formation app (idempotence — une entrée par module / scénario). */
      formationCredits: {
        quizCategories: { type: [String], default: [] },
        scenarioIds: { type: [String], default: [] },
      },
    },
    reminderPreferences: {
      tasks: { type: Boolean, default: true },
      appointments: { type: Boolean, default: true },
      familyVisits: { type: Boolean, default: true },
    },
    /** Parrainage : lien après acceptation d’une invitation (civil → volontaire). */
    referredByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    /** Compte partenaire : personne physique ou structure (uniquement si `role === sponsor`). */
    sponsorAccountKind: {
      type: String,
      enum: ['', 'individual', 'organization'],
      default: '',
    },
    /** Raison sociale / nom de l’association (si `sponsorAccountKind === 'organization'`). */
    organizationName: { type: String, default: '', trim: true },
  },
  { timestamps: true },
);

idGetter(userSchema);

userSchema.virtual('avatarUrl').get(function getAvatarUrl() {
  if (!this.avatarStoredName) return null;
  return `/users/${this._id.toString()}/avatar`;
});

/** Bénévole confirmé = formation de diffusion (présence + réussite) + règlement interne signé. */
userSchema.virtual('volunteerConfirmed').get(function getVolunteerConfirmed() {
  return volunteerConfirmedForUser(this);
});

/** Secouriste = formation FPS avec présence et réussite. */
userSchema.virtual('volunteerSecouriste').get(function getVolunteerSecouriste() {
  return secouristeForUser(this);
});

/** Secouriste 2ᵉ niveau = CPSE réussi et FPS valide (secouriste obligatoire). */
userSchema.virtual('volunteerSecouriste2emeNiveau').get(function getVolunteerSecouriste2emeNiveau() {
  return secouriste2emeNiveauForUser(this);
});

module.exports = mongoose.model('User', userSchema);
