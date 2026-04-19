/**
 * Règles de fusion alignées sur l’app mobile (`features/stock/domain/stockAddLine`).
 */

function normalizeBarcodeKey(raw) {
  if (raw == null || raw === '') return '';
  return String(raw).replace(/\D/g, '');
}

/**
 * Requête `findOne` pour une ligne fusionnable, ou `null` si création seule.
 *
 * @param {import('mongoose').Types.ObjectId} warehouseId
 * @param {{ type: string, barcode?: string|null, name?: string, category?: string }} input
 * @param {string} nameTrim
 * @param {string} categoryTrim
 * @returns {Record<string, unknown> | null}
 */
function buildMergeQuery(warehouseId, input, nameTrim, categoryTrim) {
  const bc = normalizeBarcodeKey(input.barcode);
  if (input.type === 'barcode') {
    if (!bc) return null;
    return { warehouseId, barcode: bc };
  }
  if (input.type === 'manual' && !bc) {
    return {
      warehouseId,
      type: 'manual',
      name: nameTrim,
      category: categoryTrim,
      $or: [{ barcode: { $exists: false } }, { barcode: null }, { barcode: '' }],
    };
  }
  return null;
}

module.exports = { normalizeBarcodeKey, buildMergeQuery };
