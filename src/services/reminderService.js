const User = require('../models/User');
const CampaignAction = require('../models/CampaignAction');
const Family = require('../models/Family');
const BureauTodo = require('../models/BureauTodo');
const { ROLES } = require('../constants/roles');
const { getRolePermissions } = require('../constants/roles');
const { sendPushToUserIds } = require('./pushService');
const { isFamilyDirectoryDelegationActive } = require('./effectivePermissions');

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(isoDateStr, days) {
  const d = new Date(`${isoDateStr}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isBureauMember(role) {
  return role && role !== ROLES.VOLONTAIRE_ACTIF;
}

/**
 * Campagnes actives avec au moins une date dans la fenêtre [today, +2 j] ou en cours aujourd’hui.
 */
function collectSoonCampaignLines(activeCampaigns, userId, today, horizon) {
  const soon = [];
  for (const a of activeCampaigns) {
    const parts = a.participantVolunteerIds ?? [];
    if (!parts.includes(userId)) continue;
    const sd = a.logistics?.startDate;
    const ed = a.logistics?.endDate || sd;
    if (typeof sd !== 'string' || sd.length < 10) continue;
    if ((sd >= today && sd <= horizon) || (ed >= today && ed <= horizon) || (sd <= today && ed >= today)) {
      soon.push({ title: a.title, start: sd });
    }
  }
  return soon;
}

/**
 * Rappels quotidiens : une notification regroupée (push + inbox).
 * Préférences : tant que l’écran app « Rappels » est masqué, tout le digest applicable est envoyé
 * (ignore `User.reminderPreferences` pour éviter des silences involontaires).
 */
const REMINDER_PREFS_RESPECTED = false;

async function runDailyReminders() {
  const users = await User.find({ archived: false })
    .select('fullName role isAdmin reminderPreferences familyDirectoryAccessExpiresAt')
    .lean();

  const today = todayIso();
  const horizon = addDaysIso(today, 2);

  const [pendingFamiliesCount, activeCampaigns, assignedAgg, unassignedCount] = await Promise.all([
    Family.countDocuments({ status: 'pending' }),
    CampaignAction.find({ status: 'active' }).select('title logistics participantVolunteerIds').lean(),
    BureauTodo.aggregate([
      { $match: { status: { $in: ['ouvert', 'en_cours'] }, assigneeUserId: { $nin: [null, ''] } } },
      { $group: { _id: '$assigneeUserId', n: { $sum: 1 } } },
    ]),
    BureauTodo.countDocuments({
      $or: [{ assigneeUserId: null }, { assigneeUserId: '' }],
      status: { $in: ['ouvert', 'en_cours'] },
    }),
  ]);

  const assignedByUserId = Object.fromEntries((assignedAgg || []).map((row) => [String(row._id), row.n ?? 0]));

  let sent = 0;
  const errors = [];

  const prefs = (u) =>
    REMINDER_PREFS_RESPECTED
      ? {
          tasks: u.reminderPreferences?.tasks !== false,
          appointments: u.reminderPreferences?.appointments !== false,
          familyVisits: u.reminderPreferences?.familyVisits !== false,
        }
      : { tasks: true, appointments: true, familyVisits: true };

  for (const u of users) {
    const uid = u._id.toString();
    const p = prefs(u);
    const lines = [];

    try {
      if (p.tasks && isBureauMember(u.role)) {
        const assigned = assignedByUserId[uid] ?? 0;
        if (assigned > 0) {
          lines.push(`To-do bureau : ${assigned} tâche(s) assignées à vous.`);
        }
        if (unassigned > 0 && getRolePermissions(u.role).canManageBureauTodos) {
          lines.push(`To-do interne : ${unassigned} tâche(s) sans assignation.`);
        }
      }

      if (p.appointments) {
        const soon = collectSoonCampaignLines(activeCampaigns, uid, today, horizon);
        if (soon.length) {
          const bit = soon
            .slice(0, 2)
            .map((x) => `« ${x.title} » (${x.start})`)
            .join(' ; ');
          lines.push(`Campagnes : ${bit}${soon.length > 2 ? ` (+${soon.length - 2})` : ''}`);
        }
      }

      if (p.familyVisits && pendingFamiliesCount > 0) {
        const perms = getRolePermissions(u.role);
        const delegated = isFamilyDirectoryDelegationActive(u);
        const canSee =
          u.isAdmin ||
          perms.canValidateFamily ||
          perms.canAccessFamilyDirectory ||
          delegated;
        if (canSee) {
          lines.push(`Familles : ${pendingFamiliesCount} fiche(s) en attente de validation.`);
        }
      }

      if (!lines.length) continue;

      const body = lines.join(' ');
      const r = await sendPushToUserIds([uid], {
        title: 'Rappels CRT',
        body: body.slice(0, 360),
        data: { type: 'reminder_daily_digest' },
      });
      sent += r.sent;
      errors.push(...(r.errors || []));
    } catch (e) {
      errors.push(`${uid}: ${e?.message ?? e}`);
    }
  }

  return { sent, errors, usersScanned: users.length, pendingFamiliesCount };
}

module.exports = { runDailyReminders };
