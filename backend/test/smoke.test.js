/**
 * MediSlot backend smoke test (runs against an in-memory MongoDB).
 *
 * Usage:  npm run test:smoke
 * Requires: mongodb-memory-server (devDependency). It downloads a mongod
 * binary (~60 MB) on first run, so the first run needs internet.
 *
 * Covers: register (role forced to patient) -> login -> GET /doctors
 * (MISS then HIT) -> book -> duplicate slot 409 -> book unavailable doctor 400
 * -> GET /my -> cancel -> re-book cancelled slot -> status flow forward-only
 * -> PATCH doctor invalidates cache -> 401 without token.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

const PORT = 5001;
let server;
let mongod;

async function main() {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  process.env.JWT_SECRET = 'smoke-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.PORT = String(PORT);

  const app = require('../server');
  const connectDB = require('../src/config/db');
  await connectDB();

  const Doctor = require('../src/models/Doctor');
  await Doctor.insertMany([
    { name: 'Dr. Ananya Shah', specialization: 'Cardiology', consultationFee: 500, isAvailable: true },
    { name: 'Dr. Rohan Mehta', specialization: 'Orthopedics', consultationFee: 400, isAvailable: true },
    { name: 'Dr. Kavya Patel', specialization: 'Dermatology', consultationFee: 600, isAvailable: false },
  ]);

  await new Promise((resolve) => {
    server = app.listen(PORT, resolve);
  });
  const base = `http://127.0.0.1:${PORT}/api/v1`;

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  };
  const j = async (res) => {
    try {
      return await res.json();
    } catch {
      return {};
    }
  };

  try {
    // --- register: role sent by client must be ignored (always patient) ---
    let res = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Patient', email: 'patient@test.com', password: 'secret123', phone: '9876543210', role: 'admin' }),
    });
    let body = await j(res);
    check('register returns 201', res.status === 201, `status=${res.status}`);
    check('register forces role=patient (client sent admin)', body.data?.role === 'patient', `role=${body.data?.role}`);
    check('register never returns password', !JSON.stringify(body).includes('secret123') && !('password' in (body.data || {})), '');

    // duplicate email -> 409
    res = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dup', email: 'patient@test.com', password: 'secret123', phone: '9876543210' }),
    });
    check('duplicate email returns 409', res.status === 409, `status=${res.status}`);

    // bad phone -> 400 (ValidationError mapped)
    res = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bad', email: 'bad@test.com', password: 'secret123', phone: '123' }),
    });
    body = await j(res);
    check('invalid phone returns 400 with messages', res.status === 400 && Array.isArray(body.errors), `status=${res.status}`);

    // --- login ---
    res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'patient@test.com', password: 'secret123' }),
    });
    body = await j(res);
    check('login returns 200 + token', res.status === 200 && !!body.token, `status=${res.status}`);
    const token = body.token;

    res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'patient@test.com', password: 'wrongpass' }),
    });
    check('wrong password returns 401', res.status === 401, `status=${res.status}`);

    // --- doctors cache: MISS then HIT ---
    const t1 = Date.now();
    res = await fetch(`${base}/doctors`);
    const missMs = Date.now() - t1;
    body = await j(res);
    check('GET /doctors MISS', res.headers.get('x-cache') === 'MISS', `X-Cache=${res.headers.get('x-cache')} ${missMs}ms, ${body.data?.length} doctors`);
    const doctors = body.data;
    const doc1 = doctors.find((d) => d.name === 'Dr. Ananya Shah');
    const docUnavailable = doctors.find((d) => d.name === 'Dr. Kavya Patel');

    const t2 = Date.now();
    res = await fetch(`${base}/doctors`);
    const hitMs = Date.now() - t2;
    check('GET /doctors HIT', res.headers.get('x-cache') === 'HIT', `X-Cache=${res.headers.get('x-cache')} ${hitMs}ms`);
    console.log(`      cache timings: MISS ${missMs}ms, HIT ${hitMs}ms`);

    // --- book: video visit fee = 80% of 500 = 400 ---
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().slice(0, 10);
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    res = await fetch(`${base}/appointments`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ doctorId: doc1._id, date: dateStr, timeSlot: '09:00', visitType: 'video', fee: 1 }),
    });
    body = await j(res);
    check('book video visit returns 201', res.status === 201, `status=${res.status}`);
    check('video fee computed server-side = 400 (client sent fee=1, ignored)', body.data?.fee === 400, `fee=${body.data?.fee}`);
    check('appointmentNo generated (MS...)', /^MS\d+/.test(body.data?.appointmentNo || ''), body.data?.appointmentNo);
    const apptId = body.data?._id;
    const apptNo = body.data?.appointmentNo;

    // duplicate slot -> 409
    res = await fetch(`${base}/appointments`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ doctorId: doc1._id, date: dateStr, timeSlot: '09:00', visitType: 'in-person' }),
    });
    check('same doctor+date+slot returns 409', res.status === 409, `status=${res.status}`);

    // unavailable doctor -> 400
    res = await fetch(`${base}/appointments`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ doctorId: docUnavailable._id, date: dateStr, timeSlot: '10:00', visitType: 'in-person' }),
    });
    check('unavailable doctor returns 400', res.status === 400, `status=${res.status}`);

    // invalid slot -> 400 (validateAppointment, before DB)
    res = await fetch(`${base}/appointments`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ doctorId: doc1._id, date: dateStr, timeSlot: '13:00', visitType: 'in-person' }),
    });
    check('invalid timeSlot returns 400', res.status === 400, `status=${res.status}`);

    // --- GET /my ---
    res = await fetch(`${base}/appointments/my`, { headers: { Authorization: `Bearer ${token}` } });
    body = await j(res);
    check('GET /my returns own appointment with doctor populated', res.status === 200 && body.data?.length === 1 && body.data[0].doctorId?.name === 'Dr. Ananya Shah', `count=${body.data?.length}`);

    // no token -> 401
    res = await fetch(`${base}/appointments/my`);
    check('GET /my without token returns 401', res.status === 401, `status=${res.status}`);

    // --- cancel + re-book cancelled slot ---
    res = await fetch(`${base}/appointments/${apptId}/cancel`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` } });
    body = await j(res);
    check('cancel booked appointment returns 200, status=cancelled', res.status === 200 && body.data?.status === 'cancelled', `status=${res.status}`);

    res = await fetch(`${base}/appointments/${apptId}/cancel`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` } });
    check('cancel again returns 400', res.status === 400, `status=${res.status}`);

    res = await fetch(`${base}/appointments`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ doctorId: doc1._id, date: dateStr, timeSlot: '09:00', visitType: 'in-person' }),
    });
    body = await j(res);
    check('cancelled slot can be re-booked (201, fee 500 in-person)', res.status === 201 && body.data?.fee === 500, `status=${res.status} fee=${body.data?.fee}`);
    const appt2 = body.data;

    // --- status flow: doctor only, forward-only ---
    // create a doctor user directly in DB (register never creates doctors)
    const User = require('../src/models/User');
    const bcrypt = require('bcryptjs');
    const docUser = await User.create({ name: 'Dr User', email: 'doctor@test.com', password: await bcrypt.hash('docpass123', 10), phone: '9999999999', role: 'doctor' });
    res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'doctor@test.com', password: 'docpass123' }),
    });
    const docToken = (await j(res)).token;
    const docAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${docToken}` };

    res = await fetch(`${base}/appointments/${appt2._id}/status`, {
      method: 'PATCH',
      headers: docAuth,
      body: JSON.stringify({ status: 'in-consultation' }),
    });
    check('skipped status move (booked -> in-consultation) returns 400', res.status === 400, `status=${res.status}`);

    res = await fetch(`${base}/appointments/${appt2._id}/status`, {
      method: 'PATCH',
      headers: docAuth,
      body: JSON.stringify({ status: 'checked-in' }),
    });
    body = await j(res);
    check('forward move booked -> checked-in returns 200', res.status === 200 && body.data?.status === 'checked-in', `status=${res.status}`);

    res = await fetch(`${base}/appointments/${appt2._id}/status`, {
      method: 'PATCH',
      headers: docAuth,
      body: JSON.stringify({ status: 'booked' }),
    });
    check('backward move returns 400', res.status === 400, `status=${res.status}`);

    res = await fetch(`${base}/appointments/${appt2._id}/status`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ status: 'in-consultation' }),
    });
    check('patient calling doctor-only status route returns 403', res.status === 403, `status=${res.status}`);

    // --- cache invalidation on PATCH doctor ---
    res = await fetch(`${base}/doctors/${doc1._id}`, {
      method: 'PATCH',
      headers: docAuth,
      body: JSON.stringify({ isAvailable: false }),
    });
    body = await j(res);
    check('PATCH doctor toggles isAvailable', res.status === 200 && body.data?.isAvailable === false, `status=${res.status}`);

    res = await fetch(`${base}/doctors`);
    check('GET /doctors after PATCH is MISS again (cache invalidated)', res.headers.get('x-cache') === 'MISS', `X-Cache=${res.headers.get('x-cache')}`);

    // --- 404 handler ---
    res = await fetch(`${base}/no-such-route`);
    body = await j(res);
    check('unknown route returns 404 JSON, no stack', res.status === 404 && body.success === false && !body.stack, `status=${res.status}`);

    console.log(`\nReminder listener check: look above for [REMINDER] start/done lines.`);
    console.log(`The POST /appointments logger line should appear BEFORE [REMINDER] done.`);
    console.log(`Booked appointment: ${apptNo} (cancelled + re-booked as ${appt2.appointmentNo})`);
  } finally {
    const passed = results.filter((r) => r.ok).length;
    console.log(`\n${passed}/${results.length} smoke checks passed.`);
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    process.exit(passed === results.length ? 0 : 1);
  }
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
