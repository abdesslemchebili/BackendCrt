const { ROLES } = require('../constants/roles');

/** CRT section id (scope.section) → user role responsible for that section */
const SECTION_ID_TO_ROLE = {
  social: ROLES.RESPONSABLE_SOCIALE,
  jeunesse: ROLES.RESPONSABLE_JEUNESSE,
  diffusion: ROLES.RESPONSABLE_DIFFUSION,
  secourisme: ROLES.RESPONSABLE_SECOURISME,
  secours_catastrophe: ROLES.RESPONSABLE_SECOURS_CATASTROPHE,
  sante: ROLES.RESPONSABLE_SANTE,
};

const ROLE_TO_SECTION_ID = Object.fromEntries(
  Object.entries(SECTION_ID_TO_ROLE).map(([section, role]) => [role, section]),
);

function getSectionIdForRole(role) {
  return ROLE_TO_SECTION_ID[role] ?? null;
}

function getExpectedRoleForSection(sectionId) {
  if (!sectionId) return null;
  return SECTION_ID_TO_ROLE[sectionId] ?? null;
}

function canSubmitRapportsSectionDirection(userRole, scopeSection) {
  if (!scopeSection) return false;
  const expected = getExpectedRoleForSection(scopeSection);
  return expected != null && userRole === expected;
}

const LEADERSHIP_ROLES = new Set([ROLES.PRESIDENT, ROLES.VICE_PRESIDENT, ROLES.TRESORIER]);

function isRapportsDirectionLeadership(role) {
  return LEADERSHIP_ROLES.has(role);
}

module.exports = {
  SECTION_ID_TO_ROLE,
  ROLE_TO_SECTION_ID,
  getSectionIdForRole,
  getExpectedRoleForSection,
  canSubmitRapportsSectionDirection,
  isRapportsDirectionLeadership,
};
