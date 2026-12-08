/**
 * Evidence run for README Task 5(b) + 5(c).
 * - GET /doctors 3x MISS / 3x HIT timings (cache invalidated between
 *   MISS runs by toggling a doctor, which deletes the 'doctors:all' key).
 * - Books one appointment and waits 3.5 s so the [REMINDER] done line
 *   is captured AFTER the requestLogger line for POST /appointments.
 *
 * Usage: node test/evidence.test.js   (uses mongodb-memory-server)
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const PORT = 5002;

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  process.env.JWT_SECRET = 'evidence-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.PORT = String(PORT);

  const app = require('../server');
  const connectDB = require('../src/config/db');
  await connectDB();

  const Doctor = require('../src/models/Doctor');
  const User = require('../src/models/User');
  const [doc] = await Doctor.insertMany([
    { name: 'Dr. Ananya Shah', specialization: 'Cardiology', consultationFee: 500, isAvailable: true },
  ]);
  const docUser = await User.create({
    name: 'Dr User', email: 'doctor@test.com',
    password: await bcrypt.hash('docpass123', 10), phone: '9999999999', role: 'doctor',
  });
  const patient = await User.create({
    name: 'Pat', email: 'pat@test.com',
    password: await bcrypt.hash('secret123', 10), phone: '9876543210', role: 'patient',
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(PORT, () => resolve(s));
  });
  const base = `http://127.0.0.1:${PORT}/api/v1`;
  const login = async (email, password) => {
    const r = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    return (await r.json()).token;
  };
  const docToken = await login('doctor@test.com', 'docpass123');
  const patToken = await login('pat@test.com', 'secret123');

  // --- Task 5(b): 3 MISS + 3 HIT timings ---
  const miss = [];
  const hit = [];
  for (let i = 0; i < 3; i++) {
    let t = Date.now();
    let r = await fetch(`${base}/doctors`);
    miss.push({ ms: Date.now() - t, cache: r.headers.get('x-cache') });
    t = Date.now();
    r = await fetch(`${base}/doctors`);
    hit.push({ ms: Date.now() - t, cache: r.headers.get('x-cache') });
    // invalidate the cache so the next round is a MISS again
    await fetch(`${base}/doctors/${doc._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${docToken}` },
      body: JSON.stringify({ isAvailable: true }),
    });
  }
  console.log('--- CACHE TIMINGS (Task 5b) ---');
  miss.forEach((m, i) => console.log(`MISS ${i + 1}: ${m.ms}ms (X-Cache=${m.cache})`));
  hit.forEach((h, i) => console.log(`HIT  ${i + 1}: ${h.ms}ms (X-Cache=${h.cache})`));
  const avg = (a) => (a.reduce((s, x) => s + x.ms, 0) / a.length).toFixed(1);
  console.log(`Average MISS: ${avg(miss)}ms | Average HIT: ${avg(hit)}ms`);

  // --- Task 5(c): reminder ordering ---
  console.log('--- REMINDER ORDERING (Task 5c) ---');
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const r = await fetch(`${base}/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patToken}` },
    body: JSON.stringify({ doctorId: doc._id, date: tomorrow.toISOString().slice(0, 10), timeSlot: '10:00', visitType: 'in-person' }),
  });
  console.log(`booking response: ${r.status}`);
  await new Promise((resolve) => setTimeout(resolve, 3500)); // wait for the 2 s reminder
  console.log('--- end of evidence run ---');

  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
  process.exit(0);
}

main().catch((err) => {
  console.error('Evidence run crashed:', err);
  process.exit(1);
});
