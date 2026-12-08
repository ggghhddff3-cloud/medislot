// Shimmer skeleton placeholders, in the mint/green theme, so the user
// always sees something moving while data loads instead of a blank page
// or a bare "Loading…" line. A skeleton is only shown while a fetch is
// in flight; on error it is replaced by the real error message, never
// left stuck on screen.
export function Skeleton({ width, height, radius = 12, style, className = '' }) {
  return (
    <div
      className={`skeleton ${className}`}
      aria-hidden="true"
      style={{ width: width || '100%', height: height || 16, borderRadius: radius, ...style }}
    />
  );
}

export function DoctorCardSkeleton() {
  return (
    <div className="card" style={{ borderRadius: 24, overflow: 'hidden' }} aria-hidden="true">
      <div className="skeleton" style={{ height: 132, borderRadius: 0 }} />
      <div style={{ padding: 16, display: 'grid', gap: 10 }}>
        <Skeleton width="70%" height={18} />
        <Skeleton width="45%" height={13} />
        <Skeleton height={52} radius={16} />
        <Skeleton height={44} radius={16} />
      </div>
    </div>
  );
}

export function AppointmentCardSkeleton() {
  return (
    <div className="card appointment-card" aria-hidden="true">
      <div className="card-head">
        <Skeleton width={44} height={44} radius={16} />
        <div style={{ flex: 1, display: 'grid', gap: 8 }}>
          <Skeleton width="55%" height={16} />
          <Skeleton width="35%" height={12} />
        </div>
        <Skeleton width={72} height={24} radius={999} />
      </div>
      <div className="appt-grid">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} style={{ display: 'grid', gap: 6 }}>
            <Skeleton width="40%" height={11} />
            <Skeleton width="75%" height={15} />
          </div>
        ))}
      </div>
      <div className="appt-actions">
        <Skeleton height={42} radius={12} />
      </div>
    </div>
  );
}

export function SlotSkeleton() {
  return (
    <div className="slot-grid" aria-hidden="true">
      {Array.from({ length: 8 }).map((_, n) => (
        <Skeleton key={n} height={40} radius={12} />
      ))}
    </div>
  );
}

// Small white spinner for buttons while they are working.
export function Spinner({ label }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span className="spinner" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  );
}
