const CampaignAction = require('../models/CampaignAction');
const Family = require('../models/Family');
const PDFDocument = require('pdfkit');
const { getRolePermissions } = require('../constants/roles');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const XLSX = require('xlsx');
const { getFamilyRadesZoneLabel } = require('../constants/familyRadesZones');

function assertDashboardAccess(user) {
  if (user.isAdmin || getRolePermissions(user.role).canViewGlobalStatistics) return;
  throw new HttpError(403, 'Accès refusé aux statistiques globales.');
}

function parseDate(q) {
  if (!q) return null;
  const d = new Date(String(q));
  return Number.isNaN(d.getTime()) ? null : d;
}

const summary = asyncHandler(async (req, res) => {
  assertDashboardAccess(req.user);
  const from = parseDate(req.query.from);
  const to = parseDate(req.query.to);
  const dateMatch =
    from || to
      ? {
          createdAt: {
            ...(from ? { $gte: from } : {}),
            ...(to ? { $lte: to } : {}),
          },
        }
      : {};

  const [byStatus, byZone, bySection, byMonth, operatingZones, familyByStatus, familiesByRadesZoneRaw] =
    await Promise.all([
    CampaignAction.aggregate([
      { $match: dateMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: { $ifNull: ['$scope.zone', 'non défini'] },
          count: { $sum: 1 },
          familiesDelivered: { $sum: { $ifNull: ['$metrics.deliveredFamiliesCount', 0] } },
          packsDelivered: { $sum: { $ifNull: ['$metrics.deliveredPacksCount', 0] } },
        },
      },
      { $sort: { count: -1 } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: { $ifNull: ['$scope.section', 'non défini'] },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: {
            y: { $year: '$createdAt' },
            m: { $month: '$createdAt' },
          },
          campaigns: { $sum: 1 },
          deliveredFamilies: { $sum: { $ifNull: ['$metrics.deliveredFamiliesCount', 0] } },
          deliveredPacks: { $sum: { $ifNull: ['$metrics.deliveredPacksCount', 0] } },
        },
      },
      { $sort: { '_id.y': 1, '_id.m': 1 } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      { $group: { _id: '$operatingZone', count: { $sum: 1 } } },
    ]),
    Family.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Family.aggregate([
      { $group: { _id: '$radesZone', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
  ]);

  const campaigns = await CampaignAction.find(dateMatch).lean();
  const impact = campaigns.reduce(
    (acc, c) => {
      const g = c.impactTargets ?? {};
      const m = c.metrics ?? {};
      acc.familiesGoal += g.familiesGoal || 0;
      acc.packsGoal += g.packsGoal || 0;
      acc.familiesDone += m.deliveredFamiliesCount || 0;
      acc.packsDone += m.deliveredPacksCount || 0;
      return acc;
    },
    { familiesGoal: 0, packsGoal: 0, familiesDone: 0, packsDone: 0 },
  );

  res.json({
    filters: { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null },
    campaignsByStatus: byStatus.map((r) => ({ status: r._id, count: r.count })),
    byZone: byZone.map((r) => ({
      zone: r._id,
      campaigns: r.count,
      familiesDelivered: r.familiesDelivered,
      packsDelivered: r.packsDelivered,
    })),
    bySection: bySection.map((r) => ({ section: r._id, campaigns: r.count })),
    timeSeries: byMonth.map((r) => ({
      year: r._id.y,
      month: r._id.m,
      campaigns: r.campaigns,
      deliveredFamilies: r.deliveredFamilies,
      deliveredPacks: r.deliveredPacks,
    })),
    operatingZones: operatingZones.map((r) => ({ zone: r._id, count: r.count })),
    familiesInDb: familyByStatus.map((r) => ({ status: r._id, count: r.count })),
    familiesByRadesZone: familiesByRadesZoneRaw.map((r) => ({
      zoneId: r._id,
      label: r._id ? getFamilyRadesZoneLabel(r._id) : 'Non renseigné (anciennes fiches)',
      count: r.count,
    })),
    impactTotals: impact,
  });
});

function buildWorkbook(data) {
  const wb = XLSX.utils.book_new();
  const summaryRows = [
    ['Indicateurs (période)', ''],
    ['Objectif familles', data.impactTotals.familiesGoal],
    ['Réalisé familles', data.impactTotals.familiesDone],
    ['Objectif colis', data.impactTotals.packsGoal],
    ['Réalisé colis', data.impactTotals.packsDone],
    [],
    ['Statut campagne', 'Nombre'],
    ...data.campaignsByStatus.map((r) => [r.status, r.count]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Synthèse');

  const zoneRows = [['Zone', 'Campagnes', 'Familles livrées', 'Colis']];
  for (const z of data.byZone) {
    zoneRows.push([z.zone, z.campaigns, z.familiesDelivered, z.packsDelivered]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(zoneRows), 'Par zone');

  const secRows = [['Section', 'Campagnes']];
  for (const s of data.bySection) {
    secRows.push([s.section, s.campaigns]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(secRows), 'Par section');

  const tsRows = [['Année', 'Mois', 'Campagnes', 'Familles livrées', 'Colis']];
  for (const t of data.timeSeries) {
    tsRows.push([t.year, t.month, t.campaigns, t.deliveredFamilies, t.deliveredPacks]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tsRows), 'Dans le temps');

  const famZoneRows = [['Quartier famille (Radès / Ben Arous)', 'Effectif']];
  for (const r of data.familiesByRadesZone ?? []) {
    famZoneRows.push([r.label, r.count]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(famZoneRows), 'Familles par quartier');

  return wb;
}

const exportExcel = asyncHandler(async (req, res) => {
  assertDashboardAccess(req.user);
  const from = parseDate(req.query.from);
  const to = parseDate(req.query.to);
  const dateMatch =
    from || to
      ? {
          createdAt: {
            ...(from ? { $gte: from } : {}),
            ...(to ? { $lte: to } : {}),
          },
        }
      : {};

  const [byStatus, byZone, bySection, byMonth, familyByStatus, familiesByRadesZoneRaw] = await Promise.all([
    CampaignAction.aggregate([
      { $match: dateMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: { $ifNull: ['$scope.zone', 'non défini'] },
          count: { $sum: 1 },
          familiesDelivered: { $sum: { $ifNull: ['$metrics.deliveredFamiliesCount', 0] } },
          packsDelivered: { $sum: { $ifNull: ['$metrics.deliveredPacksCount', 0] } },
        },
      },
      { $sort: { count: -1 } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: { $ifNull: ['$scope.section', 'non défini'] },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: {
            y: { $year: '$createdAt' },
            m: { $month: '$createdAt' },
          },
          campaigns: { $sum: 1 },
          deliveredFamilies: { $sum: { $ifNull: ['$metrics.deliveredFamiliesCount', 0] } },
          deliveredPacks: { $sum: { $ifNull: ['$metrics.deliveredPacksCount', 0] } },
        },
      },
      { $sort: { '_id.y': 1, '_id.m': 1 } },
    ]),
    Family.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Family.aggregate([
      { $group: { _id: '$radesZone', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
  ]);

  const campaigns = await CampaignAction.find(dateMatch).lean();
  const impactTotals = campaigns.reduce(
    (acc, c) => {
      const g = c.impactTargets ?? {};
      const m = c.metrics ?? {};
      acc.familiesGoal += g.familiesGoal || 0;
      acc.packsGoal += g.packsGoal || 0;
      acc.familiesDone += m.deliveredFamiliesCount || 0;
      acc.packsDone += m.deliveredPacksCount || 0;
      return acc;
    },
    { familiesGoal: 0, packsGoal: 0, familiesDone: 0, packsDone: 0 },
  );

  const payload = {
    campaignsByStatus: byStatus.map((r) => ({ status: r._id, count: r.count })),
    byZone: byZone.map((r) => ({
      zone: r._id,
      campaigns: r.count,
      familiesDelivered: r.familiesDelivered,
      packsDelivered: r.packsDelivered,
    })),
    bySection: bySection.map((r) => ({ section: r._id, campaigns: r.count })),
    timeSeries: byMonth.map((r) => ({
      year: r._id.y,
      month: r._id.m,
      campaigns: r.campaigns,
      deliveredFamilies: r.deliveredFamilies,
      deliveredPacks: r.deliveredPacks,
    })),
    familiesInDb: familyByStatus.map((r) => ({ status: r._id, count: r.count })),
    familiesByRadesZone: familiesByRadesZoneRaw.map((r) => ({
      zoneId: r._id,
      label: r._id ? getFamilyRadesZoneLabel(r._id) : 'Non renseigné (anciennes fiches)',
      count: r.count,
    })),
    impactTotals,
  };

  const wb = buildWorkbook(payload);
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const fname = `crt-dashboard-${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.send(Buffer.from(buf));
});

const exportPdf = asyncHandler(async (req, res) => {
  assertDashboardAccess(req.user);
  const from = parseDate(req.query.from);
  const to = parseDate(req.query.to);
  const dateMatch =
    from || to
      ? {
          createdAt: {
            ...(from ? { $gte: from } : {}),
            ...(to ? { $lte: to } : {}),
          },
        }
      : {};

  const [byStatus, byZone, byMonth, familiesByRadesZoneRaw] = await Promise.all([
    CampaignAction.aggregate([
      { $match: dateMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: { $ifNull: ['$scope.zone', 'non défini'] },
          count: { $sum: 1 },
          familiesDelivered: { $sum: { $ifNull: ['$metrics.deliveredFamiliesCount', 0] } },
        },
      },
      { $sort: { count: -1 } },
    ]),
    CampaignAction.aggregate([
      { $match: dateMatch },
      {
        $group: {
          _id: {
            y: { $year: '$createdAt' },
            m: { $month: '$createdAt' },
          },
          campaigns: { $sum: 1 },
          deliveredFamilies: { $sum: { $ifNull: ['$metrics.deliveredFamiliesCount', 0] } },
        },
      },
      { $sort: { '_id.y': 1, '_id.m': 1 } },
    ]),
    Family.aggregate([
      { $group: { _id: '$radesZone', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
  ]);

  const campaigns = await CampaignAction.find(dateMatch).lean();
  const impactTotals = campaigns.reduce(
    (acc, c) => {
      const g = c.impactTargets ?? {};
      const m = c.metrics ?? {};
      acc.familiesGoal += g.familiesGoal || 0;
      acc.packsGoal += g.packsGoal || 0;
      acc.familiesDone += m.deliveredFamiliesCount || 0;
      acc.packsDone += m.deliveredPacksCount || 0;
      return acc;
    },
    { familiesGoal: 0, packsGoal: 0, familiesDone: 0, packsDone: 0 },
  );

  const familiesByRadesZone = familiesByRadesZoneRaw.map((r) => ({
    zoneId: r._id,
    label: r._id ? getFamilyRadesZoneLabel(r._id) : 'Non renseigné (anciennes fiches)',
    count: r.count,
  }));

  const doc = new PDFDocument({ margin: 48 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="crt-dashboard-${new Date().toISOString().slice(0, 10)}.pdf"`);
  doc.pipe(res);

  doc.fontSize(18).text('Tableau de bord CRT — Radès / Ben Arous', { align: 'center' });
  doc.moveDown(0.5);
  doc
    .fontSize(9)
    .fillColor('#444')
    .text(
      `Période : ${from ? from.toLocaleDateString('fr-FR') : '—'} → ${to ? to.toLocaleDateString('fr-FR') : '—'}`,
      { align: 'center' },
    );
  doc.fillColor('#000');
  doc.moveDown(1);
  doc.fontSize(11).text('Indicateurs d’impact (objectifs vs réalisé)', { underline: true });
  doc.fontSize(10);
  doc.text(`Objectif familles : ${impactTotals.familiesGoal} — Réalisé : ${impactTotals.familiesDone}`);
  doc.text(`Objectif colis : ${impactTotals.packsGoal} — Réalisé : ${impactTotals.packsDone}`);
  doc.moveDown(0.8);
  doc.fontSize(11).text('Campagnes par statut', { underline: true });
  for (const r of byStatus) {
    doc.fontSize(10).text(`${r._id} : ${r.count}`);
  }
  doc.moveDown(0.8);
  doc.fontSize(11).text('Par zone (scope.zone)', { underline: true });
  for (const z of byZone) {
    doc.fontSize(10).text(`${z._id} — campagnes: ${z.count}, familles livrées: ${z.familiesDelivered}`);
  }
  doc.moveDown(0.8);
  doc.fontSize(11).text('Dans le temps (par mois de création)', { underline: true });
  for (const t of byMonth) {
    doc
      .fontSize(10)
      .text(
        `${t._id.y}-${String(t._id.m).padStart(2, '0')} — campagnes: ${t.campaigns}, familles: ${t.deliveredFamilies}`,
      );
  }
  doc.moveDown(0.8);
  doc.fontSize(11).text('Familles en base par quartier (Radès / Ben Arous)', { underline: true });
  for (const r of familiesByRadesZone) {
    doc.fontSize(10).text(`${r.label} : ${r.count}`);
  }
  doc.end();
});

module.exports = { summary, exportExcel, exportPdf };
