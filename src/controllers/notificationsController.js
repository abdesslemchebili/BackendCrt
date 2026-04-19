const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { appendAudit } = require('../services/auditService');
const { sendPushToUserIds } = require('../services/pushService');
const { canSendBroadcastPush } = require('../utils/pushBroadcast');

/**
 * Notification générale (non liée à une campagne), à tous les comptes actifs avec jeton push.
 * Réservé aux membres du bureau (voir pushBroadcast).
 */
const TITLE_MAX = 100;
const MESSAGE_MAX = 500;

const broadcastToAllUsers = asyncHandler(async (req, res) => {
  const title = String(req.body?.title ?? '').trim();
  const message = String(req.body?.message ?? '').trim();
  if (!title || title.length > TITLE_MAX) {
    throw new HttpError(400, `Titre requis (${TITLE_MAX} caractères max).`);
  }
  if (!message || message.length > MESSAGE_MAX) {
    throw new HttpError(400, `Message requis (${MESSAGE_MAX} caractères max).`);
  }
  if (!canSendBroadcastPush(req.user.role, req.user.isAdmin)) {
    throw new HttpError(403, 'Réservé aux membres du bureau.');
  }

  const users = await User.find({ archived: { $ne: true } }).select('_id').lean();
  const senderId = req.userId;
  const ids = users.map((u) => u._id.toString()).filter((id) => id !== senderId);

  const { sent, errors } = await sendPushToUserIds(ids, {
    title,
    body: message,
    data: { type: 'broadcast' },
  });

  await appendAudit(req.user, {
    action: 'push.broadcast',
    entityType: 'system',
    entityId: 'broadcast',
    summary: `Notification générale (${sent} envois, ${ids.length} destinataires hors expéditeur)`,
    meta: { titlePreview: title.slice(0, 80), messagePreview: message.slice(0, 120), errors },
  });

  res.json({ sent, errors, recipientAccountCount: ids.length });
});

module.exports = { broadcastToAllUsers };
