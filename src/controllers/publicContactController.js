const PublicBoardContactMessage = require('../models/PublicBoardContactMessage');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');

function isValidEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

const MAX_SUBJECT = 200;
const MAX_MESSAGE = 8000;

/** Message public (sans compte) adressé au bureau / direction. */
const createBoardContactMessage = asyncHandler(async (req, res) => {
  const fullName = String(req.body?.fullName ?? '').trim();
  const email = String(req.body?.email ?? '')
    .trim()
    .toLowerCase();
  const phone = String(req.body?.phone ?? '').trim();
  let subject = String(req.body?.subject ?? '').trim();
  const message = String(req.body?.message ?? '').trim();

  if (fullName.length < 2) {
    throw new HttpError(400, 'Nom et prénom requis.');
  }
  if (!email || !isValidEmail(email)) {
    throw new HttpError(400, 'Adresse e-mail invalide.');
  }
  if (phone.length > 40) {
    throw new HttpError(400, 'Téléphone trop long.');
  }
  if (!subject) {
    subject = 'Message au bureau';
  }
  if (subject.length > MAX_SUBJECT) {
    throw new HttpError(400, `Objet trop long (${MAX_SUBJECT} caractères max).`);
  }
  if (message.length < 10) {
    throw new HttpError(400, 'Votre message est trop court.');
  }
  if (message.length > MAX_MESSAGE) {
    throw new HttpError(400, `Message trop long (${MAX_MESSAGE} caractères max).`);
  }

  const doc = await PublicBoardContactMessage.create({
    fullName,
    email,
    phone,
    subject,
    message,
  });

  res.status(201).json({ ok: true, id: doc.id });
});

module.exports = { createBoardContactMessage };
