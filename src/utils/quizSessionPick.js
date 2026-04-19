const { permutationFromSeed } = require('./quizChoiceShuffle');

const QUIZ_POOL_SIZE = 50;
const QUIZ_SESSION_QUESTION_COUNT = 10;

/**
 * Même logique que crtRades `src/features/formation/utils/quizSessionPick.js`.
 * @param {string} seedString
 * @param {number} [poolSize]
 * @param {number} [count]
 * @returns {number[]}
 */
function pickSessionQuestionIndices(
  seedString,
  poolSize = QUIZ_POOL_SIZE,
  count = QUIZ_SESSION_QUESTION_COUNT,
) {
  const n = Math.min(count, poolSize);
  const perm = permutationFromSeed(`${seedString}|quizSession`, poolSize);
  return perm.slice(0, n);
}

module.exports = {
  pickSessionQuestionIndices,
  QUIZ_POOL_SIZE,
  QUIZ_SESSION_QUESTION_COUNT,
};
