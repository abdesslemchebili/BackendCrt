const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { signToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/asyncHandler');

const login = asyncHandler(async (req, res) => {
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const password = req.body?.password ?? '';
  if (!email || !password) {
    throw new HttpError(400, 'E-mail et mot de passe requis.');
  }
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
  }
  if (user.archived) {
    throw new HttpError(403, 'Ce compte est archivé. Contactez la direction.');
  }
  const token = signToken(user._id.toString());
  const json = user.toJSON();
  delete json.passwordHash;
  res.json({ token, user: json });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user.toJSON() });
});

/** Première connexion : changement du mot de passe provisoire (JWT requis, mustChangePassword true). */
const firstLoginPassword = asyncHandler(async (req, res) => {
  const pwd = String(req.body?.newPassword ?? '');
  if (pwd.length < 8) {
    throw new HttpError(400, 'Le mot de passe doit contenir au moins 8 caractères.');
  }
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!user.mustChangePassword) {
    throw new HttpError(400, 'Aucun changement de mot de passe provisoire attendu.');
  }
  user.passwordHash = await bcrypt.hash(pwd, 12);
  user.mustChangePassword = false;
  await user.save();
  res.json({ user: user.toJSON() });
});

/** JWT court pour QR de présence (scanné par le chef d’action / direction). */
const presenceQr = asyncHandler(async (req, res) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new HttpError(500, 'JWT_SECRET manquant.');
  }
  const token = jwt.sign({ sub: req.userId, typ: 'presence' }, secret, { expiresIn: '90d' });
  res.json({ token, expiresInDays: 90 });
});

/** Enregistre un jeton Expo Push pour l’utilisateur connecté (remplace le doublon). */
const registerPushToken = asyncHandler(async (req, res) => {
  const token = String(req.body?.token ?? '').trim();
  if (!token) {
    throw new HttpError(400, 'Jeton push requis.');
  }
  const platform = String(req.body?.platform ?? '').slice(0, 32);
  const user = await User.findById(req.userId).select('+pushExpoTokens');
  if (!user) {
    throw new HttpError(404, 'Utilisateur introuvable.');
  }
  let list = user.pushExpoTokens || [];
  list = list.filter((t) => t.token !== token);
  list.unshift({ token, platform, updatedAt: new Date() });
  user.pushExpoTokens = list.slice(0, 8);
  await user.save();
  res.json({ ok: true });
});

module.exports = { login, me, firstLoginPassword, presenceQr, registerPushToken };
