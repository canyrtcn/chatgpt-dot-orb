/**
 * Lightweight, CSP-immune Main World script injected into the Dot Engine page.
 * Observes RTCPeerConnection, remote audio MediaStreamTracks, and local
 * getUserMedia audio tracks without modifying any application behavior.
 */
export const MEDIA_LIFECYCLE_HOOK_SCRIPT = `
(function () {
  if (window.__dotMediaHooked) return;
  window.__dotMediaHooked = true;

  const livePeers = new Set();
  const liveRemoteAudio = new Set();
  const liveMicTracks = new Set();
  const disconnectTimers = new WeakMap();

  function syncAttrs(opts) {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-dot-hook', '1');
    root.setAttribute('data-dot-rtc-live', String(livePeers.size));
    root.setAttribute('data-dot-remote-audio-live', String(liveRemoteAudio.size));
    root.setAttribute('data-dot-mic-live', String(liveMicTracks.size));
    if (opts && opts.started) {
      root.setAttribute('data-dot-media-started-at', String(Date.now()));
    }
    if (opts && opts.rtcEnded && livePeers.size === 0) {
      root.setAttribute('data-dot-rtc-ended-at', String(Date.now()));
    }
    if (opts && opts.remoteAudioEnded && liveRemoteAudio.size === 0) {
      root.setAttribute('data-dot-remote-audio-ended-at', String(Date.now()));
    }
    if (opts && opts.micEnded && liveMicTracks.size === 0) {
      root.setAttribute('data-dot-mic-ended-at', String(Date.now()));
    }
  }

  function clearDisconnectTimer(pc) {
    const t = disconnectTimers.get(pc);
    if (t) {
      clearTimeout(t);
      disconnectTimers.delete(pc);
    }
  }

  function trackRemoteAudio(track) {
    if (!track || track.kind !== 'audio' || track.readyState !== 'live') return;
    const isNew = !liveRemoteAudio.has(track);
    liveRemoteAudio.add(track);
    syncAttrs({ started: isNew });

    const onEnded = () => {
      const removed = liveRemoteAudio.delete(track);
      syncAttrs({ remoteAudioEnded: removed });
    };
    track.addEventListener('ended', onEnded, { once: true });
  }

  if (typeof window.RTCPeerConnection === 'function') {
    const NativeRTC = window.RTCPeerConnection;
    class ObservedRTCPeerConnection extends NativeRTC {
      constructor(...args) {
        super(...args);

        this.addEventListener('track', (event) => {
          if (event && event.track) {
            trackRemoteAudio(event.track);
          }
        });

        const handleState = () => {
          const cs = this.connectionState;
          const ics = this.iceConnectionState;
          const sig = this.signalingState;

          if (cs === 'connected' || ics === 'connected' || ics === 'completed') {
            clearDisconnectTimer(this);
            const isNew = !livePeers.has(this);
            livePeers.add(this);
            try {
              for (const r of this.getReceivers()) {
                if (r && r.track) trackRemoteAudio(r.track);
              }
            } catch {}
            syncAttrs({ started: isNew });
          } else if (
            cs === 'closed' ||
            cs === 'failed' ||
            ics === 'closed' ||
            ics === 'failed' ||
            sig === 'closed'
          ) {
            clearDisconnectTimer(this);
            const removed = livePeers.delete(this);
            syncAttrs({ rtcEnded: removed });
          } else if (cs === 'disconnected' || ics === 'disconnected') {
            if (livePeers.has(this) && !disconnectTimers.has(this)) {
              const timer = setTimeout(() => {
                disconnectTimers.delete(this);
                const curCs = this.connectionState;
                const curIcs = this.iceConnectionState;
                if (
                  curCs !== 'connected' &&
                  curIcs !== 'connected' &&
                  curIcs !== 'completed'
                ) {
                  const removed = livePeers.delete(this);
                  syncAttrs({ rtcEnded: removed });
                }
              }, 3000);
              disconnectTimers.set(this, timer);
            }
          }
        };

        this.addEventListener('connectionstatechange', handleState);
        this.addEventListener('iceconnectionstatechange', handleState);
        this.addEventListener('signalingstatechange', handleState);
      }

      close() {
        clearDisconnectTimer(this);
        const removed = livePeers.delete(this);
        syncAttrs({ rtcEnded: removed });
        return super.close();
      }
    }
    window.RTCPeerConnection = ObservedRTCPeerConnection;
  }

  if (
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  ) {
    const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async function (constraints) {
      const stream = await origGetUserMedia(constraints);
      try {
        for (const track of stream.getAudioTracks()) {
          if (track.readyState !== 'live') continue;
          liveMicTracks.add(track);
          syncAttrs({ started: true });

          const onTrackEnded = () => {
            const removed = liveMicTracks.delete(track);
            syncAttrs({ micEnded: removed });
          };
          track.addEventListener('ended', onTrackEnded, { once: true });

          const origStop = track.stop.bind(track);
          track.stop = function () {
            try {
              return origStop();
            } finally {
              onTrackEnded();
            }
          };
        }
      } catch {}
      return stream;
    };
  }

  if (document.documentElement) {
    syncAttrs();
  } else {
    document.addEventListener('DOMContentLoaded', () => syncAttrs(), {
      once: true,
    });
  }
})();
`;
