require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./src/config/db');
const requestLogger = require('./src/middleware/requestLogger');
const { notFound, errorHandler } = require('./src/middleware/errorHandler');
const authRoutes = require('./src/routes/auth');
const doctorRoutes = require('./src/routes/doctors');
const appointmentRoutes = require('./src/routes/appointments');

// Register the background listener ONCE at server start (Task 5c).
require('./src/listeners/reminderListener');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Global request logger — applied to EVERY request.
app.use(requestLogger);

app.get('/api/v1/health', (req, res) => res.json({ success: true, message: 'MediSlot API is running' }));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/doctors', doctorRoutes);
app.use('/api/v1/appointments', appointmentRoutes);

// 404 handler, then the global error handler — both registered LAST.
app.use(notFound);
app.use(errorHandler);

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[SERVER] Could not connect to MongoDB:', err.message);
    console.error('[SERVER] Set MONGO_URI in .env (local MongoDB or Atlas) and restart.');
    process.exit(1);
  }
  app.listen(PORT, () => {
    console.log(`[SERVER] MediSlot API listening on http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  start();
}

module.exports = app;
