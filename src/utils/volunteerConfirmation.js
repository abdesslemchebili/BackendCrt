/**
 * Règle métier : un bénévole est « confirmé » s’il a suivi et réussi la formation de diffusion
 * ET signé le règlement interne (date de signature enregistrée).
 */
const FORMATION_DIFFUSION = 'formation_diffusion';
/** Formation premiers secours (FPS) — secouriste si présence + réussite et diplôme dans les 2 ans. */
const FORMATION_FPS = 'fps';
/** Durée de validité après chaque réussite (`date`). Recyclage possible à tout moment : nouvelle réussite = nouvelle échéance. */
const FPS_VALIDITY_YEARS = 2;
/** Formation CPSE — secouriste de 2ᵉ niveau si présence + réussite. */
const FORMATION_CPSE = 'cpse';

/**
 * @param {{ formations?: Array<{ certificationType?: string, attended?: boolean, passed?: boolean }>, internalRegulationSignedAt?: Date|string|null }} u
 * @returns {boolean}
 */
function volunteerConfirmedForPlain(u) {
  if (!u || !u.internalRegulationSignedAt) return false;
  const formations = u.formations ?? [];
  return formations.some(
    (f) =>
      f.certificationType === FORMATION_DIFFUSION &&
      f.attended === true &&
      f.passed === true,
  );
}

/**
 * @param {*} user — document Mongoose ou objet plain
 */
function volunteerConfirmedForUser(user) {
  if (!user) return false;
  const plain = user.toObject?.() ?? user;
  return volunteerConfirmedForPlain(plain);
}

function todayYyyyMmDdLocal(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Dernier jour de validité du FPS (inclus) : jour de réussite + `FPS_VALIDITY_YEARS` ans civils. */
function addCalendarYearsToYyyyMmDd(yyyyMmDd, years) {
  const parts = String(yyyyMmDd).slice(0, 10).split('-');
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10);
  const da = parseInt(parts[2], 10);
  if (!y || !mo || !da) return '';
  const d = new Date(y, mo - 1, da);
  d.setFullYear(d.getFullYear() + years);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * @param {{ expiryDate?: string, date?: string }} f — entrée FPS
 * @returns {string} dernier jour inclus de validité, ou '' si inconnu
 */
function getFpsLastValidDayYyyyMmDd(f) {
  if (f.expiryDate && String(f.expiryDate).trim()) return String(f.expiryDate).slice(0, 10);
  if (f.date && String(f.date).trim()) {
    return addCalendarYearsToYyyyMmDd(String(f.date).slice(0, 10), FPS_VALIDITY_YEARS);
  }
  return '';
}

/**
 * FPS encore valide pour le statut secouriste : présence + réussite + pas expiré (2 ans après la date de réussite).
 * @param {{ certificationType?: string, attended?: boolean, passed?: boolean, date?: string, expiryDate?: string }} f
 */
function isFpsSecouristeStillValid(f, now = new Date()) {
  if (!f || f.certificationType !== FORMATION_FPS) return false;
  if (f.attended !== true || f.passed !== true) return false;
  const last = getFpsLastValidDayYyyyMmDd(f);
  if (!last) return false;
  return todayYyyyMmDdLocal(now) <= last;
}

/**
 * Secouriste = formation FPS avec présence, réussite et validité dans les 2 ans suivant la date de réussite.
 * @param {{ formations?: Array<{ certificationType?: string, attended?: boolean, passed?: boolean, date?: string, expiryDate?: string }> }} u
 */
function secouristeForPlain(u) {
  if (!u) return false;
  const formations = u.formations ?? [];
  return formations.some((f) => isFpsSecouristeStillValid(f));
}

function secouristeForUser(user) {
  if (!user) return false;
  const plain = user.toObject?.() ?? user;
  return secouristeForPlain(plain);
}

/**
 * Secouriste 2ᵉ niveau = CPSE réussi et FPS valide (on ne peut pas être au 2ᵉ niveau sans être secouriste).
 * @param {{ formations?: Array<{ certificationType?: string, attended?: boolean, passed?: boolean, date?: string, expiryDate?: string }> }} u
 */
function secouriste2emeNiveauForPlain(u) {
  if (!u || !secouristeForPlain(u)) return false;
  const formations = u.formations ?? [];
  return formations.some(
    (f) =>
      f.certificationType === FORMATION_CPSE && f.attended === true && f.passed === true,
  );
}

function secouriste2emeNiveauForUser(user) {
  if (!user) return false;
  const plain = user.toObject?.() ?? user;
  return secouriste2emeNiveauForPlain(plain);
}

/**
 * Fusionne ou crée l’entrée « formation de diffusion » dans le tableau formations.
 * @param {Array} formations
 * @param {{ attended?: boolean, passed?: boolean, date?: string, title?: string, organisme?: string }} patch
 */
function mergeFormationDiffusion(formations, patch) {
  const arr = Array.isArray(formations) ? [...formations] : [];
  const idx = arr.findIndex((f) => f && f.certificationType === FORMATION_DIFFUSION);
  const prev = idx >= 0 ? arr[idx] : {};
  const entry = {
    ...prev,
    id: prev.id || `formation-diffusion-${Date.now()}`,
    certificationType: FORMATION_DIFFUSION,
    title: patch.title != null ? String(patch.title) : prev.title || 'Formation de diffusion',
    date:
      patch.date != null
        ? String(patch.date)
        : prev.date || new Date().toISOString().slice(0, 10),
    organisme: patch.organisme != null ? String(patch.organisme) : prev.organisme || 'CRT',
    attended: patch.attended !== undefined ? !!patch.attended : !!prev.attended,
    passed: patch.passed !== undefined ? !!patch.passed : !!prev.passed,
    expiryDate: prev.expiryDate || '',
  };
  if (idx >= 0) arr[idx] = entry;
  else arr.push(entry);
  return arr;
}

/**
 * Fusionne ou crée l’entrée « FPS » dans le tableau formations.
 * Si `patch.passed === true` sans `patch.date`, la date de réussite est le jour de l’enregistrement (recyclage à tout moment).
 * @param {Array} formations
 * @param {{ attended?: boolean, passed?: boolean, date?: string, title?: string, organisme?: string, expiryDate?: string }} patch
 */
function mergeFormationFps(formations, patch) {
  const arr = Array.isArray(formations) ? [...formations] : [];
  const idx = arr.findIndex((f) => f && f.certificationType === FORMATION_FPS);
  const prev = idx >= 0 ? arr[idx] : {};
  const dateResolved =
    patch.date != null && String(patch.date).trim() !== ''
      ? String(patch.date).slice(0, 10)
      : patch.passed === true
        ? new Date().toISOString().slice(0, 10)
        : prev.date || new Date().toISOString().slice(0, 10);
  const entry = {
    ...prev,
    id: prev.id || `formation-fps-${Date.now()}`,
    certificationType: FORMATION_FPS,
    title: patch.title != null ? String(patch.title) : prev.title || 'Formation FPS',
    date: dateResolved,
    organisme: patch.organisme != null ? String(patch.organisme) : prev.organisme || 'CRT',
    attended: patch.attended !== undefined ? !!patch.attended : !!prev.attended,
    passed: patch.passed !== undefined ? !!patch.passed : !!prev.passed,
    expiryDate: prev.expiryDate || '',
  };
  const d = String(entry.date || '').slice(0, 10);
  if (entry.passed && d) {
    entry.expiryDate =
      patch.expiryDate != null && String(patch.expiryDate).trim() !== ''
        ? String(patch.expiryDate).slice(0, 10)
        : addCalendarYearsToYyyyMmDd(d, FPS_VALIDITY_YEARS);
  } else if (patch.expiryDate != null && String(patch.expiryDate).trim() !== '') {
    entry.expiryDate = String(patch.expiryDate).slice(0, 10);
  }
  if (idx >= 0) arr[idx] = entry;
  else arr.push(entry);
  return arr;
}

/**
 * Fusionne ou crée l’entrée « CPSE » dans le tableau formations.
 * @param {Array} formations
 * @param {{ attended?: boolean, passed?: boolean, date?: string, title?: string, organisme?: string, expiryDate?: string }} patch
 */
function mergeFormationCpse(formations, patch) {
  const arr = Array.isArray(formations) ? [...formations] : [];
  const idx = arr.findIndex((f) => f && f.certificationType === FORMATION_CPSE);
  const prev = idx >= 0 ? arr[idx] : {};
  const entry = {
    ...prev,
    id: prev.id || `formation-cpse-${Date.now()}`,
    certificationType: FORMATION_CPSE,
    title: patch.title != null ? String(patch.title) : prev.title || 'Formation CPSE',
    date:
      patch.date != null
        ? String(patch.date)
        : prev.date || new Date().toISOString().slice(0, 10),
    organisme: patch.organisme != null ? String(patch.organisme) : prev.organisme || 'CRT',
    attended: patch.attended !== undefined ? !!patch.attended : !!prev.attended,
    passed: patch.passed !== undefined ? !!patch.passed : !!prev.passed,
    expiryDate: patch.expiryDate != null ? String(patch.expiryDate) : prev.expiryDate || '',
  };
  if (idx >= 0) arr[idx] = entry;
  else arr.push(entry);
  return arr;
}

module.exports = {
  FORMATION_DIFFUSION,
  FORMATION_FPS,
  FORMATION_CPSE,
  FPS_VALIDITY_YEARS,
  volunteerConfirmedForPlain,
  volunteerConfirmedForUser,
  secouristeForPlain,
  secouristeForUser,
  secouriste2emeNiveauForPlain,
  secouriste2emeNiveauForUser,
  getFpsLastValidDayYyyyMmDd,
  isFpsSecouristeStillValid,
  mergeFormationDiffusion,
  mergeFormationFps,
  mergeFormationCpse,
};
