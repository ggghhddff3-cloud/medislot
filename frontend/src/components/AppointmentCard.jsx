// Presentational component only: it receives data + callbacks
// and never calls the API itself.
// Layout copied from the private AppointmentCard: rounded-22 white card,
// gradient avatar, dotted status pill, 2x2 icon cells, violet Join-video
// gradient, soft-red Cancel button. Status colours are the private tokens.
const STATUS = {
  booked: { bg: '#dbeafe', fg: '#1e40af', dot: '#2563eb', label: 'Booked' },
  'checked-in': { bg: '#ccfbf1', fg: '#115e59', dot: '#0d9488', label: 'Checked in' },
  'in-consultation': { bg: '#fef3c7', fg: '#92400e', dot: '#d97706', label: 'In consultation' },
  completed: { bg: '#dcfce7', fg: '#166534', dot: '#16a34a', label: 'Completed' },
  cancelled: { bg: '#e5e7eb', fg: '#374151', dot: '#6b7280', label: 'Cancelled' },
};

import { formatFriendlyDate } from '../utils/formatDate';

const VIDEO_JOINABLE = ['booked', 'checked-in', 'in-consultation'];

function initials(name) {
  return (name || '?').replace(/^Dr\.?\s+/i, '').split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

export default function AppointmentCard({
  appointmentNo,
  doctorName,
  specialization,
  date,
  timeSlot,
  visitType,
  status,
  fee,
  onCancel,
  paymentStatus,
  transactionId,
  onJoinVideo,
}) {
  const c = STATUS[status] || STATUS.booked;
  // The date is shown exactly once, in the one friendly format
  // ("Fri, 8 Jan 2027") — never also as 08/01/2027 underneath it.
  const friendlyDate = formatFriendlyDate(date);
  const isVideo = visitType === 'video';
  const canJoinVideo = isVideo && VIDEO_JOINABLE.includes(status) && typeof onJoinVideo === 'function';
  const isCancelled = status === 'cancelled';

  return (
    <article className={`card appointment-card${isCancelled ? ' cancelled' : ''}`}>
      <div className="card-head">
        <span className="doc-avatar" aria-hidden="true">{initials(doctorName)}</span>
        <div>
          <strong>{doctorName}</strong>
          <div className="muted small">{specialization || 'General consultation'} • {appointmentNo}</div>
        </div>
        <span style={{ flex: 1 }} />
        <span className="pill" style={{ background: c.bg, color: c.fg }}>
          <span className="pill-dot" style={{ background: c.dot }} />
          {c.label}
        </span>
      </div>
      <div className="appt-grid">
        <div className="appt-cell">
          <span className="appt-icon" aria-hidden="true">📅</span>
          <div><span className="label">Date</span><b>{friendlyDate}</b></div>
        </div>
        <div className="appt-cell">
          <span className="appt-icon" aria-hidden="true">🕐</span>
          <div><span className="label">Time</span><b>{timeSlot}</b><span className="sub">30 min slot</span></div>
        </div>
        <div className="appt-cell">
          <span className="appt-icon amber" aria-hidden="true">₹</span>
          <div>
            <span className="label">{paymentStatus === 'paid' ? 'Fee paid' : 'Fee'}</span>
            <b>₹{fee}{' '}
              {paymentStatus === 'paid' && <span className="paid-tag">✓ PAID</span>}
              {paymentStatus === 'failed' && <span className="failed-tag">⚠ PAYMENT FAILED</span>}
            </b>
            {paymentStatus === 'paid' && transactionId && <span className="sub">Txn {transactionId}</span>}
          </div>
        </div>
        <div className="appt-cell">
          <span className={`appt-icon${isVideo ? ' violet' : ''}`} aria-hidden="true">{isVideo ? '📹' : '📍'}</span>
          <div>
            <span className="label">Visit</span>
            <b style={{ textTransform: 'capitalize' }}>{visitType}{isVideo && <span className="video-tag" style={{ marginLeft: 6 }}>VIDEO</span>}</b>
          </div>
        </div>
      </div>
      {(canJoinVideo || status === 'booked') && (
        <div className="appt-actions">
          {canJoinVideo && (
            <button type="button" className="btn btn-video" onClick={() => onJoinVideo(appointmentNo)}>
              📹 Join video call
            </button>
          )}
          {status === 'booked' && onCancel && (
            <button type="button" className="btn btn-cancel" onClick={() => onCancel(appointmentNo)}>
              ✕ Cancel appointment
            </button>
          )}
        </div>
      )}
    </article>
  );
}
