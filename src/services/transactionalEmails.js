const { sendTransactionalMail } = require('./emailService');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BRAND = 'CRT — Radès / Ben Arous';

/**
 * @param {{ to: string, fullName: string, email: string, plainPassword: string }} p
 */
async function sendVolunteerWelcomeEmail(p) {
  const { to, fullName, email, plainPassword } = p;
  const html = `
  <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:560px;line-height:1.5;color:#1a1a1a">
    <p style="margin:0 0 12px;font-weight:700">${esc(BRAND)}</p>
    <p>Bonjour ${esc(fullName)},</p>
    <p>Un compte bénévole a été créé pour vous sur l’application mobile interne.</p>
    <ul style="padding-left:20px">
      <li><strong>Identifiant (e-mail)</strong> : ${esc(email)}</li>
      <li><strong>Mot de passe provisoire</strong> : <code style="background:#f4f4f5;padding:2px 6px;border-radius:4px">${esc(plainPassword)}</code></li>
    </ul>
    <p>À la première connexion, vous devrez choisir un nouveau mot de passe personnel.</p>
    <p style="color:#666;font-size:13px;margin-top:24px">Message automatique — ne pas répondre à cet e-mail.</p>
  </div>`;
  const text = [
    `${BRAND}`,
    `Bonjour ${fullName},`,
    `Identifiant : ${email}`,
    `Mot de passe provisoire : ${plainPassword}`,
    `À la première connexion, vous devrez choisir un nouveau mot de passe.`,
  ].join('\n');
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Votre accès bénévole`,
    html,
    text,
  });
}

/**
 * @param {{ to: string, fullName: string, email: string, token: string }} p
 */
async function sendPasswordResetEmail(p) {
  const { to, fullName, email, token } = p;
  const deepBase = (process.env.PASSWORD_RESET_DEEP_LINK_BASE || '').trim().replace(/\/$/, '');
  const deepLink = deepBase
    ? `${deepBase}?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`
    : '';
  const html = `
  <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:560px;line-height:1.5;color:#1a1a1a">
    <p style="margin:0 0 12px;font-weight:700">${esc(BRAND)}</p>
    <p>Bonjour ${esc(fullName)},</p>
    <p>Vous avez demandé la réinitialisation du mot de passe de votre compte.</p>
    ${
      deepLink
        ? `<p><a href="${esc(deepLink)}" style="color:#b91c1c;font-weight:600">Ouvrir l’application pour choisir un nouveau mot de passe</a></p>`
        : ''
    }
    <p><strong>Code de réinitialisation</strong> (valide 1 h) :</p>
    <p style="font-size:18px;letter-spacing:2px;font-family:ui-monospace,monospace;background:#f4f4f5;padding:12px 16px;border-radius:8px;word-break:break-all">${esc(token)}</p>
    <p>Dans l’application : écran <em>Mot de passe oublié</em> → saisir ce code avec votre e-mail et votre nouveau mot de passe.</p>
    <p style="color:#666;font-size:13px;margin-top:24px">Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p>
  </div>`;
  const text = [
    `${BRAND}`,
    `Bonjour ${fullName},`,
    `Code de réinitialisation (1 h) : ${token}`,
    deepLink ? `Lien : ${deepLink}` : '',
    `Compte : ${email}`,
  ]
    .filter(Boolean)
    .join('\n');
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Réinitialisation du mot de passe`,
    html,
    text,
  });
}

/**
 * E-mail au civil lorsqu’un bénévole le parraine (demande créée, en attente du bureau).
 * @param {{ to: string, inviteeName: string, sponsorFullName: string }} p
 */
async function sendReferralInvitationEmail(p) {
  const { to, inviteeName, sponsorFullName } = p;
  const sponsor = sponsorFullName?.trim() || 'Un bénévole du CRT';
  const html = `
  <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:560px;line-height:1.5;color:#1a1a1a">
    <p style="margin:0 0 12px;font-weight:700">${esc(BRAND)}</p>
    <p>Bonjour ${esc(inviteeName)},</p>
    <p><strong>${esc(sponsor)}</strong>, bénévole au sein de notre équipe, vous a indiqué comme personne intéressée pour nous rejoindre et participer à nos actions.</p>
    <p>Nous avons bien enregistré cette recommandation. Le bureau du Croissant Rouge Comitè Local de Radès vous contactera <strong>bientôt</strong> pour la suite (inscription, disponibilités, etc.).</p>
    <p style="color:#666;font-size:13px;margin-top:24px">Message automatique — ne pas répondre à cet e-mail. Pour toute question, contactez directement le Croissant Rouge Tunisien — comité local de Radès.</p>
  </div>`;
  const text = [
    `${BRAND}`,
    `Bonjour ${inviteeName},`,
    `${sponsor} vous a recommandé(e) auprès du CRT Radès / Ben Arous pour le bénévolat.`,
    `Nous avons bien reçu cette suggestion et vous contacterons prochainement.`,
  ].join('\n');
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Un bénévole vous a recommandé(e) — nous vous contacterons bientôt`,
    html,
    text,
  });
}

/**
 * @param {{ to: string, inviteeName: string }} p
 */
async function sendReferralAcceptedEmail(p) {
  const { to, inviteeName } = p;
  const html = `
  <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:560px;line-height:1.5;color:#1a1a1a">
    <p style="margin:0 0 12px;font-weight:700">${esc(BRAND)}</p>
    <p>Bonjour ${esc(inviteeName)},</p>
    <p>Votre demande de parrainage a été <strong>acceptée</strong> par le bureau.</p>
    <p>Pour finaliser votre inscription en tant que bénévole, utilisez la <strong>même adresse e-mail</strong> que celle de cette invitation lors de votre inscription sur l’application, puis contactez le bureau si besoin.</p>
    <p style="color:#666;font-size:13px;margin-top:24px">Message automatique — ne pas répondre à cet e-mail.</p>
  </div>`;
  const text = `${BRAND}\nBonjour ${inviteeName},\nVotre demande de parrainage a été acceptée.\nUtilisez la même adresse e-mail pour vous inscrire sur l’application.`;
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Parrainage accepté`,
    html,
    text,
  });
}

/**
 * @param {{ to: string, fullName: string }} p
 */
async function sendCertificateReadyEmail(p) {
  const { to, fullName } = p;
  const html = `
  <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:560px;line-height:1.5;color:#1a1a1a">
    <p style="margin:0 0 12px;font-weight:700">${esc(BRAND)}</p>
    <p>Bonjour ${esc(fullName)},</p>
    <p>Votre <strong>certificat de bénévolat</strong> est prêt : vous pouvez le télécharger depuis l’application (section Plateforme → Certificats).</p>
    <p style="color:#666;font-size:13px;margin-top:24px">Message automatique — ne pas répondre à cet e-mail.</p>
  </div>`;
  const text = `${BRAND}\nBonjour ${fullName},\nVotre certificat de bénévolat est disponible dans l’application (Plateforme → Certificats).`;
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Certificat disponible`,
    html,
    text,
  });
}

module.exports = {
  sendVolunteerWelcomeEmail,
  sendPasswordResetEmail,
  sendReferralInvitationEmail,
  sendReferralAcceptedEmail,
  sendCertificateReadyEmail,
};
