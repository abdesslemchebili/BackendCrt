const { getRolePermissions } = require('../constants/roles');
const { getSectionIdForRole } = require('./sectionRapportsDirection');
const { HttpError } = require('./httpError');

const CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS = ['active', 'completed', 'cancelled', 'archived'];

function isCampaignVisibleToAllMembers(doc) {
  return doc?.status && CAMPAIGN_STATUSES_VISIBLE_TO_ALL_MEMBERS.includes(doc.status);
}

/**
 * Same rules as `assertCampaignAccess` in actionsController — lecture / pièces jointes campagne.
 * @param {object} doc - CampaignAction lean or document
 * @param {{ user: object, userId: string }} req
 */
function assertCampaignReadAccess(doc, req) {
  if (!doc) {
    throw new HttpError(404, 'Campagne introuvable.');
  }
  const seeAll = req.user.isAdmin || getRolePermissions(req.user.role).canViewFullActivityTrace;
  const sectionId = getSectionIdForRole(req.user.role);
  const sectionMatch = sectionId && doc.scope?.section === sectionId;
  const allowed =
    seeAll ||
    doc.owner?.responsibleUserId === req.userId ||
    (doc.participantVolunteerIds ?? []).includes(req.userId) ||
    sectionMatch ||
    isCampaignVisibleToAllMembers(doc);
  if (!allowed) {
    throw new HttpError(403, 'Accès refusé à cette campagne.');
  }
}

module.exports = { assertCampaignReadAccess, isCampaignVisibleToAllMembers };
