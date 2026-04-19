const mongoose = require('mongoose');
const { idGetter } = require('./plugins');

const bureauTodoSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    body: { type: String, default: '' },
    status: {
      type: String,
      enum: ['ouvert', 'en_cours', 'ferme'],
      default: 'ouvert',
      index: true,
    },
    assigneeUserId: { type: String, default: null, index: true },
    /** Échéance (jour) — stockée en UTC midi pour éviter les décalages fuseau. */
    dueDate: { type: Date, default: null, index: true },
    starred: { type: Boolean, default: false, index: true },
    createdByUserId: { type: String, required: true },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);

idGetter(bureauTodoSchema);

module.exports = mongoose.model('BureauTodo', bureauTodoSchema);
