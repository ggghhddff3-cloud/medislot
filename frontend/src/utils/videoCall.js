// Shared video-call helper for patient and doctor video visits.
// Loads the Zego UIKit Prebuilt script on demand (only when a video
// visit is actually joined) and joins a room with a server-issued token.
// Never fakes a call: callers only invoke this after a successful
// video-token request, and errors are surfaced to the caller.

// Version-pinned to 2.18.5, same as the private site — an unpinned
// URL can silently load a newer, incompatible UIKit build.
const ZEGO_SCRIPT_URL =
  'https://unpkg.com/@zegocloud/zego-uikit-prebuilt@2.18.5/zego-uikit-prebuilt.js';

let scriptPromise = null;

export function loadZegoScript() {
  if (window.ZegoUIKitPrebuilt) return Promise.resolve(window.ZegoUIKitPrebuilt);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = ZEGO_SCRIPT_URL;
      script.async = true;
      script.onload = () => {
        if (window.ZegoUIKitPrebuilt) resolve(window.ZegoUIKitPrebuilt);
        else reject(new Error('The video call library did not load. Please try again.'));
      };
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error('Could not load the video call library. Check your connection and try again.'));
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

// Join a video room. `token` is the server-issued token, `appId` the Zego
// app id returned with it, `roomId` the appointment number, and userID /
// userName identify the person joining. Returns the call instance, which
// the caller passes to leaveVideoCall() when the visit ends.
export async function joinVideoCall({ token, appId, roomId, userID, userName, container, micOn = true, cameraOn = true, onLeave }) {
  const ZegoUIKitPrebuilt = await loadZegoScript();
  let kitToken = token;
  // The Worker returns a ready-made token04 kit token
  // ("04" + base64(packed) + "#" + base64(meta)), so use it as-is.
  // Only build a kit token from a plain server token otherwise.
  const isKitToken = typeof token === 'string' && token.startsWith('04');
  if (!isKitToken && typeof ZegoUIKitPrebuilt.generateKitTokenForProduction === 'function' && appId) {
    kitToken = ZegoUIKitPrebuilt.generateKitTokenForProduction(
      appId,
      token,
      roomId,
      String(userID),
      userName
    );
  }
  const zp = ZegoUIKitPrebuilt.create(kitToken);
  zp.joinRoom({
    container,
    // 1-on-1 call, same as the private site (not VideoConference).
    scenario: { mode: ZegoUIKitPrebuilt.OneONoneCall },
    showPreJoinView: true,
    turnOnMicrophoneWhenJoining: micOn,
    turnOnCameraWhenJoining: cameraOn,
    showScreenSharingButton: false,
    sharedLinks: [],
    onLeaveRoom: () => {
      if (onLeave) onLeave();
    },
  });
  return zp;
}

export function leaveVideoCall(zp, container) {
  try {
    if (zp && typeof zp.leaveRoom === 'function') zp.leaveRoom();
  } catch {
    // Already left — nothing to do.
  }
  try {
    if (zp && typeof zp.destroy === 'function') zp.destroy();
  } catch {
    // Already cleaned up — nothing to do.
  }
  if (container) container.innerHTML = '';
}
