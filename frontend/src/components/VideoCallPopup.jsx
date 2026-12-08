import { useEffect, useRef, useState } from 'react';
import { joinVideoCall, leaveVideoCall } from '../utils/videoCall';
import { formatFriendlyDate } from '../utils/formatDate';

// Full-window video visit, shared by the patient (My Appointments)
// and doctor (Doctor Panel) flows — NOT a small centred box: the
// overlay covers the whole viewport and the Zego OneONoneCall view
// fills the screen.
//
// Stages: config -> connecting -> in-call, or error (shown INSIDE the
// full-window screen, with Retry + Close — never a silent close, never
// just a banner). Config shows the appointment + doctor/patient +
// date/time, mic/camera toggles, a Join button and Cancel. Join fetches
// the token, then the Zego OneONoneCall pre-join view (SDK 2.18.5)
// renders full-screen; Leave/End call closes cleanly back to the list.
export default function VideoCallPopup({ open, appointment, userName, onGetToken, onClose }) {
  const [stage, setStage] = useState('config'); // config | connecting | in-call | error
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [error, setError] = useState('');
  const [connectingNote, setConnectingNote] = useState('Getting your video room ready…');
  const videoContainerRef = useRef(null);
  const videoCallRef = useRef(null);
  const tokenRef = useRef(null);

  // Reset every time a different appointment is opened.
  useEffect(() => {
    if (!open) return;
    setStage('config');
    setMicOn(true);
    setCameraOn(true);
    setError('');
    tokenRef.current = null;
  }, [open, appointment?.appointmentNo]);

  // Start the Zego call once the token is ready and the video area is mounted.
  useEffect(() => {
    if (stage !== 'in-call' || !tokenRef.current || !videoContainerRef.current) return;
    let alive = true;
    joinVideoCall({
      token: tokenRef.current.token,
      appId: tokenRef.current.appId,
      roomId: tokenRef.current.roomId,
      userID: tokenRef.current.userID,
      userName: userName || 'Guest',
      container: videoContainerRef.current,
      micOn,
      cameraOn,
      onLeave: () => {
        if (alive) onClose();
      },
    })
      .then((zp) => {
        videoCallRef.current = zp;
      })
      .catch((err) => {
        if (alive) {
          setError(err.message || 'Could not start the video call. Please try again.');
          setStage('error');
        }
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  if (!open || !appointment) return null;

  async function handleJoin() {
    setError('');
    setStage('connecting');
    setConnectingNote('Getting your video room ready…');
    try {
      const data = await onGetToken();
      if (!data || !data.token) throw new Error('Video is not available for this appointment yet.');
      tokenRef.current = {
        token: data.token,
        appId: data.appId,
        roomId: data.roomId || appointment.appointmentNo,
        userID: data.userID || userName || 'guest',
      };
      setConnectingNote('Connecting to the video call…');
      setStage('in-call');
    } catch (err) {
      setError(err.message || 'Could not start the video call. Please try again.');
      setStage('error');
    }
  }

  function handleClose() {
    leaveVideoCall(videoCallRef.current, videoContainerRef.current);
    videoCallRef.current = null;
    tokenRef.current = null;
    onClose();
  }

  return (
    <div className="vc-overlay" role="dialog" aria-modal="true" aria-label={`Video visit ${appointment.appointmentNo}`}>
      <div className="vc-modal card">
        <div className="vc-modal-head">
          <div>
            <p className="vc-eyebrow">📹 VIDEO VISIT</p>
            <h3 className="font-display">Join video call</h3>
          </div>
          <button type="button" className="vc-close" onClick={handleClose} aria-label="Close video call">
            ✕
          </button>
        </div>

        {stage === 'config' && (
          <div className="vc-full-inner">
            <div className="vc-details">
              <div className="vc-detail-row"><span>Appointment</span><b>{appointment.appointmentNo}</b></div>
              <div className="vc-detail-row"><span>{appointment.personLabel || 'Doctor'}</span><b>{appointment.personName}</b></div>
              {appointment.personSub && <div className="vc-detail-row"><span>Speciality</span><b>{appointment.personSub}</b></div>}
              <div className="vc-detail-row"><span>Date</span><b>{formatFriendlyDate(appointment.date)}</b></div>
              <div className="vc-detail-row"><span>Time</span><b>{appointment.timeSlot} • 30 min</b></div>
              {appointment.fee != null && <div className="vc-detail-row"><span>Fee</span><b>₹{appointment.fee}{appointment.paymentStatus === 'paid' ? ' • Paid' : ''}</b></div>}
            </div>
            <p className="muted small" style={{ marginTop: 12 }}>
              Check your mic and camera before you join. You can still turn them on or off inside the call.
            </p>
            <div className="vc-toggles">
              <button type="button" className={`vc-toggle${micOn ? ' on' : ''}`} onClick={() => setMicOn((v) => !v)} aria-pressed={micOn}>
                <span className="vc-toggle-icon">{micOn ? '🎙️' : '🔇'}</span>
                <span><b>Microphone</b><small>{micOn ? 'On — you will be heard' : 'Off — muted when you join'}</small></span>
                <span className="vc-toggle-pill">{micOn ? 'ON' : 'OFF'}</span>
              </button>
              <button type="button" className={`vc-toggle${cameraOn ? ' on' : ''}`} onClick={() => setCameraOn((v) => !v)} aria-pressed={cameraOn}>
                <span className="vc-toggle-icon">{cameraOn ? '📹' : '🚫'}</span>
                <span><b>Camera</b><small>{cameraOn ? 'On — your video will be seen' : 'Off — video hidden when you join'}</small></span>
                <span className="vc-toggle-pill">{cameraOn ? 'ON' : 'OFF'}</span>
              </button>
            </div>
            <div className="vc-actions">
              <button type="button" className="btn ghost" onClick={handleClose}>Cancel</button>
              <button type="button" className="btn primary vc-join-btn" onClick={handleJoin}>📹 Join video call</button>
            </div>
          </div>
        )}

        {stage === 'connecting' && (
          <div className="vc-full-inner vc-connecting">
            <div className="skeleton vc-video-skeleton" aria-hidden="true" />
            <p style={{ fontWeight: 700, marginTop: 16 }}>{connectingNote}</p>
            <p className="muted small">This usually takes a few seconds. Please don&apos;t close this window.</p>
            <div className="vc-actions">
              <button type="button" className="btn ghost" onClick={handleClose}>Cancel</button>
            </div>
          </div>
        )}

        {stage === 'in-call' && (
          <div className="vc-call">
            <div className="vc-video-wrap" ref={videoContainerRef} />
            <div className="vc-actions">
              <button type="button" className="btn danger" onClick={handleClose}>Leave / End call</button>
            </div>
          </div>
        )}

        {stage === 'error' && (
          <div className="vc-full-inner vc-error-box">
            <span className="vc-error-icon" aria-hidden="true">⚠️</span>
            <h4 className="font-display">Video call couldn&apos;t start</h4>
            <p className="error" role="alert">{error}</p>
            <p className="muted small">Your appointment is still booked — nothing was cancelled. Check your connection and try again.</p>
            <div className="vc-actions">
              <button type="button" className="btn ghost" onClick={handleClose}>Close</button>
              <button type="button" className="btn primary" onClick={() => setStage('config')}>Try again</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
