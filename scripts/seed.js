require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDb } = require('../src/config/db');
const User = require('../src/models/User');
const Family = require('../src/models/Family');
const CampaignAction = require('../src/models/CampaignAction');
const ActionDemand = require('../src/models/ActionDemand');
const Colis = require('../src/models/Colis');
const { syncCampaignDeliveredPacksCount } = require('../src/utils/colisSync');
const { users: userSeeds } = require('./fixtures');

const DEFAULT_PASSWORD = '123456';

async function run() {
  await connectDb();
  console.log('Seeding database…');

  await Promise.all([
    ActionDemand.deleteMany({}),
    Colis.deleteMany({}),
    CampaignAction.deleteMany({}),
    Family.deleteMany({}),
    User.deleteMany({}),
  ]);

  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 12);
  const userIdByKey = {};

  for (const row of userSeeds) {
    const { key, ...rest } = row;
    const u = await User.create({
      ...rest,
      passwordHash,
      mustChangePassword: false,
      archived: false,
    });
    userIdByKey[key] = u._id.toString();
  }

  const f1 = await Family.create({
    familyIdentifier: 'CRT-FAM-0001',
    name: 'Famille Gharbi',
    radesZone: 'rades_medina',
    location: 'Impasse près de la médina',
    membersCount: 5,
    lastVisit: '2026-03-20',
    status: 'approved',
    lastHelpReceived: 'Food package - Mars 2026',
    lastContact: '2026-03-26',
    notes: 'Needs monthly medicine support.',
    members: [
      { id: 'm1', fullName: 'Mounir Gharbi', age: 48, cin: '07894561', health: 'Diabetes' },
      { id: 'm2', fullName: 'Khaoula Gharbi', age: 45, cin: '10234789', health: 'Stable' },
      { id: 'm4', fullName: 'Yasmin Gharbi', age: 13, cin: '', health: 'Stable' },
    ],
    timeline: ['Initial survey completed', 'Received emergency aid'],
  });
  const f2 = await Family.create({
    familyIdentifier: 'CRT-FAM-0002',
    name: 'Famille Jebali',
    radesZone: 'rades_meliane',
    location: 'Rue résidentielle, secteur gare',
    membersCount: 4,
    lastVisit: '2026-03-16',
    status: 'pending',
    lastHelpReceived: 'Winter blankets',
    lastContact: '2026-03-17',
    notes: 'Pending review by social lead.',
    members: [{ id: 'm3', fullName: 'Sana Jebali', age: 36, cin: '11890234', health: 'Stable' }],
    timeline: ['Volunteer report submitted'],
  });

  const uid = userIdByKey;
  const fid = { f1: f1._id.toString(), f2: f2._id.toString() };

  const ca1 = await CampaignAction.create({
    type: 'aid_campaign',
    title: 'Ramadan Aid 2026',
    description: 'Collect and deliver food packs across the Sfax delegation.',
    status: 'active',
    scope: {
      beneficiaryMode: 'families',
      section: 'social',
      targetFamiliesCount: 400,
      targetVolunteersCount: 58,
    },
    logistics: {
      startDate: '2026-06-15',
      endDate: '2026-06-20',
      governorate: 'Sfax',
      location: 'Delegation warehouse + district distribution points',
      budgetEstimate: 85000,
      resourcesNeeded: ['Dry food packs', 'Transport vans', 'Storage boxes'],
    },
    owner: { responsibleUserId: uid.u1 },
    beneficiaryFamilyIds: [fid.f1, fid.f2],
    participantVolunteerIds: [uid.u1, uid.u2, uid.u4],
    participantRsvp: {
      [uid.u2]: { status: 'joining', updatedAt: new Date().toISOString() },
    },
    metrics: {
      deliveredFamiliesCount: 267,
      deliveredPacksCount: 0,
      volunteerParticipantsCount: 3,
    },
    impactTargets: { familiesGoal: 400, packsGoal: 400 },
    timeline: ['Campaign drafted', 'Funding validated by bureau', 'Distribution ongoing in 7 zones'],
    rapportActivite: {
      section: 'social',
      directeurAction: 'Amira Ben Salah',
      comite: 'Bureau section social',
      evenement: 'Ramadan Aid 2026',
      nombreJours: '30',
      dateDepart: '2026-06-15',
      lieu: 'Sfax — entrepôt + districts',
      adresseLieu: { voiePublique: true, travail: true },
      objectifs: { assistance: true, sensibilisation: true, autres: 'Distribution alimentaire' },
      publicCible: { travailleur: true, eleveEtudiant: true, autres: '' },
      trancheAge: 'Tous âges',
      responsableEquipement: 'Youssef Trabelsi',
      lignesEquipement: [
        {
          nomPrenom: 'Équipe logistique',
          cin: '-',
          designation: 'Transport zone 1',
          dateS: '01/03',
          dateR: '29/03',
          signature: '',
        },
      ],
      resultat: '289 colis distribués sur 7 zones.',
      evaluation: 'Bon déroulement coordonné avec les bénévoles.',
      pointsAmeliorer: 'Anticiper les pics de stock.',
      recommandation: 'Poursuivre le partenariat avec les dépositaires.',
      piecesJointes: { ficheAction: true, fichePresence: true, photosAction: true },
      filledAt: '2026-03-18T16:00:00.000Z',
      filledByUserId: uid.u1,
    },
    createdBy: uid.u1,
  });

  /** Sample colis + opaque QR tokens (see README colis section). */
  await Colis.insertMany([
    {
      campaignActionId: ca1._id,
      section: 'social',
      label: 'RAM-2026-001',
      lines: [
        { product: 'Huile', quantity: 2, unit: 'L', unitCost: 12 },
        { product: 'Sucre', quantity: 5, unit: 'kg' },
      ],
      status: 'distributed',
      publicToken: 'qrseed_social_ramadan_001_aaaaaaaaaaaaaaaaaaaaaaaa',
      beneficiaryFamilyId: fid.f1,
      distribution: {
        status: 'delivered',
        deliveredAt: new Date('2026-03-10T10:00:00Z'),
        deliveredByUserId: uid.u1,
        notes: 'Exemple seed — livré',
      },
      createdBy: uid.u1,
    },
    {
      campaignActionId: ca1._id,
      section: 'social',
      label: 'RAM-2026-002',
      lines: [{ product: 'Huile', quantity: 2, unit: 'L' }],
      status: 'prepared',
      publicToken: 'qrseed_social_ramadan_002_bbbbbbbbbbbbbbbbbbbbbbbb',
      beneficiaryFamilyId: fid.f2,
      distribution: { status: 'planned', plannedAt: new Date('2026-03-12T12:00:00Z') },
      createdBy: uid.u1,
    },
    {
      campaignActionId: ca1._id,
      section: 'social',
      label: 'RAM-2026-003',
      lines: [{ product: 'Farine', quantity: 10, unit: 'kg' }],
      status: 'draft',
      publicToken: 'qrseed_social_ramadan_003_cccccccccccccccccccccccc',
      beneficiaryFamilyId: null,
      distribution: { status: 'none' },
      createdBy: uid.u1,
    },
  ]);
  await syncCampaignDeliveredPacksCount(ca1._id);

  const ca2 = await CampaignAction.create({
    type: 'aid_campaign',
    title: 'Back to School 2026',
    description: 'School kits and uniforms for vulnerable children.',
    status: 'draft',
    scope: {
      beneficiaryMode: 'families',
      targetFamiliesCount: 230,
      targetVolunteersCount: 35,
    },
    logistics: {
      startDate: '2026-08-10',
      endDate: '2026-09-20',
      governorate: 'Kasserine',
      location: 'Regional community centers',
      budgetEstimate: 47000,
      resourcesNeeded: ['School bags', 'Notebooks', 'Uniform vouchers'],
    },
    owner: { responsibleUserId: null },
    beneficiaryFamilyIds: [],
    participantVolunteerIds: [],
    metrics: {
      deliveredFamiliesCount: 0,
      deliveredPacksCount: 0,
      volunteerParticipantsCount: 0,
    },
    timeline: ['Draft created', 'Waiting responsible assignment'],
    createdBy: uid.u3,
  });

  await CampaignAction.create({
    type: 'volunteer_trip',
    title: 'Volunteer Solidarity Trip',
    description: 'Inter-governorate volunteer trip for community support and team training.',
    status: 'active',
    scope: {
      beneficiaryMode: 'volunteers',
      targetFamiliesCount: 0,
      targetVolunteersCount: 42,
    },
    logistics: {
      startDate: '2026-05-05',
      endDate: '2026-05-08',
      governorate: 'Tozeur',
      location: 'Training center and field outreach points',
      budgetEstimate: 22000,
      resourcesNeeded: ['Bus transport', 'First aid kits', 'Training materials'],
    },
    owner: { responsibleUserId: uid.u2 },
    beneficiaryFamilyIds: [],
    participantVolunteerIds: [uid.u2],
    metrics: {
      deliveredFamiliesCount: 0,
      deliveredPacksCount: 0,
      volunteerParticipantsCount: 1,
    },
    timeline: ['Trip approved', 'Participant onboarding started'],
    createdBy: uid.u1,
  });

  await ActionDemand.create({
    actionId: ca2._id.toString(),
    proposalMode: 'existing_action',
    proposedActionDraft: null,
    fiche: {
      presentation:
        'Demande de responsabilité coordination logistique pour la campagne kits scolaires.',
      actionTitle: 'Rentrée scolaire 2026 — Kasserine',
    },
    applicantUserId: uid.u2,
    applicantRole: 'volontaire actif',
    motivation: 'I can coordinate school-kit logistics with the youth team in Kasserine.',
    requestedResponsibility: 'coordinator',
    status: 'pending',
    reviewNote: '',
    timeline: ['Demand submitted by volunteer'],
  });

  console.log('Done. Test login: amira@crt.tn / 123456 (same password for all seeded users).');
  await mongoose.disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
