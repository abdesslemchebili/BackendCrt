/**
 * Indices corrects (0–3) par question du catalogue, alignés sur crtRades `quizCatalog.js`
 * (5 modèles × 10 variantes avec rotation des propositions = 50 questions par catégorie).
 */

function expandFiveBase(baseFive) {
  const out = [];
  for (let j = 0; j < 5; j += 1) {
    for (let k = 0; k < 10; k += 1) {
      out.push((baseFive[j] - (k % 4) + 4) % 4);
    }
  }
  return out;
}

module.exports.QUIZ_CORRECT_INDICES_BY_CATEGORY = {
  crt_history: expandFiveBase([2, 1, 2, 2, 1]),
  icrc_history: expandFiveBase([2, 2, 2, 0, 2]),
  first_aid: expandFiveBase([1, 1, 1, 1, 1]),
  health: expandFiveBase([1, 1, 1, 1, 1]),
  social_aid: expandFiveBase([1, 1, 1, 1, 1]),
  leadership: expandFiveBase([1, 1, 1, 1, 1]),
};
