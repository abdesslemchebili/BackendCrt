const mongoose = require('mongoose');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId).select('+notificationInbox').lean();
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  const raw = user.notificationInbox || [];
  const items = [...raw]
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .map((n) => ({
      id: n._id.toString(),
      title: n.title || '',
      body: n.body || '',
      data: n.data || {},
      readAt: n.readAt ?? null,
      createdAt: n.createdAt,
    }));
  const unreadCount = items.filter((i) => !i.readAt).length;
  res.json({ items, unreadCount });
});

const markOneRead = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, 'Identifiant invalide.');
  }
  const result = await User.updateOne(
    { _id: req.userId, 'notificationInbox._id': id },
    { $set: { 'notificationInbox.$.readAt': new Date() } },
  );
  if (result.matchedCount === 0) {
    throw new HttpError(404, 'Notification introuvable.');
  }
  res.json({ ok: true });
});

const markAllRead = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId).select('+notificationInbox');
  if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
  const now = new Date();
  let changed = false;
  for (const n of user.notificationInbox || []) {
    if (!n.readAt) {
      n.readAt = now;
      changed = true;
    }
  }
  if (changed) await user.save();
  res.json({ ok: true });
});

module.exports = { list, markOneRead, markAllRead };
