// MediSlot API — Cloudflare Worker + D1.
// Replaces the Express/Mongo backend for the public site.
// Base: https://medislot-api.<subdomain>.workers.dev/api/v1
//
// Auth: PBKDF2 (WebCrypto SubtleCrypto, 100k iterations, SHA-256,
// random 16-byte salt, stored as base64(salt)$base64(hash)).
// JWT: HMAC-SHA256 via WebCrypto, payload {id, role, doctorId}, 1h.
// Zego kit token (token04), byte-for-byte the format the official
// ZegoUIKitPrebuilt.generateKitTokenForTest produces (same as the
// private artifact's generateZegoKitToken): AES-CBC encrypt
// JSON({app_id, user_id, nonce, ctime, expire}) with the ServerSecret
// as the AES key (16/24/32 bytes), random 16-char IV, packed as a
// 28-byte header (expire at offset 4, iv length at 8, iv at 10,
// cipher length at 26, cipher at 28), then
// token = '04' + base64(packed) + '#' + base64(JSON({userID, roomID,
// userName: encodeURIComponent(userName), appID})).
//
// The '#' + meta part is REQUIRED: ZegoUIKitPrebuilt.create() parses
// the kit token with Ke(), which only understands tokens containing
// '#'. The earlier HMAC-SHA256 token had no '#', so Ke() returned
// undefined, WA.getInstance() returned undefined, WA._zg was
// undefined, and new Ha() crashed on this.express.getVersion() —
// "Cannot read properties of undefined (reading 'getVersion')".
// The Zego server secret is NEVER returned; if env
// ZEGO_SERVER_SECRET is absent the video-token endpoint returns 503.

const ZEGO_APP_ID = 1515020932;
const TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];
const STATUS_ORDER = ['booked', 'checked-in', 'in-consultation', 'completed'];
const ALLOWED_ORIGINS = ['https://medislot.pages.dev', 'http://localhost:5173'];

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64encode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function b64decode(str) {
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function b64urlEncode(bytes) {
  return b64encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return b64decode(str);
}
function jsonB64url(obj) {
  return b64urlEncode(enc.encode(JSON.stringify(obj)));
}

async function hmacSha256Hex(keyStr, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- Passwords: PBKDF2, 100k iterations, SHA-256, 32-byte output ---
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `${b64encode(salt)}$${b64encode(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  try {
    const [saltB64, hashB64] = stored.split('$');
    if (!saltB64 || !hashB64) return false;
    const salt = b64decode(saltB64);
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
    return b64encode(new Uint8Array(bits)) === hashB64;
  } catch {
    return false;
  }
}

// --- JWT: HMAC-SHA256, 1h ---
async function signJwt(env, payload) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const full = { ...payload, iat: now, exp: now + 3600 };
  const data = `${jsonB64url(header)}.${jsonB64url(full)}`;
  const key = await crypto.subtle.importKey('raw', enc.encode(env.JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return `${data}.${b64urlEncode(new Uint8Array(sig))}`;
}
async function verifyJwt(env, token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [h, p, s] = parts;
    const key = await crypto.subtle.importKey('raw', enc.encode(env.JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('HMAC', key, b64urlDecode(s), enc.encode(`${h}.${p}`));
    if (!ok) return null;
    const payload = JSON.parse(dec.decode(b64urlDecode(p)));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// --- Zego kit token (token04, see header comment) ---
async function generateZegoKitToken(appId, serverSecret, roomId, userId, userName) {
  const now = Math.floor(Date.now() / 1000);
  const expire = now + 7200;
  const info = {
    app_id: appId,
    user_id: userId,
    nonce: Math.floor(Math.random() * 2147483647),
    ctime: now,
    expire,
  };
  const keyBytes = enc.encode(serverSecret);
  if (keyBytes.length !== 16 && keyBytes.length !== 24 && keyBytes.length !== 32) {
    throw new Error('Stored ServerSecret has an invalid length.');
  }
  let ivStr = Math.random().toString().substring(2, 18);
  if (ivStr.length < 16) ivStr += ivStr.substring(0, 16 - ivStr.length);
  const iv = enc.encode(ivStr);
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['encrypt']);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, enc.encode(JSON.stringify(info)))
  );
  const packed = new Uint8Array(28 + cipher.length);
  const dv = new DataView(packed.buffer);
  dv.setInt32(4, expire, false);
  dv.setInt16(8, iv.length, false);
  packed.set(iv, 10);
  dv.setInt16(26, cipher.length, false);
  packed.set(cipher, 28);
  const meta = b64encode(
    enc.encode(JSON.stringify({ userID: userId, roomID: roomId, userName: encodeURIComponent(userName), appID: appId }))
  );
  return `04${b64encode(packed)}#${meta}`;
}

// --- Helpers ---
function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Vary': 'Origin',
  };
}
function jsonResponse(request, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
  });
}
const ok = (req, data, status = 200) => jsonResponse(req, status, { success: true, data });
const fail = (req, status, message) => jsonResponse(req, status, { success: false, message });

async function readJson(request) {
  try {
    const text = await request.text();
    if (!text) return {};
    return JSON.parse(text);
  } catch {
    return null; // invalid JSON
  }
}
async function requireAuth(request, env) {
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  return verifyJwt(env, token);
}
function requireRole(user, role) {
  return user && user.role === role;
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function normaliseDate(value) {
  if (typeof value !== 'string') return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  const parsed = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== d) return null;
  return d;
}
function newId() {
  return crypto.randomUUID();
}
function appointmentNo() {
  return `MS${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
}
function feeFor(consultationFee, visitType) {
  return visitType === 'video' ? Math.round(consultationFee * 0.8) : consultationFee;
}

// Row -> API shape. Frontend uses _id and doctorId.name, so keep both
// id and _id, and populate doctorId / patientId as objects.
function doctorOut(row) {
  if (!row) return null;
  return { _id: row.id, id: row.id, name: row.name, specialization: row.specialization, consultationFee: row.consultationFee, isAvailable: row.isAvailable === 1 };
}
async function appointmentOut(env, row) {
  const out = {
    _id: row.id, id: row.id, appointmentNo: row.appointmentNo,
    patientId: row.patientId, doctorId: row.doctorId,
    date: row.date, timeSlot: row.timeSlot, visitType: row.visitType,
    fee: row.fee, status: row.status, paymentStatus: row.paymentStatus || 'unpaid',
    transactionId: row.transactionId || null, createdAt: row.createdAt,
  };
  const doc = await env.DB.prepare('SELECT * FROM doctors WHERE id = ?').bind(row.doctorId).first();
  if (doc) out.doctorId = { _id: doc.id, id: doc.id, name: doc.name, specialization: doc.specialization };
  const pat = await env.DB.prepare('SELECT id, name, email FROM users WHERE id = ?').bind(row.patientId).first();
  if (pat) out.patientId = { _id: pat.id, id: pat.id, name: pat.name, email: pat.email };
  return out;
}
function userOut(row) {
  return { id: row.id, name: row.name, email: row.email, role: row.role, doctorId: row.doctorId || null };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;
    // Strip /api/v1 prefix; also accept bare paths for robustness.
    let path = url.pathname.replace(/^\/api\/v1/, '') || '/';
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

    // CORS preflight (no auth needed).
    if (method === 'OPTIONS') {
      const res = new Response(null, { status: 204, headers: corsHeaders(request) });
      console.log(`[${method}] [${path}] [204]`);
      return res;
    }

    let status = 200;
    let response;
    try {
      response = await route(request, env, method, path);
      status = response.status;
    } catch (err) {
      console.error('Unhandled error:', err && err.message ? err.message : err);
      response = fail(request, 500, 'Internal server error.');
      status = 500;
    }
    console.log(`[${method}] [${path}] [${status}]`);
    return response;
  },
};

async function route(request, env, method, path) {
  const db = env.DB;

  // GET /health
  if (method === 'GET' && path === '/health') {
    return jsonResponse(request, 200, { success: true, message: 'MediSlot API is running.' });
  }

  // POST /auth/register
  if (method === 'POST' && path === '/auth/register') {
    const body = await readJson(request);
    if (body === null) return fail(request, 400, 'Invalid JSON body.');
    const { name, email, password, phone } = body;
    if (!name || typeof name !== 'string' || !name.trim()) return fail(request, 400, 'name is required.');
    if (!email || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email)) return fail(request, 400, 'A valid email is required.');
    if (!password || typeof password !== 'string' || !password.length) return fail(request, 400, 'password is required.');
    if (!phone || !/^[0-9]{10}$/.test(String(phone))) return fail(request, 400, 'Phone must be a 10-digit number.');
    const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email.toLowerCase()).first();
    if (existing) return fail(request, 409, 'An account with this email already exists.');
    const password_hash = await hashPassword(password);
    const id = newId();
    await db.prepare('INSERT INTO users (id, name, email, password_hash, phone, role, doctorId) VALUES (?, ?, ?, ?, ?, ?, NULL)')
      .bind(id, name.trim(), email.toLowerCase(), password_hash, String(phone), 'patient').run();
    return jsonResponse(request, 201, { success: true, data: { id, name: name.trim(), email: email.toLowerCase(), role: 'patient' } });
  }

  // POST /auth/login
  if (method === 'POST' && path === '/auth/login') {
    const body = await readJson(request);
    if (body === null) return fail(request, 400, 'Invalid JSON body.');
    const { email, password } = body;
    if (!email || !password) return fail(request, 400, 'email and password are required.');
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').bind(String(email).toLowerCase()).first();
    if (!user) return fail(request, 401, 'Invalid email or password.');
    if (!(await verifyPassword(String(password), user.password_hash))) return fail(request, 401, 'Invalid email or password.');
    const token = await signJwt(env, { id: user.id, role: user.role, doctorId: user.doctorId || null });
    return jsonResponse(request, 200, { success: true, token, data: userOut(user) });
  }

  // GET /auth/me
  if (method === 'GET' && path === '/auth/me') {
    const user = await requireAuth(request, env);
    if (!user) return fail(request, 401, 'Invalid or expired token.');
    const row = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    if (!row) return fail(request, 401, 'Invalid or expired token.');
    return ok(request, userOut(row));
  }

  // GET /doctors (public)
  if (method === 'GET' && path === '/doctors') {
    const { results } = await db.prepare('SELECT * FROM doctors ORDER BY name ASC').all();
    return ok(request, results.map(doctorOut));
  }

  // PATCH /doctors/:id — doctor only, only their own linked doctorId
  {
    const m = path.match(/^\/doctors\/([^/]+)$/);
    if (method === 'PATCH' && m) {
      const user = await requireAuth(request, env);
      if (!user) return fail(request, 401, 'Invalid or expired token.');
      if (!requireRole(user, 'doctor')) return fail(request, 403, 'Only doctors can update a doctor.');
      if (user.doctorId !== m[1]) return fail(request, 403, 'You can only update your own doctor profile.');
      const doc = await db.prepare('SELECT * FROM doctors WHERE id = ?').bind(m[1]).first();
      if (!doc) return fail(request, 404, 'Doctor not found.');
      const body = await readJson(request);
      if (body === null) return fail(request, 400, 'Invalid JSON body.');
      const isAvailable = typeof body.isAvailable === 'boolean' ? body.isAvailable : !doc.isAvailable;
      await db.prepare('UPDATE doctors SET isAvailable = ? WHERE id = ?').bind(isAvailable ? 1 : 0, m[1]).run();
      const updated = await db.prepare('SELECT * FROM doctors WHERE id = ?').bind(m[1]).first();
      return ok(request, doctorOut(updated));
    }
  }

  // POST /appointments — patient only
  if (method === 'POST' && path === '/appointments') {
    const user = await requireAuth(request, env);
    if (!user) return fail(request, 401, 'Invalid or expired token.');
    if (!requireRole(user, 'patient')) return fail(request, 403, 'Only patients can book appointments.');
    const body = await readJson(request);
    if (body === null) return fail(request, 400, 'Invalid JSON body.');
    const { doctorId, date, timeSlot } = body;
    const visitType = body.visitType === undefined ? 'in-person' : body.visitType;
    if (!doctorId || typeof doctorId !== 'string') return fail(request, 400, 'doctorId is required.');
    const day = normaliseDate(date);
    if (!day) return fail(request, 400, 'date must be a valid date.');
    if (day < todayStr()) return fail(request, 400, 'date cannot be in the past.');
    if (!TIME_SLOTS.includes(timeSlot)) return fail(request, 400, `timeSlot must be one of: ${TIME_SLOTS.join(', ')}.`);
    if (!['in-person', 'video'].includes(visitType)) return fail(request, 400, 'visitType must be in-person or video.');
    const doctor = await db.prepare('SELECT * FROM doctors WHERE id = ?').bind(doctorId).first();
    if (!doctor) return fail(request, 400, 'Doctor not found.');
    if (doctor.isAvailable !== 1) return fail(request, 400, 'Doctor is not available for booking.');
    const clash = await db.prepare(
      "SELECT id FROM appointments WHERE doctorId = ? AND date = ? AND timeSlot = ? AND status != 'cancelled'")
      .bind(doctorId, day, timeSlot).first();
    if (clash) return fail(request, 409, 'This slot is already booked for the selected doctor.');
    const fee = feeFor(doctor.consultationFee, visitType);
    const id = newId();
    const no = appointmentNo();
    const createdAt = new Date().toISOString();
    await db.prepare(
      'INSERT INTO appointments (id, appointmentNo, patientId, doctorId, date, timeSlot, visitType, fee, status, paymentStatus, transactionId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)')
      .bind(id, no, user.id, doctorId, day, timeSlot, visitType, fee, 'booked', 'unpaid', createdAt).run();
    const row = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(id).first();
    return jsonResponse(request, 201, { success: true, data: await appointmentOut(env, row) });
  }

  // GET /appointments/my — patient only, own only, newest first
  if (method === 'GET' && path === '/appointments/my') {
    const user = await requireAuth(request, env);
    if (!user) return fail(request, 401, 'Invalid or expired token.');
    if (!requireRole(user, 'patient')) return fail(request, 403, 'Only patients can view their appointments.');
    const { results } = await db.prepare(
      'SELECT * FROM appointments WHERE patientId = ? ORDER BY date DESC, timeSlot DESC, createdAt DESC')
      .bind(user.id).all();
    const data = [];
    for (const row of results) data.push(await appointmentOut(env, row));
    return ok(request, data);
  }

  // GET /appointments/doctor — doctor only, only own doctorId
  if (method === 'GET' && path === '/appointments/doctor') {
    const user = await requireAuth(request, env);
    if (!user) return fail(request, 401, 'Invalid or expired token.');
    if (!requireRole(user, 'doctor')) return fail(request, 403, 'Only doctors can view the doctor queue.');
    if (!user.doctorId) return fail(request, 403, 'No doctor profile is linked to this account.');
    const { results } = await db.prepare(
      'SELECT * FROM appointments WHERE doctorId = ? ORDER BY date DESC, timeSlot DESC, createdAt DESC')
      .bind(user.doctorId).all();
    const data = [];
    for (const row of results) data.push(await appointmentOut(env, row));
    return ok(request, data);
  }

  // PATCH /appointments/:id/cancel — patient owner only, only when booked
  {
    const m = path.match(/^\/appointments\/([^/]+)\/cancel$/);
    if (method === 'PATCH' && m) {
      const user = await requireAuth(request, env);
      if (!user) return fail(request, 401, 'Invalid or expired token.');
      if (!requireRole(user, 'patient')) return fail(request, 403, 'Only patients can cancel appointments.');
      const row = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      if (!row) return fail(request, 404, 'Appointment not found.');
      if (row.patientId !== user.id) return fail(request, 403, 'You can only cancel your own appointments.');
      if (row.status !== 'booked') return fail(request, 400, `Cannot cancel an appointment with status '${row.status}'.`);
      await db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").bind(m[1]).run();
      const updated = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      return ok(request, await appointmentOut(env, updated));
    }
  }

  // PATCH /appointments/:id/status — doctor only, own doctor's appointment, forward-only
  {
    const m = path.match(/^\/appointments\/([^/]+)\/status$/);
    if (method === 'PATCH' && m) {
      const user = await requireAuth(request, env);
      if (!user) return fail(request, 401, 'Invalid or expired token.');
      if (!requireRole(user, 'doctor')) return fail(request, 403, 'Only doctors can update appointment status.');
      const body = await readJson(request);
      if (body === null) return fail(request, 400, 'Invalid JSON body.');
      const { status } = body;
      if (!STATUS_ORDER.includes(status)) return fail(request, 400, `status must be one of: ${STATUS_ORDER.join(', ')}.`);
      const row = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      if (!row) return fail(request, 404, 'Appointment not found.');
      if (row.doctorId !== user.doctorId) return fail(request, 403, 'You can only update appointments for your own patients.');
      if (row.status === 'cancelled') return fail(request, 400, 'Cannot move a cancelled appointment.');
      const cur = STATUS_ORDER.indexOf(row.status);
      const next = STATUS_ORDER.indexOf(status);
      if (next !== cur + 1) {
        return fail(request, 400, `Invalid status transition: '${row.status}' can only move to '${STATUS_ORDER[cur + 1]}'.`);
      }
      await db.prepare('UPDATE appointments SET status = ? WHERE id = ?').bind(status, m[1]).run();
      const updated = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      return ok(request, await appointmentOut(env, updated));
    }
  }

  // POST /appointments/:id/pay — patient owner only, dummy gateway
  {
    const m = path.match(/^\/appointments\/([^/]+)\/pay$/);
    if (method === 'POST' && m) {
      const user = await requireAuth(request, env);
      if (!user) return fail(request, 401, 'Invalid or expired token.');
      if (!requireRole(user, 'patient')) return fail(request, 403, 'Only patients can pay for appointments.');
      const body = await readJson(request);
      if (body === null) return fail(request, 400, 'Invalid JSON body.');
      const { method: payMethod, cardNumber, fail: failFlag } = body;
      if (payMethod !== undefined && !['card', 'upi', 'wallet'].includes(payMethod)) {
        return fail(request, 400, "method must be one of: card, upi, wallet.");
      }
      const row = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      if (!row) return fail(request, 404, 'Appointment not found.');
      if (row.patientId !== user.id) return fail(request, 403, 'You can only pay for your own appointments.');
      const shouldFail = failFlag === true || (typeof cardNumber === 'string' && cardNumber.endsWith('0002'));
      if (shouldFail) {
        await db.prepare("UPDATE appointments SET paymentStatus = 'failed' WHERE id = ?").bind(m[1]).run();
        return jsonResponse(request, 402, { success: false, message: 'Payment failed (dummy gateway).', paymentStatus: 'failed' });
      }
      const transactionId = `PAY${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
      await db.prepare("UPDATE appointments SET paymentStatus = 'paid', transactionId = ? WHERE id = ?").bind(transactionId, m[1]).run();
      const updated = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      return ok(request, await appointmentOut(env, updated));
    }
  }

  // POST /appointments/:id/video-token — patient owner OR doctor of that appointment
  {
    const m = path.match(/^\/appointments\/([^/]+)\/video-token$/);
    if (method === 'POST' && m) {
      const user = await requireAuth(request, env);
      if (!user) return fail(request, 401, 'Invalid or expired token.');
      const row = await db.prepare('SELECT * FROM appointments WHERE id = ?').bind(m[1]).first();
      if (!row) return fail(request, 404, 'Appointment not found.');
      const isOwner = user.role === 'patient' && row.patientId === user.id;
      const isDoctor = user.role === 'doctor' && row.doctorId === user.doctorId;
      if (!isOwner && !isDoctor) return fail(request, 403, 'You do not have access to this appointment.');
      if (row.visitType !== 'video') return fail(request, 400, 'Video token is only available for video appointments.');
      if (!env.ZEGO_SERVER_SECRET) return fail(request, 503, 'Video is not configured yet.');
      const caller = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
      const token = await generateZegoKitToken(ZEGO_APP_ID, env.ZEGO_SERVER_SECRET, row.appointmentNo, user.id, caller ? caller.name : user.id);
      return ok(request, { token, appId: ZEGO_APP_ID, roomId: row.appointmentNo });
    }
  }

  return fail(request, 404, 'Not found.');
}
