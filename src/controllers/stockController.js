const mongoose = require('mongoose');
const StockWarehouse = require('../models/StockWarehouse');
const StockLine = require('../models/StockLine');
const StockMovement = require('../models/StockMovement');
const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { buildMergeQuery, normalizeBarcodeKey } = require('../utils/stockInventoryMerge');

function dayString(d) {
  if (d == null) return null;
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) return null;
  return x.toISOString().slice(0, 10);
}

function parseDayInput(v) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T12:00:00.000Z`);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Date invalide.');
  return d;
}

function warehouseOut(doc) {
  if (!doc) return null;
  const o = typeof doc.toJSON === 'function' ? doc.toJSON() : doc;
  const id = o.id ?? o._id?.toString();
  return {
    id,
    name: o.name,
    location: o.location,
    possessionStartDate: dayString(o.possessionStartDate),
    possessionEndDate: dayString(o.possessionEndDate),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    createdByUserId: o.createdByUserId,
  };
}

function stockLineOut(doc) {
  if (!doc) return null;
  const o = typeof doc.toJSON === 'function' ? doc.toJSON() : doc;
  const wid = o.warehouseId;
  return {
    id: o.id ?? o._id?.toString(),
    warehouseId: wid?.toString?.() ?? String(wid),
    name: o.name,
    category: o.category,
    quantity: o.quantity,
    type: o.type,
    barcode: o.barcode,
    updatedAt: o.updatedAt,
  };
}

async function warehouseOr404(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Identifiant entrepôt invalide.');
  const w = await StockWarehouse.findById(id);
  if (!w) throw new HttpError(404, 'Entrepôt introuvable.');
  return w;
}

const listWarehouses = asyncHandler(async (req, res) => {
  const warehouses = await StockWarehouse.find().sort({ createdAt: -1 }).lean();
  const ids = warehouses.map((w) => w._id);
  let qtyMap = new Map();
  if (ids.length) {
    const agg = await StockLine.aggregate([
      { $match: { warehouseId: { $in: ids } } },
      { $group: { _id: '$warehouseId', totalQuantity: { $sum: '$quantity' } } },
    ]);
    qtyMap = new Map(agg.map((a) => [a._id.toString(), a.totalQuantity]));
  }
  res.json(
    warehouses.map((w) => ({
      ...warehouseOut(w),
      totalQuantity: qtyMap.get(w._id.toString()) ?? 0,
    })),
  );
});

const createWarehouse = asyncHandler(async (req, res) => {
  const { name, location, possessionStartDate, possessionEndDate } = req.body ?? {};
  const n = String(name ?? '').trim();
  const loc = String(location ?? '').trim();
  if (!n) throw new HttpError(400, 'Le nom est requis.');
  if (!loc) throw new HttpError(400, 'Le lieu est requis.');

  const start = possessionStartDate !== undefined ? parseDayInput(possessionStartDate) : new Date();
  const end = possessionEndDate !== undefined ? parseDayInput(possessionEndDate) : null;

  const created = await StockWarehouse.create({
    name: n,
    location: loc,
    possessionStartDate: start,
    possessionEndDate: end,
    createdByUserId: req.userId,
  });
  res.status(201).json(warehouseOut(created));
});

const getWarehouse = asyncHandler(async (req, res) => {
  const w = await warehouseOr404(req.params.id);
  res.json(warehouseOut(w));
});

const patchWarehouse = asyncHandler(async (req, res) => {
  const w = await warehouseOr404(req.params.id);
  const { name, location, possessionStartDate, possessionEndDate } = req.body ?? {};
  if (name !== undefined) w.name = String(name).trim();
  if (location !== undefined) w.location = String(location).trim();
  if (possessionStartDate !== undefined) w.possessionStartDate = parseDayInput(possessionStartDate);
  if (possessionEndDate !== undefined) w.possessionEndDate = parseDayInput(possessionEndDate);
  if (!w.name) throw new HttpError(400, 'Le nom est requis.');
  if (!w.location) throw new HttpError(400, 'Le lieu est requis.');
  await w.save();
  res.json(warehouseOut(w));
});

const deleteWarehouse = asyncHandler(async (req, res) => {
  const w = await warehouseOr404(req.params.id);
  const wid = w._id;
  await Promise.all([
    StockMovement.deleteMany({ warehouseId: wid }),
    StockLine.deleteMany({ warehouseId: wid }),
    StockWarehouse.deleteOne({ _id: wid }),
  ]);
  res.status(204).send();
});

const listItems = asyncHandler(async (req, res) => {
  const w = await warehouseOr404(req.params.id);
  const lines = await StockLine.find({ warehouseId: w._id }).sort({ updatedAt: -1 }).lean();
  res.json(lines.map(stockLineOut));
});

const addItem = asyncHandler(async (req, res) => {
  const w = await warehouseOr404(req.params.id);
  const body = req.body ?? {};
  const qty = Math.max(0, Math.floor(Number(body.quantity) || 0));
  if (qty <= 0) throw new HttpError(400, 'Quantité invalide.');

  const type = body.type === 'barcode' ? 'barcode' : 'manual';
  const name = String(body.name ?? '').trim();
  const category = String(body.category ?? 'autre').trim();
  if (!name) throw new HttpError(400, 'Le nom est requis.');

  const bc = normalizeBarcodeKey(body.barcode);
  const input = { type, barcode: type === 'barcode' ? body.barcode : null, name, category };

  const mergeQ = buildMergeQuery(w._id, input, name, category);
  let line = mergeQ ? await StockLine.findOne(mergeQ) : null;

  const now = new Date();

  if (line) {
    line.quantity += qty;
    line.name = name || line.name;
    line.category = category || line.category;
    line.updatedAt = now;
    await line.save();
    await StockMovement.create({
      warehouseId: w._id,
      stockLineId: line._id,
      delta: qty,
      reason: 'add',
      userId: req.userId,
      at: now,
    });
    return res.status(200).json({ merged: true, item: stockLineOut(line) });
  }

  const created = await StockLine.create({
    warehouseId: w._id,
    name,
    category,
    quantity: qty,
    type,
    barcode: type === 'barcode' && bc ? bc : null,
    updatedAt: now,
  });
  await StockMovement.create({
    warehouseId: w._id,
    stockLineId: created._id,
    delta: qty,
    reason: 'add',
    userId: req.userId,
    at: now,
  });
  res.status(201).json({ merged: false, item: stockLineOut(created) });
});

/** Historique mouvements (pagination simple) */
const listMovements = asyncHandler(async (req, res) => {
  const w = await warehouseOr404(req.params.id);
  const limit = Math.min(500, Math.max(1, parseInt(String(req.query.limit ?? '100'), 10) || 100));
  const rows = await StockMovement.find({ warehouseId: w._id })
    .sort({ at: -1 })
    .limit(limit)
    .lean();
  res.json(
    rows.map((m) => ({
      id: m._id.toString(),
      warehouseId: m.warehouseId.toString(),
      stockLineId: m.stockLineId.toString(),
      delta: m.delta,
      reason: m.reason,
      note: m.note,
      userId: m.userId,
      at: m.at,
    })),
  );
});

module.exports = {
  listWarehouses,
  createWarehouse,
  getWarehouse,
  patchWarehouse,
  deleteWarehouse,
  listItems,
  addItem,
  listMovements,
};
