const mongoose = require('mongoose');

const TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];
const VISIT_TYPES = ['in-person', 'video'];

// Validates the POST /appointments body BEFORE any database call.
// 400 on the first problem found.
function validateAppointment(req, res, next) {
  const { doctorId, date, timeSlot, visitType } = req.body;

  if (!doctorId || !mongoose.isValidObjectId(doctorId)) {
    return res.status(400).json({ success: false, message: 'doctorId must be a valid ObjectId.' });
  }

  if (!date || Number.isNaN(Date.parse(date))) {
    return res.status(400).json({ success: false, message: 'date must be a valid date.' });
  }

  // Compare at day level (midnight UTC) so "today" is allowed but yesterday is not.
  const day = new Date(date);
  day.setUTCHours(0, 0, 0, 0);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (day < today) {
    return res.status(400).json({ success: false, message: 'date cannot be in the past.' });
  }

  if (!TIME_SLOTS.includes(timeSlot)) {
    return res.status(400).json({ success: false, message: `timeSlot must be one of: ${TIME_SLOTS.join(', ')}.` });
  }

  if (visitType !== undefined && !VISIT_TYPES.includes(visitType)) {
    return res.status(400).json({ success: false, message: 'visitType must be in-person or video.' });
  }

  return next();
}

module.exports = validateAppointment;
