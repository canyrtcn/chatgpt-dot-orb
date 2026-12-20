/**
 * Lightweight, CSP-immune Main World script injected into the Dot Engine page.
 * Observes RTCPeerConnection, remote audio MediaStreamTracks, local getUserMedia
 * audio tracks, voice WebSockets, and RTP packet flow without altering behavior.
 */
export const MEDIA_LIFECYCLE_HOOK_SCRIPT = `
(function () {
  if (window.__dotMediaHooked) return;
  window.__dotMediaHooked = true;

  const livePeers = new Set();
  const liveRemoteAudio = new Set();
  const liveMicTracks = new Set();
  const liveVoiceSockets = new Set();
  const disconnectTimers = new WeakMap();

  const VOICE_WS_RE = /(livekit|realtime|voice|rtc|turn|media|wss?:\\/\\/[^/]*livekit)/i;

  let statsTimer = null;
  let lastTotalRtpPackets = 0;
  let lastRtpAdvanceAt = 0;
  let sawRtpFlow = false;

  function syncAttrs(opts) {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-dot-hook', '1');
    root.setAttribute('data-dot-rtc-live', String(livePeers.size));
    root.setAttribute('data-dot-remote-audio-live', String(liveRemoteAudio.size));
    root.setAttribute('data-dot-mic-live', String(liveMicTracks.size));
    root.setAttribute('data-dot-ws-live', String(liveVoiceSockets.size));

    const now = String(Date.now());
    if (opts && opts.started) {
      root.setAttribute('data-dot-media-started-at', now);
    }
    if (opts && opts.rtcEnded && livePeers.size === 0) {
      root.setAttribute('data-dot-rtc-ended-at', now);
    }
    if (opts && opts.rtcStalled) {
      root.setAttribute('data-dot-rtc-stalled-at', now);
    }
    if (opts && opts.remoteAudioEnded && liveRemoteAudio.size === 0) {
      root.setAttribute('data-dot-remote-audio-ended-at', now);
    }
    if (opts && opts.micEnded && liveMicTracks.size === 0) {
      root.setAttribute('data-dot-mic-ended-at', now);
    }
    if (opts && opts.wsEnded && liveVoiceSockets.size === 0) {
      root.setAttribute('data-dot-ws-ended-at', now);
    }
  }

  function stopStatsMonitor() {
    if (statsTimer) {
      clearInterval(statsTimer);
      statsTimer = null;
    }
    lastTotalRtpPackets = 0;
    lastRtpAdvanceAt = 0;
    sawRtpFlow = false;
  }

  function ensureStatsMonitor() {
    if (statsTimer || livePeers.size === 0) return;
    lastTotalRtpPackets = 0;
    lastRtpAdvanceAt = Date.now();
    sawRtpFlow = false;

    statsTimer = setInterval(async () => {
      if (livePeers.size === 0) {
        stopStatsMonitor();
        return;
      }
      let totalPackets = 0;
      for (const pc of Array.from(livePeers)) {
        try {
          if (pc.connectionState === 'closed' || pc.signalingState === 'closed') {
            livePeers.delete(pc);
            syncAttrs({ rtcEnded: true });
            continue;
          }
          const stats = await pc.getStats();
          stats.forEach((report) => {
            if (
              (report.type === 'inbound-rtp' || report.type === 'outbound-rtp') &&
              (report.kind === 'audio' || report.mediaType === 'audio')
            ) {
              totalPackets += (report.packetsReceived || 0) + (report.packetsSent || 0);
            }
          });
        } catch {}
      }

      if (totalPackets > lastTotalRtpPackets) {
        lastTotalRtpPackets = totalPackets;
        lastRtpAdvanceAt = Date.now();
        sawRtpFlow = true;
      } else if (sawRtpFlow && Date.now() - lastRtpAdvanceAt >= 4200) {
        // Both inbound and outbound audio RTP packets completely stopped flowing
        sawRtpFlow = false;
        syncAttrs({ rtcStalled: true });
      }
    }, 1400);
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
            ensureStatsMonitor();
          } else if (
            cs === 'closed' ||
            cs === 'failed' ||
            ics === 'closed' ||
            ics === 'failed' ||
            sig === 'closed'
          ) {
            clearDisconnectTimer(this);
            const removed = livePeers.delete(this);
            if (livePeers.size === 0) stopStatsMonitor();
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
                  if (livePeers.size === 0) stopStatsMonitor();
                  syncAttrs({ rtcEnded: removed });
                }
              }, 2800);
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
        if (livePeers.size === 0) stopStatsMonitor();
        syncAttrs({ rtcEnded: removed });
        return super.close();
      }
    }
    window.RTCPeerConnection = ObservedRTCPeerConnection;
  }

  if (typeof window.WebSocket === 'function') {
    const NativeWS = window.WebSocket;
    class ObservedWebSocket extends NativeWS {
      constructor(url, protocols) {
        if (protocols !== undefined) {
          super(url, protocols);
        } else {
          super(url);
        }
        try {
          const urlStr = String(url || '');
          if (VOICE_WS_RE.test(urlStr)) {
            this.addEventListener('open', () => {
              liveVoiceSockets.add(this);
              syncAttrs({ started: true });
            });
            const onClose = () => {
              const removed = liveVoiceSockets.delete(this);
              syncAttrs({ wsEnded: removed });
            };
            this.addEventListener('close', onClose, { once: true });
          }
        } catch {}
      }
    }
    window.WebSocket = ObservedWebSocket;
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
