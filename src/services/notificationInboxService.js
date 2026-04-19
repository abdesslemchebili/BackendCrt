const mongoose = require('mongoose');
const User = require('../models/User');

const INBOX_MAX = 80;

/**
 * Enregistre une entrée d’historique pour chaque utilisateur cible (indépendamment de la livraison Expo).
 * @param {string[]} userIds
 * @param {{ title: string, body: string, data?: object }} payload
 */
async function appendInboxForUsers(userIds, { title, body, data }) {
  const ids = [...new Set((userIds || []).filter(Boolean))].filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (!ids.length) return;

  const entry = {
    title: String(title ?? '').slice(0, 200),
    body: String(body ?? '').slice(0, 2000),
    data: data && typeof data === 'object' ? data : {},
    readAt: null,
    createdAt: new Date(),
  };

  const oid = ids.map((id) => new mongoose.Types.ObjectId(id));
  await User.bulkWrite(
    oid.map((uid) => ({
      updateOne: {
        filter: { _id: uid },
        update: {
          $push: {
            notificationInbox: {
              $each: [entry],
              $position: 0,
              $slice: INBOX_MAX,
            },
          },
        },
      },
    })),
  );
}

module.exports = { appendInboxForUsers, INBOX_MAX };
