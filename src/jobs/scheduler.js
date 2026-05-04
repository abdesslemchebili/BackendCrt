const cron = require('node-cron');
const { logger } = require('../logger');
const CampaignAction = require('../models/CampaignAction');
const Family = require('../models/Family');
const { sendMail } = require('../services/emailService');
const { runCampaignRetention } = require('../services/retentionService');
const { runDailyReminders } = require('../services/reminderService');

async function buildMonthlyReportHtml() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

  const campaigns = await CampaignAction.find({
    createdAt: { $gte: start, $lte: end },
  }).lean();

  const impact = campaigns.reduce(
    (acc, c) => {
      const g = c.impactTargets ?? {};
      const m = c.metrics ?? {};
      acc.familiesGoal += g.familiesGoal || 0;
      acc.packsGoal += g.packsGoal || 0;
      acc.familiesDone += m.deliveredFamiliesCount || 0;
      acc.packsDone += m.deliveredPacksCount || 0;
      return acc;
    },
    { familiesGoal: 0, packsGoal: 0, familiesDone: 0, packsDone: 0 },
  );

  const familyPending = await Family.countDocuments({ status: 'pending' });

  return `
  <h1>Rapport mensuel CRT (Radès / Ben Arous)</h1>
  <p>Période : ${start.toLocaleDateString('fr-FR')} — ${end.toLocaleDateString('fr-FR')}</p>
  <ul>
    <li>Campagnes (créées sur la période) : ${campaigns.length}</li>
    <li>Objectif familles (cumul objectifs) : ${impact.familiesGoal}</li>
    <li>Familles livrées (cumul réalisé) : ${impact.familiesDone}</li>
    <li>Objectif colis : ${impact.packsGoal}</li>
    <li>Colis livrés : ${impact.packsDone}</li>
    <li>Familles en attente de validation : ${familyPending}</li>
  </ul>
  <p><em>Message automatique — ${now.toISOString()}</em></p>
  `;
}

function startScheduler() {
  const enabled = process.env.ENABLE_SCHEDULER !== 'false';
  if (!enabled) {
    logger.info('[scheduler] Désactivé (ENABLE_SCHEDULER=false).');
    return;
  }

  const monthlyCron = process.env.REPORT_CRON || '0 8 1 * *';
  cron.schedule(monthlyCron, async () => {
    try {
      const html = await buildMonthlyReportHtml();
      await sendMail({
        subject: `[CRT Rades] Rapport mensuel ${new Date().toISOString().slice(0, 7)}`,
        html,
      });
    } catch (e) {
      logger.error({ err: e }, '[scheduler] Rapport mensuel');
    }
  });

  const retentionCron = process.env.RETENTION_CRON || '15 3 * * 0';
  cron.schedule(retentionCron, async () => {
    try {
      const r = await runCampaignRetention();
      if (r.archivedAndAnonymized > 0) {
        logger.info({ retention: r }, '[scheduler] Rétention campagnes');
      }
    } catch (e) {
      logger.error({ err: e }, '[scheduler] Rétention');
    }
  });

  /** Rappels : to-do bureau, campagnes à venir, file familles — `User.reminderPreferences` + inbox + push Expo. */
  const remindersCron = process.env.REMINDERS_CRON || '0 9 * * *';
  const remindersDisabled = process.env.REMINDERS_DISABLED === 'true';
  if (!remindersDisabled) {
    cron.schedule(remindersCron, async () => {
      try {
        const r = await runDailyReminders();
        if (r.sent > 0 || r.errors.length) {
          logger.info(
            { sent: r.sent, errors: r.errors.length, scanned: r.usersScanned },
            '[scheduler] Rappels quotidiens',
          );
        }
      } catch (e) {
        logger.error({ err: e }, '[scheduler] Rappels');
      }
    });
  }

  logger.info(
    `[scheduler] Cron actifs (rapport mensuel, rétention hebdo${remindersDisabled ? '' : ', rappels quotidiens'}).`,
  );
}

module.exports = { startScheduler, buildMonthlyReportHtml };
