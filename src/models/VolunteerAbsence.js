const mongoose = require('mongoose');
const User = require('./User');
const { idGetter } = require('./plugins');

const volunteerAbsenceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    /** ISO date YYYY-MM-DD */
    startDate: { type: String, required: true, index: true },
    endDate: { type: String, required: true, index: true },
    justification: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

idGetter(volunteerAbsenceSchema);

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

volunteerAbsenceSchema.post('save', async function postSave() {
  const uid = String(this.userId);
  const t = todayIso();
  const overlap = await this.constructor.findOne({
    userId: uid,
    startDate: { $lte: t },
    endDate: { $gte: t },
  }).lean();
  const status = overlap ? 'inactive' : 'active';
  await User.findByIdAndUpdate(uid, { volunteerOperationalStatus: status });
});

const VolunteerAbsence = mongoose.model('VolunteerAbsence', volunteerAbsenceSchema);

async function syncVolunteerOperationalStatus(userId) {
  const uid = String(userId);
  const t = todayIso();
  const overlap = await VolunteerAbsence.findOne({
    userId: uid,
    startDate: { $lte: t },
    endDate: { $gte: t },
  }).lean();
  const status = overlap ? 'inactive' : 'active';
  await User.findByIdAndUpdate(uid, { volunteerOperationalStatus: status });
}

VolunteerAbsence.syncVolunteerOperationalStatus = syncVolunteerOperationalStatus;

module.exports = VolunteerAbsence;
