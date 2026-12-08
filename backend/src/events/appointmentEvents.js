const { EventEmitter } = require('events');

// Custom event bus for appointment-related background work.
// ONE shared instance is exported so emitters and listeners share it.
class AppointmentEvents extends EventEmitter {}

const appointmentEvents = new AppointmentEvents();

// Safety net: an 'error' event with no listener crashes Node.
// Listeners handle their own errors, but this keeps the server alive regardless.
appointmentEvents.on('error', (err) => {
  console.error('[EVENTS] appointmentEvents error:', err && err.message ? err.message : err);
});

module.exports = appointmentEvents;
