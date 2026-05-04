const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError } = require('../utils/httpError');
const { signAccessToken, signRefreshToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/asyncHandler');
const { sendPasswordResetEmail } = require('../services/transactionalEmails');
const { logger } = require('../logger');
const {
  loginBodySchema,
  refreshBodySchema,
  resetPasswordBodySchema,
  firstLoginPasswordBodySchema,
} = require('../validation/authSchemas');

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
  const parsed = loginBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const msg = parsed.error.flatten().fieldErrors.email?.[0] || parsed.error.flatten().fieldErrors.password?.[0];
    throw new HttpError(400, msg || 'Données de connexion invalides.');
  }
  const { email, password } = parsed.data;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
  }
  if (user.archived) {
    throw new HttpError(403, 'Ce compte est archivé. Contactez la direction.');
  }
  const uid = user._id.toString();
  const token = signAccessToken(uid);
  const refreshToken = signRefreshToken(uid);
  const json = user.toJSON();
  delete json.passwordHash;
  res.json({ token, refreshToken, user: json });
});

/** POST { refreshToken } — new access (+ rotated refresh) without password. */
const refresh = asyncHandler(async (req, res) => {
  const parsed = refreshBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.flatten().fieldErrors.refreshToken?.[0] || 'Requête invalide.');
  }
  const { refreshToken } = parsed.data;
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new HttpError(500, 'Configuration serveur invalide.');
  }
  let payload;
  try {
    payload = jwt.verify(refreshToken, secret);
  } catch {
    throw new HttpError(401, 'Session expirée. Reconnectez-vous.');
  }
  if (payload.typ !== 'refresh') {
    throw new HttpError(401, 'Jeton de rafraîchissement invalide.');
  }
  const user = await User.findById(payload.sub);
  if (!user || user.archived) {
    throw new HttpError(403, 'Ce compte est archivé ou introuvable.');
  }
  const uid = user._id.toString();
  const token = signAccessToken(uid);
  const nextRefresh = signRefreshToken(uid);
  res.json({ token, refreshToken: nextRefresh, user: user.toJSON() });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user.toJSON() });
});

/** Première connexion : changement du mot de passe provisoire (JWT requis, mustChangePassword true). */
const firstLoginPassword = asyncHandler(async (req, res) => {
  const parsed = firstLoginPasswordBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.flatten().fieldErrors.newPassword?.[0] || 'Mot de passe invalide.');
  }
  const pwd = parsed.data.newPassword;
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
    logger.error({ err: e }, '[auth] forgot-password email failed');
  }
  return res.json(generic);
});

/**
 * Réinitialisation avec jeton reçu par e-mail.
 * POST { email, token, newPassword }
 */
const resetPassword = asyncHandler(async (req, res) => {
  const parsed = resetPasswordBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const f = parsed.error.flatten().fieldErrors;
    const msg =
      f.email?.[0] || f.token?.[0] || f.newPassword?.[0] || 'Données de réinitialisation invalides.';
    throw new HttpError(400, msg);
  }
  const { email, token, newPassword } = parsed.data;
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
  refresh,
  me,
  firstLoginPassword,
  presenceQr,
  signInternalRegulation,
  registerPushToken,
  forgotPassword,
  resetPassword,
};
