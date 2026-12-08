const appointmentEvents = require('../events/appointmentEvents');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Simulates sending an SMS reminder (takes ~2 seconds).
// Errors are caught and logged here — a listener must NEVER crash the server.
appointmentEvents.on('appointment-booked', async (payload) => {
  try {
    console.log(
      `[REMINDER] start ${new Date().toISOString()} appointment ${payload.appointmentNo} ` +
        `| ${payload.doctorName} | ${payload.date} ${payload.timeSlot}`
    );
    await delay(2000); // simulate slow SMS gateway
    console.log(`[REMINDER] done ${new Date().toISOString()} appointment ${payload.appointmentNo} — SMS sent to patient`);
  } catch (err) {
    console.error('[REMINDER] failed:', err && err.message ? err.message : err);
  }
});

module.exports = appointmentEvents;
