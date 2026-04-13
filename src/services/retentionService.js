const CampaignAction = require('../models/CampaignAction');

/**
 * Archive et anonymise les campagnes terminées anciennes (données nominatives du rapport).
 * @param {{ months?: number }} opts
 */
async function runCampaignRetention(opts = {}) {
  const months = Number(process.env.RETENTION_CAMPAIGN_MONTHS) || opts.months || 24;
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);

  const cursor = CampaignAction.find({
    status: { $in: ['completed', 'cancelled'] },
    updatedAt: { $lt: cutoff },
    piiAnonymizedAt: null,
  });

  let updated = 0;
  for await (const doc of cursor) {
    doc.status = 'archived';
    if (doc.rapportActivite && typeof doc.rapportActivite === 'object') {
      doc.rapportActivite = {
        _anonymized: true,
        filledAt: doc.rapportActivite.filledAt,
        note: '[Rapport anonymisé — politique de rétention]',
      };
    }
    if (doc.rapportsSectionDirection && typeof doc.rapportsSectionDirection === 'object') {
      doc.rapportsSectionDirection = {
        _anonymized: true,
        note: '[Rapports section anonymisés — politique de rétention]',
      };
    }
    doc.piiAnonymizedAt = new Date();
    doc.timeline = [...(doc.timeline ?? []), 'Archivage / anonymisation (rétention)'];
    await doc.save();
    updated += 1;
  }
  return { archivedAndAnonymized: updated, cutoff: cutoff.toISOString() };
}

module.exports = { runCampaignRetention };
