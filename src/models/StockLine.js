const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const stockLineSchema = new mongoose.Schema(
  {
    warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockWarehouse', required: true, index: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true, default: 'autre' },
    quantity: { type: Number, required: true, min: 0 },
    type: { type: String, enum: ['manual', 'barcode'], required: true },
    /** Chiffres uniques quand type === barcode ; sinon null */
    barcode: { type: String, default: null },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);

stockLineSchema.index({ warehouseId: 1, updatedAt: -1 });
stockLineSchema.index({ warehouseId: 1, barcode: 1 }, { sparse: true });

idGetter(stockLineSchema);

module.exports = mongoose.model('StockLine', stockLineSchema);
