const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const stockMovementSchema = new mongoose.Schema(
  {
    warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockWarehouse', required: true, index: true },
    stockLineId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockLine', required: true, index: true },
    delta: { type: Number, required: true },
    reason: { type: String, enum: ['add', 'adjust'], default: 'add' },
    note: { type: String, default: '' },
    userId: { type: String, default: null, index: true },
    at: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false },
);

stockMovementSchema.index({ warehouseId: 1, at: -1 });

idGetter(stockMovementSchema);

module.exports = mongoose.model('StockMovement', stockMovementSchema);
