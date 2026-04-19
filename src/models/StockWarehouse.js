const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const stockWarehouseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    /** Jour de début (UTC midi) ou chaîne AAAA-MM-JJ via contrôleur */
    possessionStartDate: { type: Date, default: null },
    possessionEndDate: { type: Date, default: null },
    createdByUserId: { type: String, required: true, index: true },
  },
  { timestamps: true },
);

stockWarehouseSchema.index({ createdAt: -1 });

idGetter(stockWarehouseSchema);

module.exports = mongoose.model('StockWarehouse', stockWarehouseSchema);
