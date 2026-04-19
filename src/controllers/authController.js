const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { signToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/asyncHandler');
const { sendPasswordResetEmail } = require('../services/transactionalEmails');

function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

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
/** Enregistre la signature du règlement interne pour le compte connecté (idempotent si déjà signé). */
const signInternalRegulation = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) {
    throw new HttpError(404, 'Utilisateur introuvable.');
  }
  if (!user.internalRegulationSignedAt) {
    user.internalRegulationSignedAt = new Date();
    await user.save();
  }
  res.json({ user: user.toJSON() });
});

/**
 * Mot de passe oublié : envoie un e-mail avec jeton (réponse identique si l’e-mail est inconnu).
 * POST { email }
 */
const forgotPassword = asyncHandler(async (req, res) => {
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const generic = {
    ok: true,
    message: 'Si un compte correspond à cette adresse, un e-mail de réinitialisation a été envoyé.',
  };
  if (!email) {
    return res.json(generic);
  }
  const user = await User.findOne({ email });
  if (!user || user.archived) {
    return res.json(generic);
  }
  const token = crypto.randomBytes(32).toString('hex');
  user.passwordResetToken = token;
  user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();
  try {
    await sendPasswordResetEmail({
      to: user.email,
      fullName: user.fullName,
      email: user.email,
      token,
    });
  } catch (e) {
    console.error('[auth] forgot-password email:', e);
  }
  return res.json(generic);
});

/**
 * Réinitialisation avec jeton reçu par e-mail.
 * POST { email, token, newPassword }
 */
const resetPassword = asyncHandler(async (req, res) => {
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const token = String(req.body?.token ?? '').trim();
  const newPassword = String(req.body?.newPassword ?? '');
  if (!email || !token) {
    throw new HttpError(400, 'E-mail et code de réinitialisation requis.');
  }
  if (newPassword.length < 8) {
    throw new HttpError(400, 'Le nouveau mot de passe doit contenir au moins 8 caractères.');
  }
  const user = await User.findOne({ email }).select('+passwordHash +passwordResetToken +passwordResetExpires');
  if (!user) {
    throw new HttpError(400, 'Code invalide ou expiré. Demandez un nouvel e-mail.');
  }
  const exp = user.passwordResetExpires ? new Date(user.passwordResetExpires).getTime() : 0;
  if (!user.passwordResetToken || exp < Date.now()) {
    throw new HttpError(400, 'Code invalide ou expiré. Demandez un nouvel e-mail.');
  }
  if (!timingSafeEqualString(user.passwordResetToken, token)) {
    throw new HttpError(400, 'Code invalide ou expiré. Demandez un nouvel e-mail.');
  }
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  user.mustChangePassword = false;
  await user.save();
  res.json({ ok: true, message: 'Mot de passe mis à jour. Vous pouvez vous connecter.' });
});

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

module.exports = {
  login,
  me,
  firstLoginPassword,
  presenceQr,
  signInternalRegulation,
  registerPushToken,
  forgotPassword,
  resetPassword,
};
