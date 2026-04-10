const nodemailer = require('nodemailer');

function getTransport() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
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
 * @param {{ subject: string, html: string, to?: string[] }} opts
 */
async function sendMail(opts) {
  const transport = getTransport();
  if (!transport) {
    console.warn('[email] SMTP non configuré — message non envoyé.');
    return { skipped: true };
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const defaultTo = (process.env.REPORT_EMAIL_TO || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const to = opts.to?.length ? opts.to : defaultTo;
  if (!to.length) {
    console.warn('[email] Aucun destinataire REPORT_EMAIL_TO.');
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

module.exports = { sendMail, getTransport };
