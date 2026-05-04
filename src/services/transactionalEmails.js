const { sendTransactionalMail } = require('./emailService');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BRAND = 'CRT — Radès / Ben Arous';

const PRIMARY = '#780000';
const PRIMARY_ACCENT = '#C1121F';
const PAGE_BG = '#EEF0F4';
const TEXT = '#111827';
const MUTED = '#6B7280';

/**
 * Mise en page transactionnelle (fond gris, carte blanche, bandeau bordeaux).
 * Structure en table pour une meilleure compatibilité clients mail.
 * @param {{ headline: string, bodyHtml: string, footerNote?: string, preheader?: string }} opts
 */
function layoutTransactionalEmail(opts) {
  const footer = opts.footerNote ?? 'Message automatique — ne pas répondre à cet e-mail.';
  const pre = opts.preheader
    ? `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(
        opts.preheader,
      )}</div>`
    : '';
  return `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(opts.headline)}</title>
</head>
<body style="margin:0;padding:0;background-color:${PAGE_BG};">
${pre}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${PAGE_BG};">
  <tr>
    <td align="center" style="padding:28px 14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #E2E8F0;">
        <tr>
          <td style="background:${PRIMARY};padding:22px 26px;">
            <p style="margin:0;font-size:21px;font-weight:800;color:#ffffff;line-height:1.25;letter-spacing:-0.02em;">${esc(
              opts.headline,
            )}</p>
            <p style="margin:10px 0 0;font-size:13px;font-weight:600;color:rgba(255,255,255,0.9);">${esc(BRAND)}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 26px 10px;color:${TEXT};font-size:16px;line-height:1.65;">
            ${opts.bodyHtml}
          </td>
        </tr>
        <tr>
          <td style="padding:6px 26px 26px;">
            <div style="height:1px;background:#E5E7EB;line-height:1px;font-size:1px;">&nbsp;</div>
            <p style="margin:16px 0 0;font-size:12px;line-height:1.55;color:${MUTED};">${esc(footer)}</p>
          </td>
        </tr>
      </table>
      <p style="margin:14px 0 0;font-size:11px;color:#9CA3AF;max-width:560px;">Croissant Rouge Tunisien — comité local</p>
    </td>
  </tr>
</table>
</body>
</html>`;
}

/** Encadré d’information (message clé). */
function emailCallout(htmlInner) {
  return `<div style="background:#FEF2F2;border-left:4px solid ${PRIMARY_ACCENT};padding:16px 18px;border-radius:0 10px 10px 0;margin:22px 0;">
    <div style="margin:0;font-size:15px;color:#450a0a;line-height:1.55;">${htmlInner}</div>
  </div>`;
}

/**
 * @param {{ to: string, fullName: string, email: string, plainPassword: string }} p
 */
async function sendVolunteerWelcomeEmail(p) {
  const { to, fullName, email, plainPassword } = p;
  const bodyHtml = `
    <p style="margin:0 0 16px;">Bonjour ${esc(fullName)},</p>
    <p style="margin:0 0 16px;">Un compte bénévole a été créé pour vous sur l’application mobile interne.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;margin:0 0 18px;">
      <tr><td style="padding:16px 18px;">
        <p style="margin:0 0 10px;font-size:14px;"><strong>Identifiant (e-mail)</strong><br><span style="color:${TEXT};">${esc(email)}</span></p>
        <p style="margin:0;font-size:14px;"><strong>Mot de passe provisoire</strong><br>
        <code style="display:inline-block;margin-top:6px;background:#EEF2FF;color:#3730A3;padding:6px 10px;border-radius:6px;font-size:15px;font-weight:700;letter-spacing:0.04em;">${esc(
          plainPassword,
        )}</code></p>
      </td></tr>
    </table>
    <p style="margin:0;">À la première connexion, vous devrez choisir un nouveau mot de passe personnel.</p>`;
  const html = layoutTransactionalEmail({
    headline: 'Votre accès bénévole',
    preheader: 'Vos identifiants pour l’application CRT Radès.',
    bodyHtml,
  });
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
  const linkBlock = deepLink
    ? `<p style="margin:0 0 18px;"><a href="${esc(deepLink)}" style="display:inline-block;background:${PRIMARY_ACCENT};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:10px;">Ouvrir l’application</a></p>
       <p style="margin:0 0 18px;font-size:14px;color:${MUTED};">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><span style="word-break:break-all;color:${TEXT};">${esc(deepLink)}</span></p>`
    : '';
  const bodyHtml = `
    <p style="margin:0 0 16px;">Bonjour ${esc(fullName)},</p>
    <p style="margin:0 0 16px;">Vous avez demandé la <strong>réinitialisation</strong> du mot de passe de votre compte.</p>
    ${linkBlock}
    <p style="margin:0 0 8px;font-size:14px;font-weight:600;">Code (valide 1 h)</p>
    <p style="margin:0 0 18px;font-size:20px;letter-spacing:3px;font-family:ui-monospace,SFMono-Regular,monospace;background:#F1F5F9;padding:14px 18px;border-radius:10px;border:1px dashed #CBD5E1;word-break:break-all;color:${TEXT};">${esc(
      token,
    )}</p>
    <p style="margin:0;font-size:15px;">Dans l’application : <em>Mot de passe oublié</em> → saisir ce code avec votre e-mail et votre nouveau mot de passe.</p>`;
  const html = layoutTransactionalEmail({
    headline: 'Réinitialisation du mot de passe',
    preheader: 'Code et lien pour choisir un nouveau mot de passe.',
    bodyHtml,
    footerNote: 'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.',
  });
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
  const bodyHtml = `
    <p style="margin:0 0 16px;">Bonjour ${esc(inviteeName)},</p>
    <p style="margin:0 0 16px;"><strong>${esc(sponsor)}</strong>, bénévole au sein de notre équipe, vous a indiqué comme personne intéressée pour nous rejoindre et participer à nos actions.</p>
    ${emailCallout(
      `<p style="margin:0;">Nous avons bien enregistré cette recommandation. Le bureau vous contactera <strong>bientôt</strong> pour la suite (inscription, disponibilités, etc.).</p>`,
    )}
    <p style="margin:0;font-size:15px;">Merci pour votre intérêt pour le Croissant Rouge Tunisien — comité local de Radès.</p>`;
  const html = layoutTransactionalEmail({
    headline: 'Une recommandation pour vous',
    preheader: 'Le CRT Radès a bien reçu votre recommandation bénévole.',
    bodyHtml,
    footerNote:
      'Message automatique — ne pas répondre à cet e-mail. Pour toute question, contactez le Croissant Rouge Tunisien — comité local de Radès.',
  });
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
  const bodyHtml = `
    <p style="margin:0 0 16px;">Bonjour ${esc(inviteeName)},</p>
    <p style="margin:0 0 16px;">Votre demande de parrainage a été <strong>acceptée</strong> par le bureau.</p>
    ${emailCallout(
      `<p style="margin:0;">Pour finaliser votre inscription en tant que bénévole, utilisez la <strong>même adresse e-mail</strong> que celle de cette invitation lors de votre inscription sur l’application.</p>`,
    )}
    <p style="margin:0;">Contactez le bureau si vous avez besoin d’aide.</p>`;
  const html = layoutTransactionalEmail({
    headline: 'Parrainage accepté',
    preheader: 'Prochaine étape : inscription sur l’application avec le même e-mail.',
    bodyHtml,
  });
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
  const bodyHtml = `
    <p style="margin:0 0 16px;">Bonjour ${esc(fullName)},</p>
    <p style="margin:0 0 16px;">Votre <strong>certificat de bénévolat</strong> est prêt.</p>
    ${emailCallout(
      `<p style="margin:0;">Téléchargez-le depuis l’application : <strong>Plateforme</strong> → <strong>Certificats</strong>.</p>`,
    )}`;
  const html = layoutTransactionalEmail({
    headline: 'Certificat disponible',
    preheader: 'Votre certificat de bénévolat est prêt à être téléchargé.',
    bodyHtml,
  });
  const text = `${BRAND}\nBonjour ${fullName},\nVotre certificat de bénévolat est disponible dans l’application (Plateforme → Certificats).`;
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Certificat disponible`,
    html,
    text,
  });
}

/**
 * Accusé de réception — candidature bénévole depuis l’espace public (sans compte).
 * @param {{ to: string, fullName: string, hasCv?: boolean }} p
 */
async function sendPublicVolunteerApplicationReceivedEmail(p) {
  const { to, fullName, hasCv } = p;
  const cvLine = hasCv
    ? '<strong>CV</strong> : nous avons bien reçu le fichier joint.'
    : '<strong>CV</strong> : aucun fichier joint — le bureau pourra vous le demander si besoin.';
  const bodyHtml = `
    <p style="margin:0 0 16px;">Bonjour ${esc(fullName)},</p>
    <p style="margin:0 0 16px;">Nous avons <strong>bien reçu votre candidature</strong> pour rejoindre nos bénévoles. Merci pour l’intérêt que vous portez au Croissant Rouge Tunisien — comité local de Radès.</p>
    <p style="margin:0 0 18px;font-size:15px;padding:12px 14px;background:#F8FAFC;border-radius:8px;border:1px solid #E2E8F0;">${cvLine}</p>
    ${emailCallout(
      `<p style="margin:0;">Le bureau étudiera votre dossier et vous <strong>recontactera</strong> à l’adresse e-mail indiquée dans le formulaire si une suite est donnée à votre demande.</p>`,
    )}
    <p style="margin:0;font-size:15px;">Encore merci pour votre confiance.</p>`;
  const html = layoutTransactionalEmail({
    headline: 'Candidature bien reçue',
    preheader: 'Le CRT Radès a bien enregistré votre candidature bénévole.',
    bodyHtml,
    footerNote:
      'Message automatique — ne pas répondre à cet e-mail. Pour nous écrire, utilisez le formulaire « Message au bureau » sur notre page publique ou les coordonnées communiquées par l’association.',
  });
  const text = [
    `${BRAND}`,
    `Bonjour ${fullName},`,
    `Nous avons bien reçu votre candidature pour le bénévolat au CRT — comité local de Radès.`,
    hasCv ? 'CV joint reçu.' : 'Aucun CV joint.',
    `Le bureau étudiera votre dossier et vous recontactera si une suite est donnée à votre demande.`,
  ].join('\n');
  return sendTransactionalMail({
    to,
    subject: `[${BRAND}] Candidature bénévole bien reçue`,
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
  sendPublicVolunteerApplicationReceivedEmail,
};
