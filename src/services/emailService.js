const nodemailer = require('nodemailer');
const { logger } = require('../logger');

function getTransport() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS ?? '';
  if (!host || !user) {
    return null;
  }
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

/**
 * E-mails avec destinataires implicites (ex. rapport mensuel → REPORT_EMAIL_TO).
 * @param {{ subject: string, html: string, to?: string[] }} opts
 */
async function sendMail(opts) {
  const transport = getTransport();
  if (!transport) {
    logger.warn('[email] SMTP non configuré — message non envoyé.');
    return { skipped: true };
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const defaultTo = (process.env.REPORT_EMAIL_TO || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const to = opts.to?.length ? opts.to : defaultTo;
  if (!to.length) {
    logger.warn('[email] Aucun destinataire REPORT_EMAIL_TO.');
    return { skipped: true };
  }
  await transport.sendMail({
    from,
    to,
    subject: opts.subject,
    html: opts.html,
  });
  return { sent: true };
}

/**
 * E-mail transactionnel (bénévole, réinitialisation, etc.) — destinataires explicites.
 * @param {{ to: string|string[], subject: string, html: string, text?: string }} opts
 */
async function sendTransactionalMail(opts) {
  const transport = getTransport();
  if (!transport) {
    logger.warn('[email] SMTP non configuré — e-mail transactionnel non envoyé.');
    return { skipped: true, reason: 'no_smtp' };
  }
  const list = Array.isArray(opts.to) ? opts.to : [opts.to];
  const to = list.map((s) => String(s).trim()).filter(Boolean);
  if (!to.length) {
    return { skipped: true, reason: 'no_recipient' };
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await transport.sendMail({
    from,
    to: to.join(', '),
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
  });
  return { sent: true };
}

module.exports = { sendMail, sendTransactionalMail, getTransport };
