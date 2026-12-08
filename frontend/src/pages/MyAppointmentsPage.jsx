import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AppointmentCard from '../components/AppointmentCard';
import VideoCallPopup from '../components/VideoCallPopup';
import { AppointmentCardSkeleton, Skeleton } from '../components/Skeleton';

const API_URL = import.meta.env.VITE_API_URL;
const STATUSES = ['All', 'booked', 'checked-in', 'in-consultation', 'completed', 'cancelled'];
const STATUS_LABELS = { All: 'All statuses', booked: 'Booked', 'checked-in': 'Checked-in', 'in-consultation': 'In consultation', completed: 'Completed', cancelled: 'Cancelled' };
const VISIT_TYPES = ['All', 'in-person', 'video'];

export default function MyAppointmentsPage() {
  const { token, user, logout } = useAuth();
  const navigate = useNavigate();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  // Video call is a proper pre-join popup (VideoCallPopup): it fetches
  // the token only after the user taps Join inside the popup, and shows
  // any error inside the popup — never a silent close or a bare banner.
  const [videoAppt, setVideoAppt] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`${API_URL}/appointments/my`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          logout();
          navigate('/', { replace: true });
          return;
        }
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body.message || 'Failed to load appointments');
        }
        if (!cancelled) setAppointments(body.data || []);
      } catch {
        if (!cancelled) setError('Unable to load your appointments. Please try again.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token, logout, navigate]);

  // Opening the popup only shows the pre-join config; the token is
  // fetched by the popup when the user taps Join inside it.
  function handleJoinVideo(appointmentNo) {
    const target = appointments.find((a) => a.appointmentNo === appointmentNo);
    if (!target) return;
    setVideoAppt({
      _id: target._id,
      appointmentNo: target.appointmentNo,
      personLabel: 'Doctor',
      personName: target.doctorId?.name || 'Unknown doctor',
      personSub: target.doctorId?.specialization,
      date: target.date,
      timeSlot: target.timeSlot,
      fee: target.fee,
      paymentStatus: target.paymentStatus,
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

  async function handleCancel(appointmentNo) {
    const target = appointments.find((a) => a.appointmentNo === appointmentNo);
    if (!target) return;
    try {
      const res = await fetch(`${API_URL}/appointments/${target._id}/cancel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message || 'Could not cancel the appointment.');
        return;
      }
      // Update that appointment in state from the response — no full re-fetch.
      setAppointments((prev) => prev.map((a) => (a._id === body.data._id ? body.data : a)));
    } catch {
      setError('Unable to load your appointments. Please try again.');
    }
  }

  // Client-side filters combine on the already-fetched array — no new API call.
  const visible = appointments.filter(
    (a) =>
      (statusFilter === 'All' || a.status === statusFilter) &&
      (typeFilter === 'All' || a.visitType === typeFilter)
  );

  // Private counts "upcoming" as booked only.
  const upcoming = appointments.filter((a) => a.status === 'booked').length;

  return (
    <main className="page">
      <section style={{ maxWidth: 960, margin: '0 auto' }}>
        <div className="page-head">
          <div>
            <h1>My appointments</h1>
            {loading ? (
              <Skeleton width={260} height={14} style={{ marginTop: 8 }} />
            ) : (
              <p>{appointments.length} total • {upcoming} upcoming — filters apply instantly, no re-fetch.</p>
            )}
          </div>
          <div className="upcoming-badge">
            <span className="upcoming-icon">📈</span>
            {loading ? (
              <div><Skeleton width={90} height={16} /><Skeleton width={70} height={11} style={{ marginTop: 4 }} /></div>
            ) : (
              <div><b>{upcoming} upcoming</b><span>booked &amp; waiting</span></div>
            )}
          </div>
        </div>

        {/* Filter bar — private: one white card, gradient-active status pills,
            visible visit-type select, accent count chip */}
        <div className="card filter-bar">
          <div className="pill-filters" role="group" aria-label="Filter by status">
            {STATUSES.map((s) => (
              <button key={s} type="button" className={`pill-filter ${statusFilter === s ? 'active' : ''}`} onClick={() => setStatusFilter(s)} aria-pressed={statusFilter === s}>
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
          <div className="filter-right">
            <label htmlFor="filter-type">Visit type</label>
            <select id="filter-type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              {VISIT_TYPES.map((t) => (
                <option key={t} value={t}>{t === 'All' ? 'All' : t}</option>
              ))}
            </select>
            <span className="count-chip">{visible.length} of {appointments.length}</span>
          </div>
          <label className="sr-only">
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className="error" style={{ marginTop: 16 }}>{error}</p>}

        {loading && (
          <div className="cards" aria-label="Loading your appointments">
            <Skeleton width="40%" height={14} style={{ marginBottom: 4 }} />
            {[0, 1, 2].map((n) => <AppointmentCardSkeleton key={n} />)}
          </div>
        )}

        <VideoCallPopup
          open={!!videoAppt}
          appointment={videoAppt}
          userName={user?.name || 'Patient'}
          onGetToken={getVideoToken}
          onClose={() => setVideoAppt(null)}
        />

        {!loading && !error && visible.length === 0 && (
          <div className="card empty-state">
            <span className="empty-icon">📅</span>
            <h3>No appointments match</h3>
            <p>Try a different filter — or book your first visit from the Book tab.</p>
          </div>
        )}

        <div className="cards" style={{ marginTop: 20 }}>
          {visible.map((a) => (
            <AppointmentCard
              key={a._id}
              appointmentNo={a.appointmentNo}
              doctorName={a.doctorId?.name || 'Unknown doctor'}
              specialization={a.doctorId?.specialization}
              date={a.date}
              timeSlot={a.timeSlot}
              visitType={a.visitType}
              status={a.status}
              fee={a.fee}
              onCancel={handleCancel}
              paymentStatus={a.paymentStatus}
              transactionId={a.transactionId || a.payment?.transactionId}
              onJoinVideo={handleJoinVideo}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
