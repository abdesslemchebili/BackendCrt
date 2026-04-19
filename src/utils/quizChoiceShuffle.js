/**
 * Aligné sur crtRades `src/features/formation/utils/quizChoiceShuffle.js`.
 * perm[i] = indice d’origine à la position d’affichage i.
 */

function hashSeed(str) {
  let h = 1779033703;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  return function mul() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function permutationFromSeed(seedString, n) {
  const rng = mulberry32(hashSeed(seedString));
  const perm = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return perm;
}

function buildShuffleSeed(room, catalogQuestionIndex) {
  return `${room.code}|${room.categoryId}|${catalogQuestionIndex}`;
}

function catalogIndexForRound(room, roundIndex) {
  if (Array.isArray(room.playQuestionIndices) && room.playQuestionIndices.length > 0) {
    return room.playQuestionIndices[roundIndex];
  }
  return roundIndex;
}

/**
 * @param {object} room
 * @param {number} roundIndex manche 0..n-1
 * @param {number} n nombre d’options (4 pour les quiz formation)
 */
function getPermutationForQuestion(room, roundIndex, n) {
  const catalogIdx = catalogIndexForRound(room, roundIndex);
  return permutationFromSeed(buildShuffleSeed(room, catalogIdx), n);
}

/**
 * @param {object} room
 * @param {number} roundIndex manche 0..n-1
 * @param {number|null|undefined} displayChoiceIndex
 * @param {number} n
 * @returns {number|null} indice de la bonne réponse dans l’ordre canonique des choix (0..n-1)
 */
function displayChoiceToOriginalIndex(room, roundIndex, displayChoiceIndex, n) {
  if (displayChoiceIndex == null || !Number.isFinite(Number(displayChoiceIndex))) return null;
  const d = Number(displayChoiceIndex);
  if (d < 0 || d >= n) return null;
  const perm = getPermutationForQuestion(room, roundIndex, n);
  return perm[d];
}

module.exports = {
  permutationFromSeed,
  buildShuffleSeed,
  getPermutationForQuestion,
  displayChoiceToOriginalIndex,
};
