const CampaignAction = require('../models/CampaignAction');
const Colis = require('../models/Colis');

/**
 * Campaign KPI `metrics.deliveredPacksCount` is kept in sync by counting colis with
 * `status === 'distributed'` for this campaign (single source of truth).
 * Manual PATCH /actions/:id/metrics can still override temporarily; the next delivery
 * sync will recount. Prefer recording deliveries via colis endpoints so counts stay accurate.
 */
async function syncCampaignDeliveredPacksCount(campaignActionId) {
  const id = typeof campaignActionId === 'string' ? campaignActionId : campaignActionId.toString();
  const deliveredPacksCount = await Colis.countDocuments({
    campaignActionId: id,
    status: 'distributed',
  });
  const doc = await CampaignAction.findById(id);
  if (!doc) return null;
  doc.metrics = doc.metrics || {};
  const prev = doc.metrics.deliveredPacksCount ?? 0;
  doc.metrics.deliveredPacksCount = deliveredPacksCount;
  if (prev !== deliveredPacksCount) {
    doc.timeline = [...(doc.timeline ?? []), `Colis livrés (synchronisé) : ${deliveredPacksCount}`];
  }
  await doc.save();
  return doc;
}

module.exports = { syncCampaignDeliveredPacksCount };
