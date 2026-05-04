const mongoose = require('mongoose');
const { idGetter } = require('./plugins');
const { FAMILY_RADES_ZONE_IDS } = require('../constants/familyRadesZones');

const historyEventSchema = new mongoose.Schema(
  {
    id: String,
    type: { type: String, default: 'note' },
    date: String,
    summary: String,
    createdBy: String,
  },
  { _id: false },
);

const memberSchema = new mongoose.Schema(
  {
    id: String,
    fullName: String,
    age: Number,
    cin: String,
    nationalId: String,
    health: String,
    healthStatus: { type: String, default: 'healthy' },
    gender: { type: String, default: 'unknown' },
    birthDate: String,
    relationToHead: String,
    occupation: String,
    isPregnant: { type: Boolean, default: false },
    isDisabled: { type: Boolean, default: false },
    needsMedicalFollowUp: { type: Boolean, default: false },
  },
  { _id: false },
);

const familySchema = new mongoose.Schema(
  {
    familyIdentifier: { type: String, trim: true },
    /** Chef·fe de foyer (libellé principal). */
    name: { type: String, required: true, trim: true },
    phonePrimary: { type: String, default: '' },
    phoneSecondary: { type: String, default: '' },
    /** CIN ou identifiant du chef de foyer. */
    nationalId: { type: String, default: '' },
    governorate: { type: String, default: '' },
    delegation: { type: String, default: '' },
    /** Adresse détaillée (terrain). `location` reste aligné pour compatibilité. */
    address: { type: String, default: '' },
    /** Quartier Radès / Ben Arous (liste fermée CRT + unspecified). */
    radesZone: { type: String, enum: FAMILY_RADES_ZONE_IDS },
    location: { type: String, default: '' },
    coordinates: {
      latitude: Number,
      longitude: Number,
    },
    membersCount: { type: Number, default: 0 },
    childrenCount: { type: Number, default: null },
    elderlyCount: { type: Number, default: null },
    disabledCount: { type: Number, default: null },
    incomeSource: {
      type: String,
      enum: ['none', 'daily', 'fixed', 'aid', ''],
      default: 'none',
    },
    monthlyIncome: { type: Number, default: null },
    employmentStatus: { type: String, default: '' },
    housingStatus: { type: String, default: '' },
    waterAccess: { type: Boolean, default: true },
    electricityAccess: { type: Boolean, default: true },
    sanitationAccess: { type: Boolean, default: true },
    housingCondition: { type: String, default: 'average' },
    needs: { type: [String], default: [] },
    /** Précision libre lorsque `other` est dans `needs`. */
    needsOtherDetail: { type: String, default: '' },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },
    lastVisit: String,
    lastHelpReceived: String,
    lastContact: String,
    notes: { type: String, default: '' },
    members: { type: [memberSchema], default: [] },
    /** Historique structuré (visites, aides). `timeline` conserve des entrées texte legacy. */
    householdHistory: { type: [historyEventSchema], default: [] },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'needs revision', 'archived'],
      default: 'pending',
    },
    timeline: { type: [String], default: [] },
    outsideTerritory: { type: Boolean, default: false },
    territoryNote: { type: String, default: '' },
  },
  { timestamps: true },
);

idGetter(familySchema);

familySchema.index({ updatedAt: -1 });
familySchema.index({ status: 1, updatedAt: -1 });

module.exports = mongoose.model('Family', familySchema);
