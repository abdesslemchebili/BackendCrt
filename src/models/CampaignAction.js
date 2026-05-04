const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const campaignActionSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    status: {
      type: String,
      enum: ['draft', 'active', 'completed', 'cancelled', 'archived'],
      default: 'draft',
    },
    scope: { type: mongoose.Schema.Types.Mixed, default: {} },
    logistics: { type: mongoose.Schema.Types.Mixed, default: {} },
    owner: {
      responsibleUserId: { type: String, default: null },
    },
    beneficiaryFamilyIds: { type: [String], default: [] },
    participantVolunteerIds: { type: [String], default: [] },
    /** RSVP avant la campagne : { [userId]: { status: 'joining'|'declined', updatedAt } } */
    participantRsvp: { type: mongoose.Schema.Types.Mixed, default: {} },
    /** Date d’envoi de l’invitation push RSVP (évite les doublons). */
    rsvpInviteSentAt: { type: Date, default: null },
    metrics: {
      deliveredFamiliesCount: { type: Number, default: 0 },
      deliveredPacksCount: { type: Number, default: 0 },
      volunteerParticipantsCount: { type: Number, default: 0 },
    },
    timeline: { type: [String], default: [] },
    rapportActivite: { type: mongoose.Schema.Types.Mixed, default: undefined },
    /** Rapports morale & financier (section → présidence / trésorerie), par chef de section. */
    rapportsSectionDirection: { type: mongoose.Schema.Types.Mixed, default: undefined },
    createdBy: { type: String, default: null },
    /**
     * Créneaux terrain définis par le chef d’action / bureau : date + plage horaire.
     * Si non vide, chaque présence doit référencer un `slotId` (scan ou manuel).
     */
    attendanceSlots: {
      type: [
        {
          slotId: { type: String, required: true },
          date: { type: String, required: true },
          startTime: { type: String, required: true },
          endTime: { type: String, required: true },
        },
      ],
      default: [],
    },
    attendanceRecords: {
      type: [
        {
          volunteerUserId: { type: String, required: true },
          /** Renseigné quand la campagne utilise `attendanceSlots`. */
          slotId: { type: String, default: null },
          markedAt: { type: Date, default: Date.now },
          markedByUserId: { type: String, required: true },
          manual: { type: Boolean, default: false },
        },
      ],
      default: [],
    },
    /** Zone géographique d’opération (base familles = Radès / Ben Arous). */
    operatingZone: {
      type: String,
      enum: ['radès_ben_arous', 'outside'],
      default: 'radès_ben_arous',
    },
    fieldChecklist: { type: [mongoose.Schema.Types.Mixed], default: [] },
    closureSignatures: {
      type: [
        {
          userId: { type: String, required: true },
          signedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    metricsHistory: {
      type: [
        {
          at: { type: Date, default: Date.now },
          deliveredFamiliesCount: Number,
          deliveredPacksCount: Number,
          note: { type: String, default: '' },
          recordedByUserId: { type: String, default: '' },
        },
      ],
      default: [],
    },
    impactTargets: {
      familiesGoal: { type: Number, default: 0 },
      packsGoal: { type: Number, default: 0 },
    },
    /** Rétention / conformité : anonymisation des données nominatives du rapport. */
    piiAnonymizedAt: { type: Date, default: null },
    /** Points gamification « campagne terminée » déjà attribués aux participants (évite les doubles). */
    completionGamificationAwardedAt: { type: Date, default: null },
    /**
     * Vitrine publique (sans compte) : uniquement si `publicShowcase` est true et statut terminé/archivé.
     * Texte grand public rédigé par l’équipe — ne pas compter sur la description interne.
     */
    publicShowcase: { type: Boolean, default: false },
    publicNarrative: { type: String, default: '' },
  },
  { timestamps: true },
);

idGetter(campaignActionSchema);

campaignActionSchema.index({ updatedAt: -1 });
campaignActionSchema.index({ 'owner.responsibleUserId': 1 });
campaignActionSchema.index({ participantVolunteerIds: 1 });
campaignActionSchema.index({ status: 1, publicShowcase: 1 });

module.exports = mongoose.model('CampaignAction', campaignActionSchema);
