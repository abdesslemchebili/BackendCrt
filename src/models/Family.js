const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const memberSchema = new mongoose.Schema(
  {
    id: String,
    fullName: String,
    age: Number,
    cin: String,
    health: String,
  },
  { _id: false },
);

const familySchema = new mongoose.Schema(
  {
    familyIdentifier: { type: String, trim: true },
    name: { type: String, required: true, trim: true },
    location: { type: String, default: '' },
    coordinates: {
      latitude: Number,
      longitude: Number,
    },
    membersCount: { type: Number, default: 0 },
    lastVisit: String,
    lastHelpReceived: String,
    lastContact: String,
    notes: { type: String, default: '' },
    members: { type: [memberSchema], default: [] },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'needs revision', 'archived'],
      default: 'pending',
    },
    timeline: { type: [String], default: [] },
    /** Hors zone géographique autorisée (Radès / Ben Arous) — validation direction. */
    outsideTerritory: { type: Boolean, default: false },
    territoryNote: { type: String, default: '' },
  },
  { timestamps: true },
);

idGetter(familySchema);

module.exports = mongoose.model('Family', familySchema);
