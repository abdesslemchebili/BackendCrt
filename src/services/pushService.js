const User = require('../models/User');
const { appendInboxForUsers } = require('./notificationInboxService');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/**
 * Fichier embarqué via expo-notifications `sounds` dans app.json (ex. ./src/assets/son/notification.wav).
 * iOS : champ `sound` du message Expo. Android : canal `crt-rades` (voir pushNotifications.js côté app).
 */
const DEFAULT_PUSH_SOUND = process.env.PUSH_NOTIFICATION_SOUND || 'notification.wav';

/**
 * Envoie des notifications via l’API Expo Push (lots de 100).
 * @param {Array<{ to: string, title?: string, body?: string, data?: object, sound?: string }>} messages
 * @returns {Promise<{ sent: number, errors: string[] }>}
 */
async function sendExpoPushMessages(messages) {
  if (!messages?.length) {
    return { sent: 0, errors: [] };
  }
  const errors = [];
  let sent = 0;
  const chunkSize = 100;
  for (let i = 0; i < messages.length; i += chunkSize) {
    const chunk = messages.slice(i, i + chunkSize);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(chunk),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        errors.push(`Expo push HTTP ${res.status}: ${JSON.stringify(json)}`);
        continue;
      }
      const data = json.data;
      if (Array.isArray(data)) {
        data.forEach((item) => {
          if (item?.status === 'ok') sent += 1;
          else if (item?.message) errors.push(String(item.message));
          else if (item?.details?.error) errors.push(String(item.details.error));
        });
      }
    } catch (e) {
      errors.push(e?.message ?? String(e));
    }
  }
  return { sent, errors };
}

/**
 * @param {string[]} userIds
 * @param {{ title: string, body: string, data?: object, sound?: string | null }} payload
 */
async function sendPushToUserIds(userIds, payload) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return { sent: 0, errors: [] };

  await appendInboxForUsers(ids, {
    title: payload.title,
    body: payload.body,
    data: payload.data ?? {},
  });

  const users = await User.find({ _id: { $in: ids } })
    .select('+pushExpoTokens')
    .lean();
  const tokens = [];
  for (const u of users) {
    const list = u.pushExpoTokens || [];
    for (const row of list) {
      if (row?.token && String(row.token).trim().length > 8) {
        tokens.push(String(row.token).trim());
      }
    }
  }
  if (!tokens.length) {
    return { sent: 0, errors: ['Aucun jeton push enregistré pour les destinataires.'] };
  }
  const sound = payload.sound !== undefined ? payload.sound : DEFAULT_PUSH_SOUND;
  const messages = tokens.map((to) => ({
    to,
    ...(sound ? { sound } : {}),
    channelId: 'crt-rades',
    title: payload.title,
    body: payload.body,
    data: payload.data ?? {},
  }));
  return sendExpoPushMessages(messages);
}

module.exports = { sendExpoPushMessages, sendPushToUserIds };
