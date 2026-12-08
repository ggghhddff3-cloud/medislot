# MediSlot — Cloudflare Workers + D1 backend

Replaces the Express/Mongo backend for the public site. The frontend
(`~/workspace/medislot/frontend`) and the Express backend
(`~/workspace/medislot/backend`) were **not** edited.

## Live endpoints

- **Worker:** `medislot-api`
- **Base URL:** `https://medislot-api.ggghhddff3.workers.dev/api/v1`
- **D1 database:** `medislot-db`
- **D1 database id:** `45d7ce57-b5fe-4c8e-bfaf-e64f60126e52`
- **Workers.dev subdomain:** `ggghhddff3` (already existed on the account)
- **Compatibility date:** `2026-12-01`
- **JWT_SECRET:** set as a Workers secret — **yes** (generated randomly
  inside the deploy helper; the value was never printed, stored, or put
  in any file). Rotate it with the helper:
  `workers-set-jwt-secret --account <id> --name medislot-api`.
- **ZEGO_SERVER_SECRET:** **set** (2026-12-08, via the Cloudflare
  secrets API, value read from stdin only — never printed, stored, or
  put in any file). The video-token endpoint now mints kit tokens:
  verified live, `POST /appointments/a-p1/video-token` as the demo
  patient returns HTTP 200 with a `04…` kit token for AppID
  1515020932, room `MS2026120901`. No redeploy was needed to pick the
  secret up.
- **2026-12-08 video fix:** the first token format was wrong — an
  HMAC-SHA256 token with no `#meta` part — and Join video crashed
  with `Cannot read properties of undefined (reading 'getVersion')`
  (see Crypto notes). The Worker was rewritten to the correct AES
  token04 format (same as the private site), redeployed
  (`bfa398ec80a04560827269b2c29d7a32`), and the frontend was rebuilt
  with the pinned SDK 2.18.5 + OneONoneCall and redeployed to Pages
  (`59241049-b328-4eee-87ef-63d4ff42f4f1`). Live token re-verified
  after the fix: `04…#…`, meta parses to appID 1515020932, room
  `MS2026120901`, userID `u-patient`. A live browser Join test is
  still needed to confirm the Zego pre-join UI appears (the token
  now parses, which was the exact crash point).

## Files

- `worker.js` — the whole API (single ES module, D1 binding named `DB`).
- `schema.sql` — D1 tables + indexes.
- `seed.sql` — doctors, demo users, dummy appointments (see below).
- `README.md` — this file. **No secrets in any file in this folder.**
  The seed file contains only PBKDF2 hashes of the demo passwords
  (salted, 100k iterations), never the passwords in plain text beyond
  the demo login names documented below.

## API contract (implemented)

- `GET /health` → `{success:true, message}`
- `POST /auth/register` `{name,email,password,phone}` → 201
  `{success:true, data:{id,name,email,role}}`; role is always
  `patient`; duplicate email 409; bad name/email/password/phone
  (10-digit) 400.
- `POST /auth/login` → `{success:true, token, data:{id,name,email,role,doctorId}}`;
  wrong credentials 401.
- `GET /auth/me` (Bearer) → user; invalid token 401.
- `GET /doctors` (public) → `[{_id,name,specialization,consultationFee,isAvailable}]`
- `PATCH /doctors/:id` — doctor only, only their own linked `doctorId`
  (403 otherwise); body `{isAvailable}` or toggles; 404 if missing.
- `POST /appointments` — patient only; validates `doctorId`, date
  (valid, not past, stored `YYYY-MM-DD`), `timeSlot` in
  `09:00,09:30,10:00,10:30,11:00,11:30,12:00,12:30`, `visitType`
  `in-person|video` (400 otherwise); doctor missing/not available 400;
  clash (same doctor+date+slot, status != cancelled) 409; fee is
  server-side — video = `round(consultationFee*0.8)`, client fee ignored;
  `appointmentNo` = `MS` + timestamp + random; 201 with `doctorId`
  populated `{name,specialization}`.
- `GET /appointments/my` — patient only, own only, newest date first,
  doctor populated.
- `GET /appointments/doctor` — doctor only, only appointments whose
  `doctorId` == caller's linked `doctorId`, newest first, patient
  populated `{name,email}`.
- `PATCH /appointments/:id/cancel` — patient owner only (403 otherwise),
  only when `booked` (400 otherwise).
- `PATCH /appointments/:id/status` — doctor only, only own doctor's
  appointment (403 otherwise), forward-only
  `booked → checked-in → in-consultation → completed` (400 otherwise).
- `POST /appointments/:id/pay` — patient owner only (403 otherwise);
  body `{method:'card'|'upi'|'wallet', cardNumber?, fail?}`.
  `fail==true` or `cardNumber` ending `0002` → 402
  `{success:false, message:'Payment failed (dummy gateway).', paymentStatus:'failed'}`
  and `paymentStatus` set to `failed`. Otherwise `paymentStatus:'paid'`,
  `transactionId:'PAY'+timestamp+random`. No real money.
- `POST /appointments/:id/video-token` — patient owner OR doctor of that
  appointment only (403 otherwise), only if `visitType=='video'`
  (400 otherwise). Secret missing → 503 (see above). If set, mints a
  ZegoCloud **kit token** for AppID `1515020932`, `roomID=appointmentNo`,
  `userID`=user id, `userName`=user name, returns
  `{success:true, data:{token, appId:1515020932, roomId:appointmentNo}}`.
  The secret is never returned.
- All errors are `{success:false, message}` with no stack traces.
- CORS allows `https://medislot.pages.dev` and `http://localhost:5173`,
  headers `Authorization, Content-Type`. Every request is logged with
  `console.log [METHOD] [PATH] [STATUS]`.

## Crypto notes

- **Passwords:** WebCrypto PBKDF2, random 16-byte salt, 100,000
  iterations, SHA-256, 32-byte output, stored as
  `base64(salt)$base64(hash)`. bcrypt is not available in Workers.
  The seed hashes were generated with the identical parameters
  (Python `hashlib.pbkdf2_hmac`), so demo logins verify in the Worker.
- **JWT:** HMAC-SHA256 via WebCrypto, payload `{id, role, doctorId}`,
  1-hour expiry, secret from env `JWT_SECRET`.
- **Zego kit token** (token04, ZegoUIKitPrebuilt
  `generateKitTokenForTest` algorithm, same as the private site):
  AES-CBC encrypt JSON `{app_id, user_id, nonce, ctime, expire}`
  with the ServerSecret as the AES key (32 bytes), random 16-char
  IV, packed as a 28-byte header (expire at offset 4, IV length at
  8, IV at 10, cipher length at 26, cipher at 28), then
  token = `'04' + base64(packed) + '#' + base64(JSON({userID,
  roomID, userName: encodeURIComponent(userName), appID}))`,
  2-hour expiry. The `'#' + base64(meta)` part is REQUIRED:
  `ZegoUIKitPrebuilt.create()` parses the token with `Ke()`, which
  only understands tokens containing `'#'`. The first version used
  an HMAC-SHA256 token with no `'#'`, so `Ke()` returned undefined,
  `WA.getInstance()` returned undefined, `WA._zg` was undefined,
  and the SDK crashed in `new Ha()` on `this.express.getVersion()`
  — `Cannot read properties of undefined (reading 'getVersion')`
  when tapping Join video. Fixed 2026-12-08; live token verified
  after the fix (see Live endpoints above).

## Seed data (verified in D1 before live tests)

- **Doctors (4):** d1 Dr. Ananya Shah, Cardiology, ₹500, available;
  d2 Dr. Rohan Mehta, Orthopedics, ₹400, available; d3 Dr. Kavya Patel,
  Dermatology, ₹600, **not available**; d4 Dr. Priya Sharma,
  General Medicine, ₹800, available.
- **Users (4):** Demo Patient `patient@medislot.demo` / `patient123`
  (phone 9876543210); Dr. Priya Sharma `doctor@medislot.demo` /
  `doctor123` (role `doctor`, `doctorId` d4); Aarav Patel
  `aarav@medislot.demo` / `aarav123`; Meera Nair
  `meera@medislot.demo` / `meera123`.
- **Appointments (7):** demo patient has exactly 5 — booked video with
  Priya (2026-12-09 09:00, ₹640), booked in-person with Ananya
  (2026-12-09 10:00, ₹500), checked-in with Rohan (2026-12-10 11:00,
  ₹400), completed with Priya (2026-12-12 09:30, ₹800), cancelled with
  Ananya (2026-12-13 12:00, ₹500). Priya (d4) has exactly 4 in total:
  the two demo-patient ones above plus Aarav checked-in (2026-12-10
  10:00) and Meera in-consultation video (2026-12-11 11:00, ₹640).
  All dates are in Dec 2026, in the future at seed time.

## Deploy / reproduce

Helper (extended for this task — D1 + Workers commands added, no
secrets printed): `~/workspace/custom-connectors/custom.cloudflare/bin/cloudflare.py`
(new subcommands: `d1-create`, `d1-list`, `d1-query --sql/--file`,
`workers-deploy`, `workers-set-jwt-secret`, `workers-subdomain`,
`workers-enable-subdomain`, `workers-script-subdomain`, `workers-list`).
The account email is passed as `--email` per call, never stored.

```bash
# 1. Create the D1 database
python3 .../cloudflare.py --email <account-email> d1-create --account <account-id> --name medislot-db
# 2. Schema + seed (run schema.sql first, then seed.sql)
python3 .../cloudflare.py --email <account-email> d1-query --account <account-id> --database <d1-id> --file schema.sql
python3 .../cloudflare.py --email <account-email> d1-query --account <account-id> --database <d1-id> --file seed.sql
# 3. Upload the Worker (multipart: metadata main_module worker.js,
#    D1 binding named DB, compatibility_date 2026-12-01)
python3 .../cloudflare.py --email <account-email> workers-deploy --account <account-id> --name medislot-api --script worker.js --d1-id <d1-id>
# 4. Set the JWT secret (generated inside the helper, never printed)
python3 .../cloudflare.py --email <account-email> workers-set-jwt-secret --account <account-id> --name medislot-api
# 5. Enable workers.dev for this script (POST, not PUT — PUT returns 405
#    "Method not allowed for this authentication scheme" on this key)
python3 .../cloudflare.py --email <account-email> workers-script-subdomain --account <account-id> --name medislot-api
```

Gotchas found during this deploy: (a) a freshly API-uploaded Worker
has workers.dev **disabled** for that script even though the account
subdomain exists — the first health check returned Cloudflare error
`1042` until step 5 was done; (b) the subdomain endpoint needs POST,
not PUT.

## Live test results (2026-12-08, curl, all as expected)

Base `https://medislot-api.ggghhddff3.workers.dev/api/v1`.

| # | Test | Result |
|---|------|--------|
| 1 | `GET /health` | 200 `{success:true, message:"MediSlot API is running."}` |
| 2 | Login demo patient `patient@medislot.demo` / `patient123` | 200, token issued, `role:patient` |
| 3 | Login wrong password | 401 `Invalid email or password.` |
| 4 | `GET /auth/me` (patient token) | 200, demo patient, `doctorId:null` |
| 5 | `GET /doctors` | 200, 4 doctors; Kavya `isAvailable:false` |
| 6 | Register new patient `testuser@medislot.demo` | 201; duplicate 409; invalid email/phone 400 |
| 7 | Doctor login + `GET /appointments/doctor` (before new bookings) | 200, **exactly 4** Priya appointments, patients populated (Demo Patient, Aarav Patel, Meera Nair) |
| 8 | Doctor PATCH status on Ananya's appointment `a-d1` | 403 (cross-doctor) |
| 9 | Doctor PATCH `/doctors/d1` as Priya | 403 (not own profile) |
| 10 | Doctor PATCH `/doctors/d4` `{isAvailable:true}` | 200, Priya still available |
| 11 | Book video, Ananya d1, 2026-12-15 09:00 | 201, fee **₹400** (500×0.8), client fee ignored, `doctorId` populated |
| 12 | Same slot again | 409 slot already booked |
| 13 | Book in-person, Priya d4, 2026-12-15 09:00 | 201, fee **₹800** |
| 14 | Book unavailable doctor d3 / past date 2020-01-01 | 400 / 400 |
| 15 | `GET /appointments/my` (demo patient) | 200, 7 (5 seed + 2 new), newest first |
| 16 | Doctor status `booked → checked-in` on new Priya booking | 200; skip to `completed` 400 |
| 17 | Pay new video booking, card ending `0002` | **402** `Payment failed (dummy gateway).`, `paymentStatus:'failed'` |
| 18 | Pay Priya booking, `upi` | 200, `paymentStatus:'paid'`, `transactionId:'PAY…'` |
| 19 | `POST /appointments/:id/video-token` (video, owner) | **503** `Video is not configured yet.` — honest, secret not set |
| 20 | Video-token on in-person appointment | 400 (video only) |
| 21 | Cancel video booking | 200 `cancelled`; cancel again 400 |
| 22 | `GET /appointments/my` with no token | 401 |
| — | CORS preflight from `https://medislot.pages.dev` | 204, `Access-Control-Allow-Origin: https://medislot.pages.dev` |

State left by the tests (D1 now: doctors 4, users 5, appointments 9):
the test user `testuser@medislot.demo` exists; the two test bookings
are a cancelled video booking with Ananya (2026-12-15 09:00, payment
failed) and a checked-in, paid in-person booking with Priya
(2026-12-15 09:00). Seed appointments are otherwise untouched.

## Gaps / follow-ups (honest)

1. **Video is now live at the token level:** `ZEGO_SERVER_SECRET`
   is set on the `medislot-api` Worker and the video-token endpoint
   was verified live (demo patient, seeded video appointment `a-p1` →
   HTTP 200, `04…` kit token, AppID 1515020932). A live video call
   itself still needs a real browser test — the Zego CDN is blocked
   in sandboxes — and the published Pages frontend is not yet
   repointed at this Worker (see gap 2).
2. **Frontend not repointed:** the published Pages site still points
   at `localhost:5000/api/v1` (unchanged — out of scope here). To use
   this backend, rebuild the frontend with
   `VITE_API_URL=https://medislot-api.ggghhddff3.workers.dev/api/v1`
   and redeploy it to Pages.
3. **No rate limiting / refresh tokens:** JWTs are 1-hour, no refresh
   flow, no per-IP throttling — same as the Express backend.
4. **Worker logs:** request logging is `console.log` in the Worker;
   tail them with `wrangler tail` / the Cloudflare dashboard if needed
   (not wired up here — no wrangler login was used, everything went
   through the API helper).
5. **Test data left in D1:** see the state note above; re-run `seed.sql`
   to reset to the clean 4-doctor / 4-user / 7-appointment seed.
