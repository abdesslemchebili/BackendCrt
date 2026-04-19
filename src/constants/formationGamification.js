/**
 * Aligné sur l’app crtRades (quizCatalog / scenarioCatalog) — sert à valider et recalculer les points côté serveur.
 */

/** Nombre de questions par session solo (aligné sur l’app : tirage parmi 50). */
const QUIZ_SESSION_QUESTION_COUNT = 10;

const QUIZ_CATEGORY_QUESTION_COUNTS = {
  crt_history: QUIZ_SESSION_QUESTION_COUNT,
  icrc_history: QUIZ_SESSION_QUESTION_COUNT,
  first_aid: QUIZ_SESSION_QUESTION_COUNT,
  health: QUIZ_SESSION_QUESTION_COUNT,
  social_aid: QUIZ_SESSION_QUESTION_COUNT,
  leadership: QUIZ_SESSION_QUESTION_COUNT,
};

const ALL_QUIZ_CATEGORY_IDS = Object.keys(QUIZ_CATEGORY_QUESTION_COUNTS);

const SCENARIO_CATEGORY_IDS = ['crt_history', 'icrc_history', 'first_aid', 'health', 'social_aid', 'leadership'];

/** 6 thèmes × 20 situations — aligné sur crtRades `scenarioCatalog.js`. */
const SCENARIO_IDS_LIST = SCENARIO_CATEGORY_IDS.flatMap((cid) =>
  Array.from({ length: 20 }, (_, i) => `${cid}_sc_${String(i + 1).padStart(2, '0')}`),
);

function computeFormationQuizPoints(correctCount, totalQuestions) {
  const c = Number(correctCount);
  const t = Number(totalQuestions);
  if (!Number.isFinite(c) || !Number.isFinite(t) || t <= 0) return 0;
  const base = c * 4;
  const perfectBonus = c === t ? 10 : 0;
  return base + perfectBonus;
}

function formationScenarioPoints(choseRecommended) {
  return choseRecommended ? 12 : 5;
}

module.exports = {
  QUIZ_CATEGORY_QUESTION_COUNTS,
  ALL_QUIZ_CATEGORY_IDS,
  SCENARIO_CATEGORY_IDS,
  SCENARIO_IDS_LIST,
  SCENARIO_IDS_SET: new Set(SCENARIO_IDS_LIST),
  computeFormationQuizPoints,
  formationScenarioPoints,
};
