# MediSlot — Clinic Appointment Booking System

**SET B · ITUE301 · Open-Book Practical Examination · CSPIT, CHARUSAT**

A private coursework project (not published, no public link). Patients book and
track appointments, doctors move patients through the visit, and frequently
read data is served from an in-memory cache without blocking the API.

## File tree

```
medislot/
├── README.md
├── backend/                          # Express + Mongoose API (port 5000)
│   ├── package.json                  # scripts: start, dev, seed, test:smoke
│   ├── .env.example
│   ├── server.js                     # app wiring, 404 + error handler last
│   ├── src/
│   │   ├── config/db.js              # Mongoose connect (MONGO_URI)
│   │   ├── models/User.js            # collection: User
│   │   ├── models/Doctor.js          # collection: Doctor
│   │   ├── models/Appointment.js     # collection: Appointment (+ 2 indexes)
│   │   ├── middleware/requestLogger.js   # global: [METHOD] [PATH] [STATUS] [ms]
│   │   ├── middleware/authGuard.js       # Bearer JWT -> req.user {id, role}, 401
│   │   ├── middleware/authorize.js       # authorize(...roles), 403
│   │   ├── middleware/validateAppointment.js  # body checks, 400 before any DB call
│   │   ├── middleware/errorHandler.js    # 404 handler + global error handler
│   │   ├── routes/auth.js            # POST /auth/register, POST /auth/login
│   │   ├── routes/doctors.js         # GET /doctors (cached), PATCH /doctors/:id
│   │   ├── routes/appointments.js    # POST, GET /my, PATCH /:id/cancel, PATCH /:id/status
│   │   ├── events/appointmentEvents.js   # class extends EventEmitter, one shared instance
│   │   ├── listeners/reminderListener.js # 2 s simulated SMS, [REMINDER] start/done
│   │   └── seed/seed.js              # 3 doctors (one unavailable)
│   └── test/
│       ├── smoke.test.js             # 27 automated checks (mongodb-memory-server)
│       └── evidence.test.js          # cache timings + reminder ordering
└── frontend/                         # Vite + React (port 5173)
    ├── package.json                  # scripts: dev, build, preview
    ├── vite.config.js
    ├── index.html
    ├── .env.example                  # VITE_API_URL=http://localhost:5000/api/v1
    └── src/
        ├── main.jsx
        ├── App.jsx                   # routes + React.lazy DoctorPanel
        ├── styles.css
        ├── context/AuthContext.jsx   # { user, token, role } + login() / logout()
        ├── components/
        │   ├── AppointmentCard.jsx   # presentational, props + onCancel
        │   ├── NavBar.jsx            # Link-based nav, no reload
        │   └── ProtectedRoute.jsx    # no token -> /, wrong role -> /my-appointments
        └── pages/
            ├── LoginPage.jsx
            ├── BookAppointmentPage.jsx
            ├── MyAppointmentsPage.jsx
            └── DoctorPanel.jsx       # lazy-loaded, role doctor
```

## How to run locally

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env
# edit .env: MONGO_URI (local MongoDB or Atlas), JWT_SECRET (long random string)
npm run seed     # seeds 3 doctors (needs MongoDB running)
npm start        # http://localhost:5000
```

Seeded doctors:

| Name | Specialization | Fee | Available |
|---|---|---|---|
| Dr. Ananya Shah | Cardiology | ₹500 | yes |
| Dr. Rohan Mehta | Orthopedics | ₹400 | yes |
| Dr. Kavya Patel | Dermatology | ₹600 | **no** |

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env   # VITE_API_URL=http://localhost:5000/api/v1
npm run dev            # http://localhost:5173
```

### 3. Test accounts

- **Patient:** register via `POST /api/v1/auth/register` (or the Login page note).
  The register endpoint **ignores any `role` sent by the client** — new accounts
  are always `patient`.
- **Doctor:** there is no doctor sign-up. Create the account, then set the role
  directly in MongoDB (Compass / mongosh), as the exam hint requires:
  `db.users.updateOne({ email: "doctor@test.com" }, { $set: { role: "doctor" } })`
- **Admin:** same approach, `role: "admin"` (no admin routes are required by the spec).

## API — endpoints (`/api/v1/`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public | Register a patient (bcrypt hash, role always `patient`) |
| POST | `/auth/login` | Public | Verify password, JWT with `{ id, role }`, expires 1h |
| GET | `/doctors` | Public | List doctors with fees (node-cache, 60 s TTL) |
| PATCH | `/doctors/:id` | Doctor | Toggle `isAvailable`, invalidates the cache |
| POST | `/appointments` | Patient | Book an appointment |
| GET | `/appointments/my` | Patient | Logged-in patient's appointments, newest first |
| PATCH | `/appointments/:id/cancel` | Owner only | Cancel own appointment (403 if not owner) |
| PATCH | `/appointments/:id/status` | Doctor | Move to the next visit status |

Plus `GET /api/v1/health` (liveness check, not counted in the 8).

**Business rules implemented**

- **Fee:** doctor's `consultationFee`, or 80% rounded to the nearest rupee for a
  video visit (₹500 → ₹400). Computed on the **server**, ignoring any `fee`
  sent by the client; the frontend derives the same value during render.
- **Slots:** `09:00, 09:30, 10:00, 10:30, 11:00, 11:30, 12:00, 12:30`.
- **Booking:** 400 if the doctor does not exist or is not available; 409 if the
  same doctor already has a non-cancelled appointment on the same date + slot;
  dates are stored at midnight UTC so same-day comparisons work;
  `appointmentNo` is `MS + timestamp + 3 random digits`; returns 201.
- **Cancel:** only while `status` is `booked` (else 400); a cancelled slot can be
  booked again because the clash check ignores `cancelled` rows.
- **Status flow:** forward only — `booked → checked-in → in-consultation →
  completed`. Backward or skipped moves return 400.
- **Errors:** `ValidationError` → 400 with a list of messages; duplicate key
  (code `11000`, e.g. email already registered) → 409; `CastError`
  (invalid ObjectId) → 400. All error responses are
  `{ success: false, message }` with **no stack trace**, and the password hash
  is never returned (`select: false` + explicit allow-list in responses).

### Richardson Maturity Model

**Level 2.** The API exposes real resources (`/doctors`, `/appointments`,
`/appointments/my`) with the correct HTTP verbs and meaningful status codes
(200/201/400/401/403/404/409), but responses carry no hypermedia links, so it
does not reach Level 3 (HATEOAS).

## Task 1 — React architecture (evidence)

- `AppointmentCard` accepts `appointmentNo, doctorName, date, timeSlot,
  visitType, status, fee, onCancel`; formats the date as `DD/MM/YYYY`; renders
  the status as a coloured pill from a colour-map object (booked blue,
  checked-in teal, in-consultation orange, completed green, cancelled grey);
  shows a `VIDEO` tag only for video visits; shows **Cancel** only when
  `status === 'booked'` and calls `onCancel(appointmentNo)`. It never calls
  the API itself.
- Routes: `/` Login, `/book` (protected), `/my-appointments` (protected),
  `/doctor` (lazy-loaded, role `doctor`). `NavBar` uses `Link`.
- `AuthContext` holds `{ user, token, role }` plus `login()` / `logout()`,
  persisted in `localStorage`.
- In `BookAppointmentPage` the payable fee is **derived during render**
  (`const payableFee = feeFor(selectedDoctor, visitType)`) — there is no
  separate fee state variable. Verified by code inspection: the only
  `payableFee` occurrences are the derivation and its display.

## Task 2 — API consumption, lazy loading, measured performance

- `MyAppointmentsPage` fetches `GET /api/v1/appointments/my` in `useEffect`
  with `Authorization: Bearer <token>`, keeps `appointments / loading / error`
  state, shows a loading indicator, shows exactly
  `Unable to load your appointments. Please try again.` on failure, renders
  each appointment through `AppointmentCard`, and on 401 calls `logout()` and
  redirects to `/`. No appointments are hardcoded.
- Status + visit-type filters combine on the already-fetched array
  (`appointments.filter(...)`) with no new API call.
- `onCancel` calls `PATCH /api/v1/appointments/:id/cancel` and updates that
  appointment in state from the response (no re-fetch).
- `DoctorPanel` is loaded with `React.lazy + Suspense`, fallback
  `Loading doctor tools…`; non-doctors are redirected to `/my-appointments`.

### Bundle size — before vs after lazy loading (`npm run build`)

| Build | Main JS bundle | DoctorPanel chunk |
|---|---|---|
| Before lazy loading | `index-wp9dPyze.js` — **173.45 kB** (gzip 56.26 kB) | — (bundled into main) |
| After lazy loading | `index-qnv-J7_j.js` — **173.97 kB** (gzip 56.63 kB) | `DoctorPanel-bv8apPRD.js` — **0.66 kB** (gzip 0.42 kB) |

Honest reading: the DoctorPanel is tiny (0.66 kB), so lazy loading does **not**
shrink the main bundle here — main is actually 0.52 kB larger because of the
lazy-loader runtime. The real win is **on-demand loading**: the panel code is
a separate chunk that the browser only downloads when `/doctor` is opened
(see the build output below — the chunk exists as its own file, and
`dist/index.html` contains no reference to `DoctorPanel`).

### Build output (after lazy loading) — actual output, 2026-12-08

```
vite v5.4.21 building for production...
✓ 43 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                        0.42 kB │ gzip:  0.29 kB
dist/assets/index-cpp62G8Z.css         1.82 kB │ gzip:  0.73 kB
dist/assets/DoctorPanel-bv8apPRD.js    0.66 kB │ gzip:  0.42 kB
dist/assets/index-qnv-J7_j.js        173.97 kB │ gzip: 56.63 kB
✓ built in 1.38s
```

Build output (before lazy loading, same command with a direct import):

```
✓ 42 modules transformed.
dist/index.html                   0.42 kB │ gzip:  0.29 kB
dist/assets/index-cpp62G8Z.css    1.82 kB │ gzip:  0.73 kB
dist/assets/index-wp9dPyze.js   173.45 kB │ gzip: 56.26 kB
✓ built in 1.43s
```

**Still to do on the student's machine:** screenshot the DevTools Network tab
on Slow 3G showing `DoctorPanel-*.js` downloading only when `/doctor` is
opened (no live browser was available in this build environment, so this
screenshot could not be taken here).

## Task 5(a)(b) — Caching + response-time evidence

`GET /api/v1/doctors` is cached with `node-cache` (TTL 60 s, key
`doctors:all`) and returns an `X-Cache: MISS` / `X-Cache: HIT` header.
`PATCH /api/v1/doctors/:id` deletes the key, so the next GET is a MISS with
fresh data.

Measured on this machine against an in-memory MongoDB
(`node test/evidence.test.js`, 2026-12-08; cache invalidated between MISS runs
by toggling a doctor):

| # | MISS (ms) | HIT (ms) |
|---|---|---|
| 1 | 8 | 2 |
| 2 | 4 | 2 |
| 3 | 5 | 2 |
| **Average** | **5.7** | **2.0** |

Interpretation: cache HITs were about 2.9× faster than MISSes (2.0 ms vs
5.7 ms on average); the absolute gap is small here because the database is
local/in-memory, and it would grow with a networked MongoDB and under load.

To reproduce in Postman instead: `GET http://localhost:5000/api/v1/doctors`
three times (first = MISS, next two = HIT), then `PATCH` any doctor, then
repeat — read the `X-Cache` header and the response time on each call.

## Task 5(c) — Event-driven background work (evidence)

`src/events/appointmentEvents.js` exports one shared `EventEmitter` instance.
After an appointment is saved, `POST /appointments` emits `appointment-booked`
with `{ appointmentNo, doctorName, date, timeSlot }` and returns 201
**without waiting**. `src/listeners/reminderListener.js` (registered once in
`server.js`) simulates a 2-second SMS send and logs `[REMINDER] start` /
`[REMINDER] done` with timestamps; errors are caught and logged, never crash
the server.

Actual console log (`node test/evidence.test.js`, 2026-12-08) — note the
requestLogger line for `POST /appointments` (16 ms) appears **before**
`[REMINDER] done`, proving the response was not held up by the reminder:

```
[REMINDER] start 2026-12-08T07:59:32.693Z appointment MS1796716772691776 | Dr. Ananya Shah | 2026-12-09 10:00
[POST] /api/v1/appointments 201 16ms
[REMINDER] done 2026-12-08T07:59:34.693Z appointment MS1796716772691776 — SMS sent to patient
```

## Automated smoke tests — real results

`cd backend && npm run test:smoke` (uses `mongodb-memory-server`, so no local
MongoDB is needed; first run downloads a ~73 MB mongod 6.0.14 binary into
`~/.cache/mongodb-binaries/`). **27/27 checks passed on 2026-12-08**, including:

- register 201, role forced to `patient` even when the client sent `admin`,
  password never returned; duplicate email → 409; invalid phone → 400 with messages
- login 200 + token; wrong password → 401
- `GET /doctors` MISS (8 ms, 3 doctors) then HIT (2 ms)
- book video visit 201, fee computed server-side = **₹400** (client sent `fee: 1`,
  ignored); `appointmentNo` generated (`MS…`)
- same doctor + date + slot → 409; unavailable doctor → 400; invalid slot → 400
- `GET /my` returns own appointment with doctor populated; no token → 401
- cancel booked → 200 `cancelled`; cancel again → 400; cancelled slot re-bookable
  (201, in-person fee ₹500)
- status: skipped move → 400; forward `booked → checked-in` → 200;
  backward move → 400; patient calling the doctor-only route → 403
- `PATCH /doctors/:id` toggles availability; next `GET /doctors` is MISS again
- unknown route → 404 JSON with no stack trace

## Task 5(d) — Scaling analysis (3 instances behind a load balancer)

With three backend instances, the in-memory `node-cache` is per-process, so
each instance holds its own copy of the doctor list: a doctor toggled on
instance A stays stale in B and C until their 60 s TTL expires, and a user
can see different availability depending on which instance answers. The
in-process `EventEmitter` only fires on the instance that handled the booking,
so if that instance crashes or the reminder logic lives elsewhere, reminders
are lost — and with sticky sessions off, nothing coordinates them. The
slot-clash check is also unsafe: two patients booking the same slot on
different instances both run `findOne` (no clash yet) and both save, so the
double booking the system exists to prevent still happens. The fix is to make
the service stateless: replace `node-cache` with a shared Redis cache (with
invalidation on update), replace the in-process emitter with a message queue
(Redis/BullMQ, RabbitMQ or SQS) so reminders are durable and processed once,
and make the clash check atomic with a unique compound index on
`{ doctorId, date, timeSlot }` scoped to non-cancelled bookings (or a
transaction / `findOneAndUpdate` upsert), so the database — not timing —
decides who gets the slot.

## Cloudflare Pages deploy — 3D restyle (2026-12-08)

The plain exam frontend was first deployed to Cloudflare Pages, but it looked
nothing like the 3D working MediSlot site, so the frontend was restyled to
match it and redeployed.

**What changed visually:** dark rich hero with a real Three.js 3D canvas
(`src/components/Hero3D.jsx` — glass DNA helix, glowing medical cross, orbit
rings, floating orbs, particle field, mouse parallax), animated ECG line,
glass stats bar, scrolling specialities strip, gradient doctor cards with
3D tilt on hover and live availability pulses, clear in-person vs video
pricing, guided 3-step booking flow (doctor cards → date + slot chips →
visit-type cards), sticky dark summary panel showing the live payable fee
with the 20% video discount broken out, pill filters + counts on
My Appointments, and richer themed appointment cards. No exam or technical
mapping text anywhere in the UI. All exam behaviour is unchanged: same
routes, same AuthContext, same API calls, fee still derived during render,
DoctorPanel still lazy-loaded.

**Build (2026-12-08, `npm run build`):** `dist/index.html` 0.42 kB;
`index-y-AHVNYi.js` **716.81 kB** (gzip 192.38 kB) — up from 173.97 kB,
because the real Three.js hero is now bundled in; `DoctorPanel-CHt76b8o.js`
**1.33 kB** (gzip 0.54 kB) is still a separate lazy chunk, and
`dist/index.html` contains zero references to DoctorPanel.
`index-D0Rfhar8.css` 9.99 kB.

**Redeploy:** Cloudflare Pages project `medislot`
(`medislot.pages.dev`), deployment id
`64fa06dc-8245-4709-a0e9-ebd48d859e42`, environment `production`,
`latest_stage: deploy / success`, via the Pages Direct Uploads API.

**Live test (2026-12-08):** `https://medislot.pages.dev` → HTTP 200,
`<title>MediSlot — Clinic Appointment Booking</title>`; main JS 200
(716,896 B), CSS 200, DoctorPanel chunk 200. (A text-only page fetch returns
no extractable text because the app is a JS-rendered SPA — expected.)

**Update — the backend caveat above is now fixed** (see the next section):
the frontend was rebuilt with the public Worker API URL and redeployed, so
login, booking, payment, My Appointments and the Doctor Panel now work on
the live link. Video is the one remaining gap: the token endpoint returns
503 until the Zego Server Secret is set on the Worker.

## Cloudflare backend — Workers + D1, public site = private site (2026-12-08)

**Architecture:** Cloudflare Pages (static React frontend) + Cloudflare
Worker `medislot-api` (the API, same 8+ endpoints as the Express backend)
+ Cloudflare D1 `medislot-db` (SQLite storage). No MongoDB, no server to
run — all three live on Cloudflare's free tier, no paid plan, no DNS
changes, no zones.

- **Public site:** https://medislot.pages.dev
- **Worker API:** https://medislot-api.ggghhddff3.workers.dev/api/v1
- **D1 database:** `medislot-db`, id `45d7ce57-b5fe-4c8e-bfaf-e64f60126e52`
- **Worker code:** `cloudflare/worker.js` (PBKDF2 passwords, HMAC-SHA256
  JWT 1h, CORS for `medislot.pages.dev`, `[METHOD] [PATH] [STATUS]`
  logging); schema + seed in `cloudflare/schema.sql` /
  `cloudflare/seed.sql`; deploy notes in `cloudflare/README.md`.
- **JWT secret:** generated randomly and set as a Workers secret via the
  Cloudflare API (never printed, never in any file).

**Visual audit (before this redeploy):** the private artifact site and the
public frontend were compared file-by-file (private `theme.css` /
`App.tsx` / `Hero3D.tsx` vs public `styles.css` / pages). The public site
was navy `#060b1d` with system-ui fonts and a boxed 320px hero; the
private site is light mint `#eef4f1` / dark `#041512` with Sora + Plus
Jakarta Sans, a full-bleed dark-green hero with the 3D cluster pushed
right-most, glass stats bar, and gradient doctor cards. The frontend was
rewritten to the private tokens (mint background, `#0a7a64` / `#00c48c`
accents, Sora headings, full-bleed hero, private status-pill colours,
violet Join-video button, toggle-switch availability, "Meet your doctors"
and 3-step sections). Differences that could NOT be closed: the private
hero sits above every view (single-page app) while the public site is
multi-page routed, so the hero is on `/` only; private doctor cards use
JS pointer-tracked tilt vs CSS hover tilt here; private uses Lucide SVG
icons vs unicode glyphs here. Verification was build + built-CSS token
comparison (no live browser was available for screenshots).

**Features now live on the public site (same as the private site):**
login/register + demo quick-login (`patient@medislot.demo / patient123`,
`doctor@medislot.demo / doctor123`), dummy seeded sessions, booking with
live payable fee (video = 80%), slot-clash 409, dummy payment (Card/UPI/
Wallet, 4242 works, …0002 declines, fake transaction ID, Paid tag), My
Appointments with pill filters and Join video, Doctor Panel showing ONLY
that doctor's own patients (server-enforced 403s), forward-only status
moves, own-availability toggle. No exam/technical text in the UI.

**Live test results (2026-12-08, curl against the Worker + Pages):**

| Flow | Result |
|---|---|
| Pages site | 200, new build `index-BebVvV26.js`, deployment `31d7a514-4313-4b70-9e29-cb5297b796b6`, deploy stage success |
| Health | 200 |
| Demo patient login | 200; wrong password 401 |
| Register (new user) | 201; duplicate email 409 |
| Doctors list | 200, 4 doctors (Kavya not available) |
| Book video, Dr. Ananya, 2026-12-16 10:00 | 201, fee **₹400** (500 × 0.8, client fee ignored) |
| Same slot again | 409 |
| Dummy pay, card …0002 | 402 `Payment failed (dummy gateway).`, paymentStatus `failed` |
| Dummy pay, UPI | 200, paid, transactionId `PAY…` |
| My Appointments | 200, booked + paid shown |
| Demo doctor login | 200, doctorId `d4` (Dr. Priya Sharma) |
| Doctor queue | 5 rows at test time, **all doctorId `d4`** (4 seeded + 1 test-residue row, since removed — seed is now exactly 4) |
| Cross-doctor status change | 403 |
| Cancel own booking | 200 |
| Video token (video, owner) | 200, `04…` kit token (AppID 1515020932, room `MS2026120901`) after the secret was set — see fix below |

**Video fix (2026-12-08):** the first token format was wrong — an
HMAC-SHA256 token with no `#meta` part — and tapping Join video on
`MS2026120901` crashed with `Cannot read properties of undefined
(reading 'getVersion')`. Root cause, verified in the UIKit 2.18.5
bundle: `ZegoUIKitPrebuilt.create()` parses the token with `Ke()`,
which only understands tokens containing `#`; without it `Ke()`
returns undefined, `WA.getInstance()` returns undefined, `WA._zg`
is undefined, and `new Ha()` crashes on `this.express.getVersion()`.
Fixed by rewriting `generateZegoKitToken` in `cloudflare/worker.js`
to the correct AES token04 format (AES-CBC, ServerSecret as key,
28-byte packed header, `04` + base64(packed) + `#` + base64(meta),
same as the private site), pinning the SDK to 2.18.5 and using
`OneONoneCall` with `showPreJoinView: true` in
`frontend/src/utils/videoCall.js`. Worker redeployed
(`bfa398ec80a04560827269b2c29d7a32`), Pages redeployed
(`59241049-b328-4eee-87ef-63d4ff42f4f1`). Live token re-verified:
`04…#…`, meta parses to appID 1515020932, room `MS2026120901`,
userID `u-patient` — so the token now parses at the exact point
that used to crash. **Still to confirm in a real browser:** tap
Join video on `MS2026120901` and check the Zego pre-join / camera
UI appears with no red banner. Rotate the secret in the
ZegoCloud console afterwards if it was ever pasted anywhere public.
Rotate the Cloudflare Global API Key the same way if it was shared.

**Test residue:** live-test bookings/users created during testing were
deleted from D1 afterwards; the seed is back to exactly 4 users, 4
doctors, 7 appointments (Priya exactly 4).

## Skeleton loading + video-call popup (2026-12-08)

**Skeletons:** a shared shimmer skeleton set (`frontend/src/components/
Skeleton.jsx` — `Skeleton`, `DoctorCardSkeleton`, `AppointmentCardSkeleton`,
`SlotSkeleton`, `Spinner`, mint/green theme, shimmer disabled under
`prefers-reduced-motion`) is now used everywhere a page used to go blank
or show a bare "Loading…" line: home doctor cards + hero stats, Book
(doctor cards, slots and summary while doctors load), My Appointments
(header counts + 3 appointment-card skeletons), Doctor Panel (count
cards, availability row and 3 appointment-card skeletons), the lazy
DoctorPanel `Suspense` fallback in `App.jsx`, and spinners on the
login/register, booking and payment submit buttons (disabled while
working). Skeletons only show while a fetch is in flight — on error
they are replaced by the real error message, never left stuck.

**Video-call popup:** Join video no longer jumps straight into the call.
Both patient (`MyAppointmentsPage.jsx`) and doctor (`DoctorPanel.jsx`)
flows now open a shared centred pre-join popup
(`frontend/src/components/VideoCallPopup.jsx`): appointment number,
doctor/patient, date, time and fee; mic and camera toggles (passed to
Zego as `turnOnMicrophoneWhenJoining` / `turnOnCameraWhenJoining` in
`frontend/src/utils/videoCall.js`); Join and Cancel buttons. Join
fetches the token, shows a shimmer "Connecting…" state, then the Zego
OneONoneCall pre-join view (SDK pinned 2.18.5) inside the same popup;
Leave/End call closes cleanly back to the list. If the token or the
call fails, the error is shown **inside** the popup with Retry + Close
— the appointment stays booked, nothing closes silently, and there is
no bare red banner any more.

**Build + deploy (2026-12-08):** `npm run build` passes (3.20 s;
`index-Ce2XcUX-.js` 755.41 kB, `DoctorPanel-BaaeLMEZ.js` 8.56 kB
lazy chunk, CSS 38.28 kB). Pages project `medislot` redeployed,
deployment `856476f4-819f-4b80-839a-29a5f619481e`, production,
`latest_stage: deploy / success`; https://medislot.pages.dev serves
the new bundle (verified live: new JS + CSS with the skeleton and
popup code).

**Live API tests (2026-12-08, curl, after this redeploy):** demo
patient login 200; My Appointments 200 (6 rows); video-token for
`MS2026120901` 200, token `04…#…`, meta parses to appID 1515020932,
room `MS2026120901`, userID `u-patient`; demo doctor login 200,
doctor queue 5 rows, all Dr. Priya Sharma (`d4`) only; fresh video
booking (Dr. Ananya, 2027-01-08 10:00) 201, fee **₹400**, dummy UPI
pay 200 `paid` (`PAY…`), then cancelled to leave the seed clean.
One test booking from an earlier session (`MS1796723365248307`,
2027-01-07 video, booked) is still in D1 — it was not created by
this test run.

**Not yet browser-tested:** no live browser was available in this
build environment, so the skeleton shimmer and the VC popup /
pre-join / in-call UI have NOT been seen in a real browser yet.
That check (login as demo patient, watch skeletons on My
Appointments and Book, book a video visit, tap Join on
`MS2026120901`, confirm popup + pre-join + in-call with no
`getVersion` error, then doctor demo queue + Join) still needs to
run before this is called done.

**GitHub — ready, not yet pushed:** the code is ready to push to
https://github.com/ggghhddff3-cloud/medislot.git (repo exists, empty,
owned by the connected GitHub account `ggghhddff3-cloud`). Secret
scan before pushing found no secrets in the tree: no Zego
ServerSecret value, no Cloudflare key, no real JWT secret (only a
dummy test-only JWT secret set inside the backend test files and
`.env` files with localhost/placeholder values — `.env`,
`node_modules/` and `dist/` are excluded from the push). Push is held until the browser
test passes and Loki confirms everything is working, as he asked.

## CAN / CANNOT — what works here vs what needs the student's machine

**CAN (done and verified here)**

- Complete backend + frontend code, exactly to the spec (8 endpoints, 5
  middleware files, 3 Mongoose schemas with validation + indexes, lazy
  route, cache + events).
- Real `npm run build` evidence (before/after lazy loading, separate
  `DoctorPanel` chunk) — pasted verbatim above.
- Real backend evidence: 27/27 automated smoke checks, real cache
  MISS/HIT timings, real reminder-ordering log — all run against an
  in-memory MongoDB on this machine.
- Backend starts, and fails with a clear message when MongoDB is unreachable:
  `[SERVER] Could not connect to MongoDB: connect ECONNREFUSED 127.0.0.1:27017`
  + `Set MONGO_URI in .env (local MongoDB or Atlas) and restart.`

**CANNOT / still needs the student's machine**

- A **real MongoDB** (local `mongod` or Atlas) — this machine has no
  `mongod`/`mongosh` installed, so the seed script and the normal
  `npm start` path were verified only via the in-memory test database.
  Run `npm run seed` against real MongoDB before demoing.
- **Postman/Thunder Client screenshots**: the cache table above was measured
  with the automated script; re-do the 3× MISS / 3× HIT runs in Postman for
  the screenshots the examiner expects.
- **DevTools Network tab (Slow 3G)** screenshot showing the DoctorPanel
  chunk downloading only on `/doctor` — needs a real browser; run
  `npm run dev` + `npm start` and open `/doctor` while recording.
- **End-to-end browser test** (login → book → My Appointments → cancel) —
  needs the browser + real MongoDB together; the API half of every flow is
  covered by the smoke tests.
- The first `npm run test:smoke` run needs internet (one-off ~73 MB mongod
  download, cached afterwards). In this environment the in-process download
  stalled repeatedly near completion; it was finished with
  `curl -C -` (resume) against the same URL — if the download stalls for you,
  resume it the same way or install a local `mongod` instead.
