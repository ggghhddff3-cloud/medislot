const express = require('express');
const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const authGuard = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');
const validateAppointment = require('../middleware/validateAppointment');
const appointmentEvents = require('../events/appointmentEvents');

const router = express.Router();

// Fee rule (scenario): doctor's consultationFee, or 80% of it
// (rounded to the nearest rupee) for a video visit.
function computeFee(consultationFee, visitType) {
  return visitType === 'video' ? Math.round(consultationFee * 0.8) : consultationFee;
}

// Normalise a date to midnight UTC so two bookings for the same day compare equal.
function toMidnightUTC(value) {
  const d = new Date(value);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function generateAppointmentNo() {
  return `MS${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
}

const STATUS_ORDER = ['booked', 'checked-in', 'in-consultation', 'completed'];

// POST /api/v1/appointments — patient only.
router.post('/', authGuard, authorize('patient'), validateAppointment, async (req, res, next) => {
  try {
    const { doctorId, date, timeSlot, visitType = 'in-person' } = req.body;
    const day = toMidnightUTC(date);

    // (a) 400 if the doctor does not exist or is not available.
    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      return res.status(400).json({ success: false, message: 'Doctor not found.' });
    }
    if (!doctor.isAvailable) {
      return res.status(400).json({ success: false, message: 'Doctor is not available for booking.' });
    }

    // (b) 409 if the same doctor already has a non-cancelled appointment
    //     on the same date and time slot.
    const clash = await Appointment.findOne({
      doctorId,
      date: day,
      timeSlot,
      status: { $ne: 'cancelled' },
    });
    if (clash) {
      return res.status(409).json({ success: false, message: 'This slot is already booked for the selected doctor.' });
    }

    // (c) Fee is computed on the server; any fee sent by the client is ignored.
    const fee = computeFee(doctor.consultationFee, visitType);

    const appointment = await Appointment.create({
      appointmentNo: generateAppointmentNo(),
      patientId: req.user.id,
      doctorId,
      date: day,
      timeSlot,
      visitType,
      fee,
      status: 'booked',
    });

    // (Task 5c) Fire-and-forget: emit AFTER the save, do NOT await the
    // reminder. The 201 goes out immediately; the listener runs in the background.
    appointmentEvents.emit('appointment-booked', {
      appointmentNo: appointment.appointmentNo,
      doctorName: doctor.name,
      date: day.toISOString().slice(0, 10),
      timeSlot,
    });

    const populated = await appointment.populate('doctorId', 'name specialization');
    return res.status(201).json({ success: true, data: populated });
  } catch (err) {
    return next(err);
  }
});

// GET /api/v1/appointments/my — patient only.
// Filtered by the logged-in user, newest date first, doctor populated.
router.get('/my', authGuard, authorize('patient'), async (req, res, next) => {
  try {
    const appointments = await Appointment.find({ patientId: req.user.id })
      .sort({ date: -1 })
      .populate('doctorId', 'name specialization')
      .lean();
    return res.status(200).json({ success: true, data: appointments });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/appointments/:id/cancel — owner only.
// Only allowed while status is 'booked' (else 400); a cancelled slot
// can be booked again because the clash check ignores cancelled rows.
router.patch('/:id/cancel', authGuard, authorize('patient'), async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found.' });
    }
    if (String(appointment.patientId) !== String(req.user.id)) {
      return res.status(403).json({ success: false, message: 'You can only cancel your own appointments.' });
    }
    if (appointment.status !== 'booked') {
      return res.status(400).json({ success: false, message: `Cannot cancel an appointment with status '${appointment.status}'.` });
    }

    appointment.status = 'cancelled';
    await appointment.save();
    const populated = await appointment.populate('doctorId', 'name specialization');
    return res.status(200).json({ success: true, data: populated });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/appointments/:id/status — doctor only.
// Forward-only: booked -> checked-in -> in-consultation -> completed.
// Any backward or skipped move returns 400.
router.patch('/:id/status', authGuard, authorize('doctor'), async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!STATUS_ORDER.includes(status)) {
      return res.status(400).json({ success: false, message: `status must be one of: ${STATUS_ORDER.join(', ')}.` });
    }

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found.' });
    }
    if (appointment.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot move a cancelled appointment.' });
    }

    const currentIdx = STATUS_ORDER.indexOf(appointment.status);
    const nextIdx = STATUS_ORDER.indexOf(status);
    if (nextIdx !== currentIdx + 1) {
      return res.status(400).json({
        success: false,
        message: `Invalid status transition: '${appointment.status}' can only move to '${STATUS_ORDER[currentIdx + 1]}'.`,
      });
    }

    appointment.status = status;
    await appointment.save();
    const populated = await appointment.populate('doctorId', 'name specialization');
    return res.status(200).json({ success: true, data: populated });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
