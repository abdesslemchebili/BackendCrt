const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const {
  refreshLimiter,
  loginLimiter,
  authFlowLimiter,
  publicVolunteerApplyLimiter,
  publicBoardContactLimiter,
} = require('../middleware/loginRateLimit');
const { upload, uploadAvatar, uploadPublicCv } = require('../middleware/uploadLocal');
const authController = require('../controllers/authController');
const usersController = require('../controllers/usersController');
const familiesController = require('../controllers/familiesController');
const actionsController = require('../controllers/actionsController');
const demandsController = require('../controllers/demandsController');
const auditController = require('../controllers/auditController');
const attachmentsController = require('../controllers/attachmentsController');
const attendanceController = require('../controllers/attendanceController');
const dashboardController = require('../controllers/dashboardController');
const notificationsController = require('../controllers/notificationsController');
const notificationsInboxController = require('../controllers/notificationsInboxController');
const colisController = require('../controllers/colisController');
const platformModulesController = require('../controllers/platformModulesController');
const formationMultiplayerController = require('../controllers/formationMultiplayerController');
const stockController = require('../controllers/stockController');
const publicApplicationsController = require('../controllers/publicApplicationsController');
const publicContactController = require('../controllers/publicContactController');
const bureauInboxController = require('../controllers/bureauInboxController');
const { optionalAuth } = require('../middleware/optionalAuth');

const router = express.Router();

router.post('/auth/login', loginLimiter, authController.login);
router.post('/auth/refresh', refreshLimiter, authController.refresh);
router.post('/auth/forgot-password', authFlowLimiter, authController.forgotPassword);
router.post('/auth/reset-password', authFlowLimiter, authController.resetPassword);

/** Public colis lookup by opaque token (QR). Optional Bearer → fuller payload if authorized. */
router.get('/public/colis/:token', optionalAuth, colisController.publicGetByToken);
/** Campagnes terminées publiées volontairement (aucune donnée nominative ni périmètre interne). */
router.get('/public/showcase/campaigns', actionsController.listPublicShowcase);
router.get('/public/showcase/campaigns/:id', actionsController.getPublicShowcaseById);
router.post(
  '/public/volunteer-applications',
  publicVolunteerApplyLimiter,
  uploadPublicCv.single('cv'),
  publicApplicationsController.createVolunteerApplication,
);
router.post(
  '/public/board-contact',
  publicBoardContactLimiter,
  publicContactController.createBoardContactMessage,
);

router.use('/auth', requireAuth);
router.get('/auth/me', authController.me);
router.post('/auth/internal-regulation-signature', authController.signInternalRegulation);
router.get('/auth/certification-alerts', usersController.certificationAlerts);
router.post('/auth/password/first-login', authController.firstLoginPassword);
router.get('/auth/presence-qr', authController.presenceQr);
router.post('/auth/push-token', authController.registerPushToken);

router.get('/notifications/inbox', requireAuth, notificationsInboxController.list);
router.post('/notifications/inbox/read-all', requireAuth, notificationsInboxController.markAllRead);
router.patch('/notifications/inbox/:id/read', requireAuth, notificationsInboxController.markOneRead);
router.post(
  '/notifications/broadcast',
  requireAuth,
  notificationsController.broadcastToAllUsers,
);

router.get('/users', requireAuth, requirePermission('canViewVolunteers'), usersController.list);
router.post(
  '/users',
  requireAuth,
  requirePermission('canManageVolunteerAccounts'),
  usersController.createVolunteer,
);
router.patch('/users/:id/role', requireAuth, requirePermission('canManageVolunteerAccounts'), usersController.updateRole);
router.patch(
  '/users/:id/archive',
  requireAuth,
  requirePermission('canManageVolunteerAccounts'),
  usersController.setArchived,
);
router.get('/users/:id/carte-benevole', requireAuth, usersController.downloadBadgePdf);
router.post('/users/:id/carte-benevole/audit', requireAuth, usersController.logBadgeExportAudit);
router.get('/users/:id/resume', requireAuth, usersController.getVolunteerResume);
router.get('/users/:id/avatar', requireAuth, usersController.getAvatar);
router.post('/users/:id/avatar', requireAuth, uploadAvatar.single('file'), usersController.uploadAvatar);
router.delete('/users/:id/avatar', requireAuth, usersController.deleteAvatar);
router.patch('/users/:id', requireAuth, usersController.updateProfile);
router.patch(
  '/users/:id/family-directory-access',
  requireAuth,
  usersController.patchFamilyDirectoryAccess,
);
router.patch(
  '/users/:id/volunteer-confirmation',
  requireAuth,
  requirePermission('canManageVolunteerAccounts'),
  usersController.patchVolunteerConfirmation,
);

router.get('/audit/logs', requireAuth, auditController.list);
router.get('/audit/export.csv', requireAuth, auditController.exportCsv);

router.get('/dashboard/summary', requireAuth, dashboardController.summary);
router.get('/dashboard/export.xlsx', requireAuth, dashboardController.exportExcel);
router.get('/dashboard/export.pdf', requireAuth, dashboardController.exportPdf);

router.get('/attachments', requireAuth, attachmentsController.listByEntity);
router.post('/attachments', requireAuth, upload.single('file'), attachmentsController.uploadFile);
router.get('/attachments/:id/file', requireAuth, attachmentsController.download);

router.get('/families', requireAuth, requirePermission('canAccessFamilyDirectory'), familiesController.list);
router.post('/families', requireAuth, requirePermission('canCreateFamily'), familiesController.create);
/** Route plus spécifique avant `/families/:id` pour éviter que `id` absorbe `…/status`. */
router.patch(
  '/families/:id/status',
  requireAuth,
  requirePermission('canValidateFamily'),
  familiesController.updateStatus,
);
router.patch(
  '/families/:id',
  requireAuth,
  requirePermission('canEditFamily'),
  familiesController.update,
);

router.get('/actions', requireAuth, actionsController.list);
/** Créneaux présence : avant les routes colis pour éviter tout ambiguïté de matching. */
router.get('/actions/:id/attendance', requireAuth, attendanceController.listAttendance);
router.put('/actions/:id/attendance/schedule', requireAuth, attendanceController.putAttendanceSchedule);
router.post('/actions/:id/attendance/schedule', requireAuth, attendanceController.putAttendanceSchedule);
router.post('/actions/:id/attendance/scan', requireAuth, attendanceController.scanQr);
router.post('/actions/:id/attendance/manual', requireAuth, attendanceController.manualMark);
router.get(
  '/actions/:actionId/colis/export-tags.pdf',
  requireAuth,
  colisController.exportTagsPdf,
);
router.get('/actions/:actionId/colis', requireAuth, colisController.list);
router.post('/actions/:actionId/colis', requireAuth, colisController.create);
router.get(
  '/actions/:actionId/colis/:colisId/qr.png',
  requireAuth,
  colisController.exportQrPng,
);
router.get('/actions/:actionId/colis/:colisId', requireAuth, colisController.getById);
router.patch('/actions/:actionId/colis/:colisId', requireAuth, colisController.patch);
router.post(
  '/actions/:actionId/colis/:colisId/approve-pending',
  requireAuth,
  colisController.approvePending,
);
router.post(
  '/actions/:actionId/colis/:colisId/reject-pending',
  requireAuth,
  colisController.rejectPending,
);
router.post(
  '/actions/:actionId/colis/:colisId/assign-family',
  requireAuth,
  colisController.assignFamily,
);
router.post('/actions/:actionId/colis/:colisId/deliver', requireAuth, colisController.deliver);
router.post('/colis/deliver-token/:token', requireAuth, colisController.deliverByToken);

router.put('/actions/:id/checklist', requireAuth, actionsController.putChecklist);
router.patch('/actions/:id/metrics', requireAuth, actionsController.patchMetrics);
router.patch(
  '/actions/:id/public-showcase',
  requireAuth,
  requirePermission('canChangeCampaignStatus'),
  actionsController.patchPublicShowcase,
);
router.get('/actions/:id', requireAuth, actionsController.getById);
router.post('/actions', requireAuth, requirePermission('canCreateDirectAction'), actionsController.create);
router.patch(
  '/actions/:id/status',
  requireAuth,
  requirePermission('canChangeCampaignStatus'),
  actionsController.updateStatus,
);
router.patch(
  '/actions/:id/responsible',
  requireAuth,
  requirePermission('canAssignActionResponsible'),
  actionsController.assignResponsible,
);
router.post(
  '/actions/:id/beneficiary-families',
  requireAuth,
  requirePermission('canModerateAction'),
  actionsController.linkFamily,
);
router.delete(
  '/actions/:id/beneficiary-families/:familyId',
  requireAuth,
  requirePermission('canModerateAction'),
  actionsController.unlinkFamily,
);
router.post(
  '/actions/:id/participants',
  requireAuth,
  requirePermission('canManageVolunteers'),
  actionsController.linkVolunteer,
);
router.delete(
  '/actions/:id/participants/:userId',
  requireAuth,
  requirePermission('canManageVolunteers'),
  actionsController.unlinkVolunteer,
);
router.put(
  '/actions/:id/beneficiary-families',
  requireAuth,
  requirePermission('canModerateAction'),
  actionsController.setBeneficiaries,
);
router.put(
  '/actions/:id/participants',
  requireAuth,
  requirePermission('canManageVolunteers'),
  actionsController.setParticipants,
);
router.put('/actions/:id/rapport-activite', requireAuth, actionsController.saveRapportActivite);
router.put(
  '/actions/:id/rapports-section-direction',
  requireAuth,
  actionsController.saveRapportsSectionDirection,
);
router.patch('/actions/:id/rsvp', requireAuth, actionsController.patchMyRsvp);
router.get('/actions/:id/rsvp-summary', requireAuth, actionsController.getRsvpSummary);
router.post(
  '/actions/:id/notify-participants',
  requireAuth,
  actionsController.manualNotifyParticipants,
);

router.get('/action-demands', requireAuth, demandsController.list);
router.post(
  '/action-demands',
  requireAuth,
  requirePermission('canCreateActionDemand'),
  demandsController.create,
);
router.patch(
  '/action-demands/:id/status',
  requireAuth,
  requirePermission('canApproveDemand'),
  demandsController.updateStatus,
);
router.post(
  '/action-demands/:id/approve-assign',
  requireAuth,
  requirePermission('canApproveDemand'),
  demandsController.approveAndAssign,
);

/** Modules plateforme (signalisation, parrainage, calendrier, etc.) */
router.get('/platform/signals', requireAuth, platformModulesController.listSignals);
router.post('/platform/signals', requireAuth, upload.single('file'), platformModulesController.createSignal);
router.patch('/platform/signals/:id', requireAuth, platformModulesController.patchSignal);

router.get('/platform/internal-remarks', requireAuth, platformModulesController.listInternalRemarks);
router.post('/platform/internal-remarks', requireAuth, platformModulesController.createInternalRemark);
router.post('/platform/internal-remarks/:id/comments', requireAuth, platformModulesController.commentInternalRemark);
router.patch('/platform/internal-remarks/:id', requireAuth, platformModulesController.patchInternalRemark);

router.get('/platform/my-absences', requireAuth, platformModulesController.listMyAbsences);
router.post('/platform/my-absences', requireAuth, platformModulesController.createAbsence);
router.delete('/platform/my-absences/:id', requireAuth, platformModulesController.deleteAbsence);
router.get('/platform/team-absences', requireAuth, platformModulesController.listTeamAbsences);

router.get('/platform/leaderboard', requireAuth, platformModulesController.leaderboard);
router.patch('/platform/users/:userId/gamification', requireAuth, platformModulesController.patchUserGamification);
router.post('/platform/formation-reward', requireAuth, platformModulesController.claimFormationReward);

router.get('/platform/partners', requireAuth, platformModulesController.listPartners);
router.post('/platform/partners', requireAuth, platformModulesController.createPartner);
router.patch('/platform/partners/:id', requireAuth, platformModulesController.patchPartner);

router.get('/platform/referrals', requireAuth, platformModulesController.listReferrals);
router.post('/platform/referrals', requireAuth, platformModulesController.createReferral);
router.patch('/platform/referrals/:id', requireAuth, platformModulesController.patchReferral);

router.get('/platform/bureau-todos', requireAuth, platformModulesController.listBureauTodos);
router.post('/platform/bureau-todos', requireAuth, platformModulesController.createBureauTodo);
router.patch('/platform/bureau-todos/:id', requireAuth, platformModulesController.patchBureauTodo);
router.delete('/platform/bureau-todos/:id', requireAuth, platformModulesController.deleteBureauTodo);

router.get(
  '/platform/bureau-inbox/summary',
  requireAuth,
  requirePermission('canAccessBureauInbox'),
  bureauInboxController.summary,
);
router.get(
  '/platform/bureau-inbox/volunteer-applications',
  requireAuth,
  requirePermission('canAccessBureauInbox'),
  bureauInboxController.listVolunteerApplications,
);
router.get(
  '/platform/bureau-inbox/board-messages',
  requireAuth,
  requirePermission('canAccessBureauInbox'),
  bureauInboxController.listBoardMessages,
);
router.patch(
  '/platform/bureau-inbox/volunteer-applications/:id',
  requireAuth,
  requirePermission('canAccessBureauInbox'),
  bureauInboxController.patchVolunteerApplication,
);
router.patch(
  '/platform/bureau-inbox/board-messages/:id',
  requireAuth,
  requirePermission('canAccessBureauInbox'),
  bureauInboxController.patchBoardMessage,
);
router.get(
  '/platform/bureau-inbox/volunteer-applications/:id/cv',
  requireAuth,
  requirePermission('canAccessBureauInbox'),
  bureauInboxController.downloadVolunteerCv,
);

router.get('/platform/action-calendar', requireAuth, platformModulesController.actionCalendar);

router.get('/platform/certificates', requireAuth, platformModulesController.listCertificateRequests);
router.post('/platform/certificates/request', requireAuth, platformModulesController.requestCertificate);
router.post('/platform/certificates/:id/validate', requireAuth, platformModulesController.validateCertificate);
router.get('/platform/certificates/:id/pdf', requireAuth, platformModulesController.downloadCertificatePdf);

router.patch('/platform/me/reminder-preferences', requireAuth, platformModulesController.patchReminderPreferences);

router.get('/platform/faq', requireAuth, platformModulesController.listFaq);
router.post('/platform/faq', requireAuth, platformModulesController.createFaq);
router.patch('/platform/faq/:id', requireAuth, platformModulesController.patchFaq);
router.delete('/platform/faq/:id', requireAuth, platformModulesController.deleteFaq);

router.get('/platform/internal-documents', requireAuth, platformModulesController.listInternalDocuments);
router.post('/platform/internal-documents', requireAuth, platformModulesController.createInternalDocument);

router.get('/platform/news', requireAuth, platformModulesController.listNews);
router.post('/platform/news', requireAuth, platformModulesController.createNews);
router.patch('/platform/news/:id', requireAuth, platformModulesController.patchNews);
router.delete('/platform/news/:id', requireAuth, platformModulesController.deleteNews);

router.get('/platform/campaign-evaluations', requireAuth, platformModulesController.listEvaluations);
router.post('/platform/campaign-evaluations', requireAuth, platformModulesController.createEvaluation);

/** Quiz multijoueur formation (salles en mémoire — sondage GET). */
router.post('/formation/multiplayer/rooms', requireAuth, formationMultiplayerController.createRoom);
router.post('/formation/multiplayer/rooms/:code/join', requireAuth, formationMultiplayerController.joinRoom);
router.patch('/formation/multiplayer/rooms/:code/ready', requireAuth, formationMultiplayerController.setReady);
router.post('/formation/multiplayer/rooms/:code/start', requireAuth, formationMultiplayerController.startGame);
router.get('/formation/multiplayer/rooms/:code', requireAuth, formationMultiplayerController.getRoom);
router.post('/formation/multiplayer/rooms/:code/answer', requireAuth, formationMultiplayerController.submitAnswer);
router.post('/formation/multiplayer/rooms/:code/advance', requireAuth, formationMultiplayerController.advanceReveal);

/** Inventaire / entrepôts (aligné app « Gestion de stock ») */
router.get(
  '/stock/warehouses',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.listWarehouses,
);
router.post(
  '/stock/warehouses',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.createWarehouse,
);
router.get(
  '/stock/warehouses/:id',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.getWarehouse,
);
router.patch(
  '/stock/warehouses/:id',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.patchWarehouse,
);
router.delete(
  '/stock/warehouses/:id',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.deleteWarehouse,
);
router.get(
  '/stock/warehouses/:id/items',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.listItems,
);
router.post(
  '/stock/warehouses/:id/items',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.addItem,
);
router.get(
  '/stock/warehouses/:id/movements',
  requireAuth,
  requirePermission('canAccessStockManagement'),
  stockController.listMovements,
);

module.exports = router;
