import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AppointmentCard from '../components/AppointmentCard';
import VideoCallPopup from '../components/VideoCallPopup';
import { AppointmentCardSkeleton, Skeleton } from '../components/Skeleton';

const API_URL = import.meta.env.VITE_API_URL;
const NEXT_STATUS = {
  booked: 'checked-in',
  'checked-in': 'in-consultation',
  'in-consultation': 'completed',
};
const VIDEO_JOINABLE = ['booked', 'checked-in', 'in-consultation'];
const RAIL_STEPS = ['Booked', 'Checked-in', 'In consultation', 'Completed'];
const RAIL_COLOURS = ['#2563eb', '#0d9488', '#d97706', '#16a34a'];

// Lazy-loaded (React.lazy in App.jsx). Only doctors may open it —
// anyone else is sent to /my-appointments.
// Look copied from the private DoctorPanel: violet icon header, Waiting /
// In room / Done count cards, numbered progress rail, toggle-switch
// availability, appointments as AppointmentCards with an Advance button.
export default function DoctorPanel() {
  const { role, user, token, refresh } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [advancingId, setAdvancingId] = useState(null);
  const [isAvailable, setIsAvailable] = useState(null);
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  // Video call is a proper pre-join popup (VideoCallPopup), same as the
  // patient flow: token is fetched only after Join inside the popup,
  // errors show inside the popup, Leave closes back to this queue.
  const [videoAppt, setVideoAppt] = useState(null);

  // Make sure doctorId is present (restored sessions may predate it).
  useEffect(() => {
    if (role === 'doctor' && !user?.doctorId) refresh();
  }, [role, user, refresh]);

  useEffect(() => {
    if (role !== 'doctor') return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`${API_URL}/appointments/doctor`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.message || 'Could not load your appointments.');
        if (!cancelled) setAppointments(body.data || []);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load your appointments.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [role, token]);

  // The doctor's own availability, from the doctor list.
  useEffect(() => {
    if (role !== 'doctor' || !user?.doctorId) return;
    let cancelled = false;
    fetch(`${API_URL}/doctors`)
      .then((res) => res.json())
      .then((body) => {
        const me = (body.data || []).find((d) => d._id === user.doctorId);
        if (!cancelled && me) setIsAvailable(me.isAvailable);
      })
      .catch(() => {
        // Availability toggle simply stays hidden if this fails.
      });
    return () => {
      cancelled = true;
    };
  }, [role, user]);

  async function handleAdvance(id, currentStatus) {
    const next = NEXT_STATUS[currentStatus];
    if (!next) return;
    setAdvancingId(id);
    setError('');
    try {
      const res = await fetch(`${API_URL}/appointments/${id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: next }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message || 'Could not update the visit.');
        return;
      }
      // Update that appointment in state from the response — no re-fetch.
      setAppointments((prev) => prev.map((a) => (a._id === body.data._id ? body.data : a)));
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setAdvancingId(null);
    }
  }

  async function handleToggleAvailability() {
    if (!user?.doctorId || isAvailable === null) return;
    setTogglingAvailability(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/doctors/${user.doctorId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isAvailable: !isAvailable }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message || 'Could not update your availability.');
        return;
      }
      const updated = body.data || {};
      setIsAvailable(typeof updated.isAvailable === 'boolean' ? updated.isAvailable : !isAvailable);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setTogglingAvailability(false);
    }
  }

  // Opening the popup only shows the pre-join config; the token is
  // fetched by the popup when the doctor taps Join inside it.
  function handleJoinVideo(appointment) {
    const patientName = appointment.patientId?.name || appointment.patientName || appointment.patient?.name || 'Patient';
    setVideoAppt({
      _id: appointment._id,
      appointmentNo: appointment.appointmentNo,
      personLabel: 'Patient',
      personName: patientName,
      personSub: 'Patient visit',
      date: appointment.date,
      timeSlot: appointment.timeSlot,
      fee: appointment.fee,
      paymentStatus: appointment.paymentStatus,
    });
  }

  async function getVideoToken() {
    if (!videoAppt) throw new Error('Video is not available for this appointment yet.');
    const res = await fetch(`${API_URL}/appointments/${videoAppt._id}/video-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || 'Video is not available for this appointment yet.');
    const data = body.data || {};
    if (!data.token) throw new Error('Video is not available for this appointment yet.');
    return { ...data, userID: user?.id };
  }

  if (role !== 'doctor') {
    return <Navigate to="/my-appointments" replace />;
  }

  const waiting = appointments.filter((a) => a.status === 'booked').length;
  const inRoom = appointments.filter((a) => a.status === 'in-consultation').length;
  const done = appointments.filter((a) => a.status === 'completed').length;

  return (
    <main className="page">
      <section style={{ maxWidth: 960, margin: '0 auto', display: 'grid', gap: 24 }}>
        {error && <p className="error" role="alert">{error}</p>}

        <div className="page-head">
          <div>
            <h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="panel-icon">🩺</span> Doctor Panel
            </h1>
            <p style={{ maxWidth: 560 }}>Move your own patients through their visit, one step at a time — booked → checked-in → in-consultation → completed. For privacy, you only ever see your own patients here.</p>
          </div>
          <div className="panel-counts">
            {loading ? (
              [0, 1, 2].map((n) => (
                <div key={n} className="card panel-count"><Skeleton width={40} height={18} style={{ margin: '0 auto' }} /><Skeleton width={52} height={11} style={{ margin: '6px auto 0' }} /></div>
              ))
            ) : (
              <>
                <div className="card panel-count"><b>👥 {waiting}</b><span>Waiting</span></div>
                <div className="card panel-count"><b>🩺 {inRoom}</b><span>In room</span></div>
                <div className="card panel-count"><b>✓ {done}</b><span>Done</span></div>
              </>
            )}
          </div>
        </div>

        {/* Progress rail */}
        <div className="card progress-rail-card no-scrollbar">
          <div className="progress-rail-steps" aria-hidden="true">
            {RAIL_STEPS.map((s, i) => (
              <div key={s} className="rail-step">
                <span className="rail-num" style={{ background: RAIL_COLOURS[i] }}>{i + 1}</span>
                <span className="rail-label">{s}</span>
                {i < RAIL_STEPS.length - 1 && <span className="rail-line" />}
              </div>
            ))}
          </div>
        </div>

        {/* Availability */}
        <section className="card" style={{ borderRadius: 26, padding: 20 }}>
          <h3 className="font-display" style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: 'var(--accent)' }}>📅</span> Your availability
          </h3>
          <p style={{ fontSize: 13, marginTop: 4, color: 'var(--dim)' }}>Only your own profile is shown here — turn yourself off to pause your bookings for the day, and patients will see you as unavailable right away.</p>
          {user?.doctorId == null && (
            <p className="error" style={{ marginTop: 16 }}>This doctor account isn&apos;t linked to a doctor profile yet, so for patient privacy no patients or appointments are shown.</p>
          )}
          {user?.doctorId && isAvailable === null && !togglingAvailability && (
            <div className="avail-row" style={{ marginTop: 16 }}>
              <div style={{ display: 'grid', gap: 6, flex: 1 }}><Skeleton width="45%" height={15} /><Skeleton width="30%" height={12} /></div>
              <Skeleton width={52} height={30} radius={999} />
            </div>
          )}
          {user?.doctorId && isAvailable !== null && (
            <div className="avail-row" style={{ marginTop: 16 }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontWeight: 700, fontSize: 14, margin: 0 }}>{user?.name}</p>
                <p style={{ fontSize: 12, margin: '2px 0 0', color: 'var(--dim)' }}>
                  <span style={{ fontWeight: 700, color: isAvailable ? 'var(--accent)' : undefined }}>{isAvailable ? 'Available' : 'Unavailable'}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label={isAvailable ? 'Go unavailable' : 'Go available'}
                className={`toggle-switch${isAvailable ? ' on' : ''}`}
                disabled={togglingAvailability}
                onClick={handleToggleAvailability}
              >
                <span className="toggle-knob" />
                <span className="sr-only">{isAvailable ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          )}
          {togglingAvailability && <p className="muted small" style={{ marginTop: 8 }}>Updating…</p>}
        </section>

        <section>
          <h3 className="font-display" style={{ fontWeight: 700, fontSize: 18, marginBottom: 12 }}>
            Your appointments {appointments.length > 0 && <span className="count-chip" style={{ marginLeft: 4 }}>{appointments.length}</span>}
          </h3>
          {loading && (
            <div className="cards" style={{ marginTop: 0 }} aria-label="Loading your appointments">
              {[0, 1, 2].map((n) => <AppointmentCardSkeleton key={n} />)}
            </div>
          )}

          <VideoCallPopup
            open={!!videoAppt}
            appointment={videoAppt}
            userName={user?.name || 'Doctor'}
            onGetToken={getVideoToken}
            onClose={() => setVideoAppt(null)}
          />

          <div className="cards" style={{ marginTop: 0 }}>
            {!loading && appointments.map((a) => {
              const patientName = a.patientId?.name || a.patientName || a.patient?.name || 'Patient';
              const next = NEXT_STATUS[a.status];
              const canJoinVideo = a.visitType === 'video' && VIDEO_JOINABLE.includes(a.status);
              return (
                <div key={a._id} style={{ display: 'grid', gap: 8 }}>
                  <AppointmentCard
                    appointmentNo={a.appointmentNo}
                    doctorName={patientName}
                    specialization="Patient visit"
                    date={a.date}
                    timeSlot={a.timeSlot}
                    visitType={a.visitType}
                    status={a.status}
                    fee={a.fee}
                    paymentStatus={a.paymentStatus}
                    transactionId={a.transactionId || a.payment?.transactionId}
                    onJoinVideo={canJoinVideo ? () => handleJoinVideo(a) : undefined}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px' }}>
                    <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--dim)', flex: 1, margin: 0 }}>Patient: {patientName}</p>
                    {next && (
                      <button
                        type="button"
                        className="btn primary"
                        style={{ padding: '10px 16px', borderRadius: 12, fontSize: 13 }}
                        disabled={advancingId === a._id}
                        onClick={() => handleAdvance(a._id, a.status)}
                      >
                        {advancingId === a._id ? 'Updating…' : `Advance to ${next} →`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!loading && !error && appointments.length === 0 && (
            <div className="card" style={{ borderRadius: 26, padding: 40, textAlign: 'center' }}>
              <p className="font-display" style={{ fontWeight: 800, fontSize: 18 }}>No appointments yet</p>
              <p style={{ fontSize: 14, marginTop: 4, color: 'var(--dim)' }}>Patients who book with you will appear here. For privacy, you only ever see your own patients in this panel.</p>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
