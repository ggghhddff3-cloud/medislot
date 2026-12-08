const mongoose = require('mongoose');

const TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];

const appointmentSchema = new mongoose.Schema(
  {
    appointmentNo: { type: String, required: [true, 'Appointment number is required'], unique: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'Patient is required'] },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: [true, 'Doctor is required'] },
    date: { type: Date, required: [true, 'Date is required'] },
    timeSlot: { type: String, enum: TIME_SLOTS, required: [true, 'Time slot is required'] },
    visitType: { type: String, enum: ['in-person', 'video'], default: 'in-person' },
    fee: { type: Number, min: [0, 'Fee cannot be negative'], required: true },
    status: {
      type: String,
      enum: ['booked', 'checked-in', 'in-consultation', 'completed', 'cancelled'],
      default: 'booked',
    },
  },
  { timestamps: true }
);

// (a) Slot-clash guard: one non-cancelled booking per doctor/date/slot.
//     NOTE: a unique index alone cannot express "unique unless cancelled",
//     so the clash is also checked in the route (findOne with status $ne 'cancelled').
//     This index still speeds that lookup up.
appointmentSchema.index({ doctorId: 1, date: 1, timeSlot: 1 });
// (b) Patient history, newest first.
appointmentSchema.index({ patientId: 1, date: -1 });

appointmentSchema.statics.TIME_SLOTS = TIME_SLOTS;

module.exports = mongoose.model('Appointment', appointmentSchema);
