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
};

const FULL_COORDINATION = {
  canCreateFamily: true,
  canEditFamily: true,
  canValidateFamily: true,
  canReadAllFamilyRecords: true,
  canRequestAction: true,
  canModerateAction: true,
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

const RESPONSABLE_METIER_PERMISSIONS = {
  canCreateFamily: true,
  canEditFamily: true,
  canValidateFamily: false,
  canReadAllFamilyRecords: false,
  canRequestAction: true,
  canModerateAction: true,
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
  canRequestAction: true,
  canModerateAction: false,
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

const ROLE_PERMISSIONS = {
  [ROLES.PRESIDENT]: DIRECTION_PERMISSIONS,
  [ROLES.VICE_PRESIDENT]: DIRECTION_PERMISSIONS,
  [ROLES.SECRETAIRE_GENERALE]: DIRECTION_NON_PRES_VP_PERMISSIONS,
  [ROLES.TRESORIER]: DIRECTION_NON_PRES_VP_PERMISSIONS,
  [ROLES.RESPONSABLE_SOCIALE]: RESPONSABLE_SOCIALE_PERMISSIONS,
  [ROLES.RESPONSABLE_JEUNESSE]: RESPONSABLE_JEUNESSE_PERMISSIONS,
  [ROLES.RESPONSABLE_DIFFUSION]: RESPONSABLE_METIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SECOURS_CATASTROPHE]: RESPONSABLE_METIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SANTE]: RESPONSABLE_METIER_PERMISSIONS,
  [ROLES.RESPONSABLE_SECOURISME]: {
    ...RESPONSABLE_METIER_PERMISSIONS,
    canManageFormationsSecourisme: true,
  },
  [ROLES.VOLONTAIRE_ACTIF]: VOLONTAIRE_PERMISSIONS,
};

Object.values(ROLES).forEach((role) => {
  if (!ROLE_PERMISSIONS[role]) {
    ROLE_PERMISSIONS[role] = { ...RESPONSABLE_METIER_PERMISSIONS };
  }
});

function getRolePermissions(role) {
  return ROLE_PERMISSIONS[role] ?? VOLONTAIRE_PERMISSIONS;
}

module.exports = { ROLES, ROLE_PERMISSIONS, getRolePermissions };
