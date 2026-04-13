const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { loginLimiter } = require('../middleware/loginRateLimit');
const { upload, uploadAvatar } = require('../middleware/uploadLocal');
const authController = require('../controllers/authController');
const usersController = require('../controllers/usersController');
const familiesController = require('../controllers/familiesController');
const actionsController = require('../controllers/actionsController');
const demandsController = require('../controllers/demandsController');
const auditController = require('../controllers/auditController');
const attachmentsController = require('../controllers/attachmentsController');
const attendanceController = require('../controllers/attendanceController');
const dashboardController = require('../controllers/dashboardController');
const colisController = require('../controllers/colisController');
const { optionalAuth } = require('../middleware/optionalAuth');

const router = express.Router();

router.post('/auth/login', loginLimiter, authController.login);

/** Public colis lookup by opaque token (QR). Optional Bearer → fuller payload if authorized. */
router.get('/public/colis/:token', optionalAuth, colisController.publicGetByToken);

router.use('/auth', requireAuth);
router.get('/auth/me', authController.me);
router.get('/auth/certification-alerts', usersController.certificationAlerts);
router.post('/auth/password/first-login', authController.firstLoginPassword);
router.get('/auth/presence-qr', authController.presenceQr);
router.post('/auth/push-token', authController.registerPushToken);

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
router.get('/users/:id/avatar', requireAuth, usersController.getAvatar);
router.post('/users/:id/avatar', requireAuth, uploadAvatar.single('file'), usersController.uploadAvatar);
router.delete('/users/:id/avatar', requireAuth, usersController.deleteAvatar);
router.patch('/users/:id', requireAuth, usersController.updateProfile);

router.get('/audit/logs', requireAuth, auditController.list);
router.get('/audit/export.csv', requireAuth, auditController.exportCsv);

router.get('/dashboard/summary', requireAuth, dashboardController.summary);
router.get('/dashboard/export.xlsx', requireAuth, dashboardController.exportExcel);
router.get('/dashboard/export.pdf', requireAuth, dashboardController.exportPdf);

router.get('/attachments', requireAuth, attachmentsController.listByEntity);
router.post('/attachments', requireAuth, upload.single('file'), attachmentsController.uploadFile);
router.get('/attachments/:id/file', requireAuth, attachmentsController.download);

router.get('/families', requireAuth, familiesController.list);
router.post('/families', requireAuth, requirePermission('canCreateFamily'), familiesController.create);
router.patch(
  '/families/:id/status',
  requireAuth,
  requirePermission('canValidateFamily'),
  familiesController.updateStatus,
);

router.get('/actions', requireAuth, actionsController.list);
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

router.get('/actions/:id/attendance', requireAuth, attendanceController.listAttendance);
router.post('/actions/:id/attendance/scan', requireAuth, attendanceController.scanQr);
router.post('/actions/:id/attendance/manual', requireAuth, attendanceController.manualMark);
router.put('/actions/:id/checklist', requireAuth, actionsController.putChecklist);
router.patch('/actions/:id/metrics', requireAuth, actionsController.patchMetrics);
router.get('/actions/:id', requireAuth, actionsController.getById);
router.post('/actions', requireAuth, requirePermission('canCreateDirectAction'), actionsController.create);
router.patch(
  '/actions/:id/status',
  requireAuth,
  requirePermission('canModerateAction'),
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

module.exports = router;
