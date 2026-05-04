/**
 * Mirrors crtRades/src/constants/roles.js for server-side permission checks.
 */
const ROLES = {
  PRESIDENT: 'president',
  VICE_PRESIDENT: 'vice president',
  SECRETAIRE_GENERALE: 'secretaire generale',
  TRESORIER: 'tresorier',
  RESPONSABLE_JEUNESSE: 'responsable jeunesse',
  RESPONSABLE_SOCIALE: 'responsable sociale',
  RESPONSABLE_DIFFUSION: 'responsable diffusion',
  RESPONSABLE_SECOURISME: 'responsable secourisme',
  RESPONSABLE_SECOURS_CATASTROPHE: 'responsable secours et catastrophe',
  RESPONSABLE_SANTE: 'responsable sante',
  VOLONTAIRE_ACTIF: 'volontaire actif',
  /** Comptes entreprise — plusieurs comptes possibles (non exclusif). */
  SPONSOR: 'sponsor',
};

const FULL_COORDINATION = {
  canCreateFamily: true,
  canEditFamily: true,
  canValidateFamily: true,
  canReadAllFamilyRecords: true,
  canAccessFamilyDirectory: false,
  canRequestAction: true,
  canModerateAction: true,
  canChangeCampaignStatus: true,
  canCreateDirectAction: true,
  canCreateActionDemand: true,
  canApproveDemand: true,
  canAssignActionResponsible: true,
  canViewGlobalStatistics: true,
  canViewFullActivityTrace: true,
  canSuperviseSections: true,
  canValidateRapportActivite: true,
  canManageFormationsSecourisme: false,
  canParticipateInActions: true,
  canFillFieldInfo: true,
  canViewVolunteers: true,
  canManageVolunteers: false,
  canManageVolunteerAccounts: false,
};

const DIRECTION_PERMISSIONS = {
  ...FULL_COORDINATION,
  canManageVolunteers: true,
  canManageVolunteerAccounts: true,
};

const DIRECTION_NON_PRES_VP_PERMISSIONS = {
  ...FULL_COORDINATION,
  canManageVolunteers: false,
  canManageVolunteerAccounts: false,
};

const TRESORIER_PERMISSIONS = {
  ...DIRECTION_NON_PRES_VP_PERMISSIONS,
  canChangeCampaignStatus: false,
};

const RESPONSABLE_METIER_PERMISSIONS = {
  canCreateFamily: true,
  canEditFamily: true,
  canValidateFamily: false,
  canReadAllFamilyRecords: false,
  canAccessFamilyDirectory: false,
  canRequestAction: true,
  canModerateAction: true,
  canChangeCampaignStatus: true,
  canCreateDirectAction: true,
  canCreateActionDemand: true,
  canApproveDemand: true,
  canAssignActionResponsible: true,
  canViewGlobalStatistics: false,
  canViewFullActivityTrace: false,
  canSuperviseSections: false,
  canValidateRapportActivite: false,
  canManageFormationsSecourisme: false,
  canParticipateInActions: true,
  canFillFieldInfo: true,
  canViewVolunteers: true,
  canManageVolunteers: false,
  canManageVolunteerAccounts: false,
};

const RESPONSABLE_SOCIALE_PERMISSIONS = {
  ...FULL_COORDINATION,
  canSuperviseSections: true,
  canManageVolunteers: false,
  canManageVolunteerAccounts: false,
};

const VOLONTAIRE_PERMISSIONS = {
  canCreateFamily: true,
  canEditFamily: true,
  canValidateFamily: false,
  canReadAllFamilyRecords: false,
  canAccessFamilyDirectory: false,
  canRequestAction: true,
  canModerateAction: false,
  canChangeCampaignStatus: false,
  canCreateDirectAction: false,
  canCreateActionDemand: true,
  canApproveDemand: false,
  canAssignActionResponsible: false,
  canViewGlobalStatistics: false,
  canViewFullActivityTrace: false,
  canSuperviseSections: false,
  canValidateRapportActivite: false,
  canManageFormationsSecourisme: false,
  canParticipateInActions: true,
  canFillFieldInfo: true,
  canViewVolunteers: false,
  canManageVolunteers: false,
  canManageVolunteerAccounts: false,
};

const RESPONSABLE_JEUNESSE_PERMISSIONS = {
  ...RESPONSABLE_METIER_PERMISSIONS,
  canManageVolunteers: true,
  canManageVolunteerAccounts: true,
};

const VOLONTAIRE_PLATFORM = {
  canCreateSignalReport: true,
  canDeclareOwnAbsence: true,
  canViewLeaderboard: true,
  canCreateReferral: true,
  canViewActionCalendar: true,
  canViewFaq: true,
  canViewNews: true,
  canViewInternalResources: true,
  canRequestCertificate: true,
  canSubmitCampaignEvaluation: true,
  canManageOwnReminderPreferences: true,
  canAccessStockManagement: true,
};

const BUREAU_PLATFORM = {
  canManageSignalReports: true,
  canAccessInternalRemarks: true,
  canViewTeamAbsences: true,
  canModerateReferrals: true,
  canManageBureauTodos: true,
  canValidateCertificates: true,
  canPublishNews: true,
};

const ROLE_PERMISSIONS = {
  [ROLES.PRESIDENT]: { ...DIRECTION_PERMISSIONS, canAccessFamilyDirectory: true },
  [ROLES.VICE_PRESIDENT]: { ...DIRECTION_PERMISSIONS, canAccessFamilyDirectory: true },
  [ROLES.SECRETAIRE_GENERALE]: DIRECTION_NON_PRES_VP_PERMISSIONS,
  [ROLES.TRESORIER]: TRESORIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SOCIALE]: { ...RESPONSABLE_SOCIALE_PERMISSIONS, canAccessFamilyDirectory: true },
  [ROLES.RESPONSABLE_JEUNESSE]: RESPONSABLE_JEUNESSE_PERMISSIONS,
  [ROLES.RESPONSABLE_DIFFUSION]: RESPONSABLE_METIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SECOURS_CATASTROPHE]: RESPONSABLE_METIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SANTE]: RESPONSABLE_METIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SECOURISME]: {
    ...RESPONSABLE_METIER_PERMISSIONS,
    canManageFormationsSecourisme: true,
  },
  [ROLES.VOLONTAIRE_ACTIF]: VOLONTAIRE_PERMISSIONS,
  [ROLES.SPONSOR]: { ...VOLONTAIRE_PERMISSIONS },
};

Object.values(ROLES).forEach((role) => {
  if (!ROLE_PERMISSIONS[role]) {
    ROLE_PERMISSIONS[role] = { ...RESPONSABLE_METIER_PERMISSIONS };
  }
});

const GAMIFICATION_ROLES = new Set([
  ROLES.PRESIDENT,
  ROLES.VICE_PRESIDENT,
  ROLES.RESPONSABLE_JEUNESSE,
]);
const PARTNER_MANAGEMENT_ROLES = new Set([ROLES.PRESIDENT, ROLES.VICE_PRESIDENT, ROLES.TRESORIER]);
const CONTENT_STEWARD_ROLES = new Set([ROLES.PRESIDENT, ROLES.VICE_PRESIDENT, ROLES.SECRETAIRE_GENERALE]);
/** Candidatures & messages depuis l’espace public (sans compte). */
const BUREAU_INBOX_ROLES = new Set([
  ROLES.PRESIDENT,
  ROLES.VICE_PRESIDENT,
  ROLES.SECRETAIRE_GENERALE,
  ROLES.RESPONSABLE_JEUNESSE,
]);

Object.entries(ROLE_PERMISSIONS).forEach(([role, perms]) => {
  if (role === ROLES.SPONSOR) return;
  if (role === ROLES.VOLONTAIRE_ACTIF) {
    Object.assign(perms, VOLONTAIRE_PLATFORM);
  } else {
    Object.assign(perms, VOLONTAIRE_PLATFORM, BUREAU_PLATFORM);
  }
  perms.canManageGamification = GAMIFICATION_ROLES.has(role);
  perms.canManagePartners = PARTNER_MANAGEMENT_ROLES.has(role);
  perms.canManageFaq = CONTENT_STEWARD_ROLES.has(role);
  perms.canManageInternalResources = CONTENT_STEWARD_ROLES.has(role);
  perms.canAccessBureauInbox = BUREAU_INBOX_ROLES.has(role);
});

ROLE_PERMISSIONS[ROLES.SPONSOR] = Object.fromEntries(
  Object.keys(ROLE_PERMISSIONS[ROLES.VOLONTAIRE_ACTIF]).map((k) => [k, false]),
);

function getRolePermissions(role) {
  return ROLE_PERMISSIONS[role] ?? VOLONTAIRE_PERMISSIONS;
}

module.exports = { ROLES, ROLE_PERMISSIONS, getRolePermissions };
