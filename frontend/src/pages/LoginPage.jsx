import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Hero3D from '../components/Hero3D';
import { DoctorCardSkeleton, Skeleton, Spinner } from '../components/Skeleton';

const API_URL = import.meta.env.VITE_API_URL;
const MARQUEE_ITEMS = ['Cardiology', 'Dermatology', 'Pediatrics', 'Orthopedics', 'Video visits −20%', 'Same-day slots', '09:00 – 12:30 clinic hours', 'Instant booking'];
const CARD_GRADIENTS = [
  'linear-gradient(135deg,#04201c 0%,#0a7a64 58%,#00c48c 100%)',
  'linear-gradient(135deg,#1e1b4b 0%,#6d28d9 55%,#db2777 100%)',
  'linear-gradient(135deg,#431407 0%,#ea580c 55%,#f59e0b 100%)',
  'linear-gradient(135deg,#0f172a 0%,#334155 55%,#64748b 100%)',
];
const SPEC_ICONS = { Cardiology: '❤️', Orthopedics: '🦴', Dermatology: '✨', Pediatrics: '🧒' };

const DEMO_ACCOUNTS = [
  { label: 'Patient demo', email: 'patient@medislot.demo', password: 'patient123', icon: '👥', gradient: 'linear-gradient(135deg,#0a7a64,#00c48c)', hint: 'patient@medislot.demo • book, filter, cancel' },
  { label: 'Doctor demo', email: 'doctor@medislot.demo', password: 'doctor123', icon: '🩺', gradient: 'linear-gradient(135deg,#6d28d9,#db2777)', hint: 'doctor@medislot.demo • advance status, availability' },
];

const ECG_PATH = 'M0 20 H70 L82 20 L90 6 L102 34 L110 20 H170 L182 20 L190 10 L200 30 L206 20 H320';

function doctorInitials(name) {
  return (name || '?').replace(/^Dr\.?\s+/i, '').split(' ').map((w) => w[0]).filter(Boolean).join('');
}

export default function LoginPage() {
  const { login, refresh, user } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);

  // Live doctor counts for the hero stats (private shows real counts).
  useEffect(() => {
    fetch(`${API_URL}/doctors`)
      .then((res) => res.json())
      .then((body) => setDoctors(body.data || []))
      .catch(() => {})
      .finally(() => setDoctorsLoading(false));
  }, []);

  const availableCount = doctors.filter((d) => d.isAvailable).length;

  function goToHomeFor(loggedInUser) {
    navigate(loggedInUser.role === 'doctor' ? '/doctor' : '/my-appointments');
  }

  async function doLogin(loginEmail, loginPassword) {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: loginEmail, password: loginPassword }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.message || 'Login failed.');
    }
    login({ user: body.data, token: body.token });
    // Refresh the profile so doctorId (for doctors) is always up to date.
    const freshUser = await refresh();
    goToHomeFor(freshUser || body.data);
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await doLogin(email, password);
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, phone }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message || 'Could not create your account.');
        return;
      }
      // Account created — sign straight in with the new details.
      try {
        await doLogin(email, password);
      } catch {
        setMode('login');
        setNotice('Your account was created. Please log in with your new details.');
      }
    } catch {
      setError('Could not reach the server. Is the backend running?');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(account) {
    setError('');
    setNotice('');
    setEmail(account.email);
    setPassword(account.password);
    setLoading(true);
    try {
      await doLogin(account.email, account.password);
    } catch (err) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setNotice('');
  }

  function bookDoctor() {
    navigate('/book');
  }

  return (
    <>
      {/* Hero — private layout: full-bleed dark-green section, 3D absolute
          inset-0 (right-most), copy max-w-620 on the left, glass stats bar. */}
      <section className="hero">
        <div className="hero-grid-pattern" style={{ position: 'absolute', inset: 0 }} aria-hidden="true" />
        <Hero3D />
        <div className="hero-scrim-top" aria-hidden="true" />
        <div className="hero-scrim-left" aria-hidden="true" />
        <div className="hero-scrim-bottom" aria-hidden="true" />
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="eyebrow glass">
              <span className="live-badge"><span className="dot pulse-dot" /> LIVE</span>
              Slots open today • No waiting-room register
            </span>
            <h1>See your doctor.<br /><span>Skip the queue.</span></h1>
            <p className="lead">Book in under a minute, watch your visit move from booked to completed in real time, and pay less on video — 20% off, calculated instantly. No double bookings, ever.</p>
            <svg className="ecg" viewBox="0 0 320 40" fill="none" aria-hidden="true">
              <path d={ECG_PATH} stroke="#2ee6a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.28" />
              <path d={ECG_PATH} className="ecg-line" stroke="#2ee6a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.95" />
            </svg>
            <div className="hero-cta">
              <button type="button" className="btn btn-hero" onClick={() => { if (user) navigate('/book'); else document.getElementById('auth')?.scrollIntoView({ behavior: 'smooth' }); }}>
                📅 Book appointment →
              </button>
              <button type="button" className="btn btn-glass glass" onClick={() => { if (user) navigate('/my-appointments'); else document.getElementById('auth')?.scrollIntoView({ behavior: 'smooth' }); }}>
                My appointments
              </button>
            </div>
          </div>
          <div className="stats-bar glass">
            <div className="stat"><b><span className="stat-icon">🩺</span>{doctorsLoading ? <Skeleton width={22} height={20} /> : doctors.length}</b><span>specialists</span></div>
            <div className="stat"><b><span className="stat-icon">📈</span>{doctorsLoading ? <Skeleton width={22} height={20} /> : availableCount}</b><span>available now</span></div>
            <div className="stat"><b><span className="stat-icon">🕐</span>8</b><span>slots every day</span></div>
            <div className="stat"><b><span className="stat-icon">📹</span>−20%</b><span>on video visits</span></div>
          </div>
          <div className="trust-row">
            <span>🛡️ Slot-clash protected</span>
            <span>✓ Fee shown before you book</span>
            <span>⚡ Instant confirmation number</span>
          </div>
        </div>
        <div className="marquee" aria-hidden="true">
          <div className="marquee-track animate-marquee">
            {[0, 1].map((n) => (
              <span key={n}>{MARQUEE_ITEMS.map((t) => <span key={`${n}-${t}`}>{t} <span className="star">✦</span></span>)}</span>
            ))}
          </div>
        </div>
      </section>

      <main className="page">
        {/* Login / register — private: two-column, white card + green demo panel */}
        <div className="auth-grid" id="auth">
          <section className="card auth-card">
            <p className="auth-mode-tag">✨ {mode === 'login' ? 'Welcome back' : 'Join MediSlot'}</p>
            <h2>{mode === 'login' ? 'Login to your care' : 'Create patient account'}</h2>
            <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>
              {mode === 'login'
                ? 'Your bookings, visit status and history — in one place.'
                : 'Takes 20 seconds. No card needed to book.'}
            </p>
            <div className="auth-toggle">
              <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>Login</button>
              <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>Register</button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="form">
                <label>
                  Email
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
                </label>
                <label>
                  Password
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
                </label>
                {error && <p className="error">{error}</p>}
                {notice && <p className="success">{notice}</p>}
                <button type="submit" className="auth-submit" disabled={loading}>
                  {loading ? <Spinner label="Signing you in…" /> : 'Login →'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="form">
                <label>
                  Full name
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
                </label>
                <label>
                  Phone (10 digits)
                  <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" required />
                </label>
                <label>
                  Email
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
                </label>
                <label>
                  Password
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required minLength={6} />
                </label>
                {error && <p className="error">{error}</p>}
                {notice && <p className="success">{notice}</p>}
                <button type="submit" className="auth-submit" disabled={loading}>
                  {loading ? <Spinner label="Creating your account…" /> : 'Register & login →'}
                </button>
              </form>
            )}

            <p className="muted small" style={{ marginTop: 12 }}>
              {mode === 'login' ? (
                <>New here? <button type="button" className="link-btn" onClick={() => switchMode('register')}>Create an account</button></>
              ) : (
                <>Already have an account? <button type="button" className="link-btn" onClick={() => switchMode('login')}>Log in</button></>
              )}
            </p>
          </section>

          <section className="demo-panel">
            <div className="demo-dots" aria-hidden="true" />
            <h3>⚡ Try it instantly</h3>
            <p className="demo-lead">One tap, no typing. Demo accounts with real working data.</p>
            <div className="demo-accounts">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className="demo-account"
                  disabled={loading}
                  onClick={() => handleDemoLogin(account)}
                >
                  <span className="demo-icon" style={{ background: account.gradient }}>{account.icon}</span>
                  <span style={{ minWidth: 0 }}>
                    <b>{account.label}</b>
                    <span>{account.hint}</span>
                  </span>
                  <span className="demo-arrow">›</span>
                </button>
              ))}
            </div>
            <ul className="demo-checklist">
              <li><span className="check">✓</span>No double bookings — your slot is yours once confirmed</li>
              <li><span className="check">✓</span>Video visit = 80% fee, rounded (₹500 → ₹400)</li>
              <li><span className="check">✓</span>Track your visit live — booked, checked-in, consultation, done</li>
              <li><span className="check">✓</span>Instant appointment number on every booking</li>
            </ul>
          </section>
        </div>

        {/* Meet your doctors — private shows this section on the landing page */}
        <section className="section">
          <div className="section-head">
            <div>
              <h2>Meet your doctors</h2>
              <p>Real fees, live availability. Hover or tap a card — it tilts in 3D. Video visits are always 20% less.</p>
            </div>
            <p className="section-note">{doctorsLoading ? <Skeleton width={180} height={12} /> : `${doctors.length} specialists • ${availableCount} available now`}</p>
          </div>
          {doctorsLoading ? (
            <div className="doctor-grid" aria-label="Loading doctors">
              {[0, 1, 2, 3].map((n) => <DoctorCardSkeleton key={n} />)}
            </div>
          ) : (
            <div className="doctor-grid" style={{ perspective: 1200 }}>
              {doctors.map((d, i) => (
                <div key={d._id} className="tilt" style={{ height: '100%' }}>
                  <article className="doctor-card" style={{ height: '100%' }}>
                    <div className="doctor-head" style={{ background: CARD_GRADIENTS[i % 4] }}>
                      <div className="head-dots" aria-hidden="true" />
                      <div className="head-initials" aria-hidden="true">{doctorInitials(d.name)}</div>
                      <div className="head-top">
                        <span className="spec-icon">{SPEC_ICONS[d.specialization] || '🩺'}</span>
                        <span className={`avail-pill${d.isAvailable ? '' : ' off'}`}>
                          <span className="dot pulse-dot" />{d.isAvailable ? 'Available' : 'Unavailable'}
                        </span>
                      </div>
                      <div className="head-bottom">
                        <p className="head-initials-small">{doctorInitials(d.name)}<small>{(d.specialization || '').toUpperCase()}</small></p>
                        <p className="stars" aria-label="Highly rated">★★★★★</p>
                      </div>
                    </div>
                    <div className="doctor-body">
                      <h3>{d.name}</h3>
                      <p className="doc-sub">{d.specialization} • Multi-speciality clinic</p>
                      <div className="fee-box">
                        <div><p className="fee-label">IN-PERSON</p><p className="fee-value">₹{d.consultationFee}</p></div>
                        <div className="fee-video"><p className="fee-label">VIDEO −20%</p><p className="fee-value">₹{Math.round(d.consultationFee * 0.8)}</p></div>
                      </div>
                      {d.isAvailable ? (
                        <button type="button" className="book-btn" onClick={bookDoctor}>Book this doctor ›</button>
                      ) : (
                        <p className="book-btn book-btn-ghost" style={{ textAlign: 'center', marginBottom: 0 }}>{user ? 'Not taking bookings' : 'Login to book'}</p>
                      )}
                    </div>
                  </article>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* From booking to better, in 3 steps — private section */}
        <section className="steps-section">
          <div className="steps-section-inner">
            <div>
              <h2>From booking to<br />better, in 3 steps</h2>
              <p className="steps-lead">Your appointment number is your pass. Show it at the desk — or just join the video call.</p>
              <svg className="ecg" viewBox="0 0 320 40" fill="none" aria-hidden="true" style={{ width: 240 }}>
                <path d={ECG_PATH} stroke="#2ee6a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.28" />
                <path d={ECG_PATH} className="ecg-line" stroke="#2ee6a8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.95" />
              </svg>
            </div>
            <div className="steps-grid">
              <div className="step-card">
                <div className="step-top"><span className="step-icon">📅</span><span className="step-num">01</span></div>
                <h3>Pick &amp; book</h3>
                <p>Choose a doctor, a slot and in-person or video. Fee is final before you confirm.</p>
              </div>
              <div className="step-card">
                <div className="step-top"><span className="step-icon">✓</span><span className="step-num">02</span></div>
                <h3>Get your number</h3>
                <p>Instant appointment number. Your slot is locked — nobody else can take it.</p>
              </div>
              <div className="step-card">
                <div className="step-top"><span className="step-icon">📈</span><span className="step-num">03</span></div>
                <h3>Track the visit</h3>
                <p>Booked → checked-in → in-consultation → completed, live in My visits.</p>
              </div>
            </div>
          </div>
        </section>

        <footer className="site-footer">
          <p className="foot-brand"><span className="foot-mark">+</span> MediSlot — multi-speciality clinic, open 09:00–13:00 for booked slots</p>
          <p>Video visits −20% • Slot-clash protected • Instant confirmation</p>
        </footer>
      </main>
    </>
  );
}
