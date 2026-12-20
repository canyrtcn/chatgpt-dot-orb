import { getTranslations } from '../../shared/i18n';
import type { OrbSnapshot } from '../../shared/types';

interface DotOrbBridge {
  getSnapshot: () => Promise<OrbSnapshot>;
  onStateUpdate: (callback: (snapshot: OrbSnapshot) => void) => () => void;
  clickOrb: () => void;
  openContextMenu: () => void;
  dragStart: () => void;
  dragMove: () => void;
  dragEnd: () => void;
  toggleMute: () => void;
  endCall: () => void;
  toggleDotWindow: () => void;
}

declare global {
  interface Window {
    dotOrb: DotOrbBridge;
  }
}

const DRAG_THRESHOLD_PX = 5;

const stageEl = document.getElementById('stage') as HTMLElement;
const orbEl = document.getElementById('orb') as HTMLElement;
const customAvatarEl = document.getElementById('custom-avatar') as HTMLImageElement;

let pointerDown = false;
let activePointerId: number | null = null;
let isDragging = false;
let startClientX = 0;
let startClientY = 0;
let dragMovePending = false;

// ==================== LIGHTWEIGHT USER VOICE-REACTIVE METER ====================
// Runs ONLY while state === 'IN_CALL' && !muted (~22 Hz, zero idle mic/CPU/RAM).
// Deferred by 900ms with raw audio (no duplicate WebRTC APM) so it never competes
// with ChatGPT Dot's initial WASAPI/WebRTC microphone acquisition on Windows.
let voiceMeterWanted = false;
let voiceStarting = false;
let voiceStartDelayTimer: ReturnType<typeof setTimeout> | null = null;
let voiceStream: MediaStream | null = null;
let voiceAudioCtx: AudioContext | null = null;
let voiceAnalyser: AnalyserNode | null = null;
let voiceSamples: Uint8Array<ArrayBuffer> | null = null;
let voicePollTimer: ReturnType<typeof setInterval> | null = null;
let smoothedVoiceLevel = 0;
let adaptiveNoiseFloor = 0.0055;
let lastAppliedScale = '1';

function applyVoiceVisuals(level: number): void {
  const clamped = Math.max(0, Math.min(1, level));
  // Organic responsive swell: 1.000 -> 1.150
  const scale = (1 + clamped * 0.15).toFixed(3);
  if (scale !== lastAppliedScale) {
    lastAppliedScale = scale;
    document.documentElement.style.setProperty('--voice-scale', scale);
    document.documentElement.style.setProperty('--voice-energy', clamped.toFixed(2));
  }
}

function stopVoiceMeter(): void {
  voiceMeterWanted = false;
  if (voiceStartDelayTimer) {
    clearTimeout(voiceStartDelayTimer);
    voiceStartDelayTimer = null;
  }
  if (voicePollTimer) {
    clearInterval(voicePollTimer);
    voicePollTimer = null;
  }
  if (voiceStream) {
    for (const track of voiceStream.getTracks()) {
      track.stop();
    }
    voiceStream = null;
  }
  if (voiceAudioCtx) {
    void voiceAudioCtx.close().catch(() => {});
    voiceAudioCtx = null;
  }
  voiceAnalyser = null;
  voiceSamples = null;
  smoothedVoiceLevel = 0;
  adaptiveNoiseFloor = 0.0055;
  applyVoiceVisuals(0);
}

async function openVoiceMeterStream(): Promise<void> {
  if (!voiceMeterWanted || voiceStream || voiceStarting) return;
  if (!navigator.mediaDevices?.getUserMedia) return;

  voiceStarting = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
      video: false,
    });

    // If call ended or muted while mic was opening, release immediately
    if (!voiceMeterWanted) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    const ctx = new AudioContext({ latencyHint: 'playback' });
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    source.connect(analyser);

    voiceStream = stream;
    voiceAudioCtx = ctx;
    voiceAnalyser = analyser;
    voiceSamples = new Uint8Array(new ArrayBuffer(analyser.fftSize));

    // Poll at ~22 Hz (45ms) with an adaptive noise floor + sensitive voice curve
    // so relaxed conversational volume animates the orb smoothly without shouting.
    voicePollTimer = setInterval(() => {
      if (!voiceAnalyser || !voiceSamples) return;
      voiceAnalyser.getByteTimeDomainData(voiceSamples);

      let sumSq = 0;
      const len = voiceSamples.length;
      for (let i = 0; i < len; i++) {
        const centered = (voiceSamples[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / len);

      // Slowly adapt background room floor during quiet frames (clamped 0.003..0.022)
      if (rms < adaptiveNoiseFloor * 1.35) {
        adaptiveNoiseFloor = Math.max(
          0.003,
          Math.min(0.022, adaptiveNoiseFloor * 0.94 + rms * 0.06),
        );
      }

      const gate = Math.max(0.005, adaptiveNoiseFloor * 1.45);
      const linear = rms <= gate ? 0 : Math.min(1, (rms - gate) / 0.042);
      // Gentle perceptual curve boosts normal speaking levels while staying capped on loud peaks
      const shaped = linear > 0 ? Math.pow(linear, 0.72) : 0;
      const alpha = shaped > smoothedVoiceLevel ? 0.5 : 0.24;
      smoothedVoiceLevel = smoothedVoiceLevel * (1 - alpha) + shaped * alpha;
      if (smoothedVoiceLevel < 0.012) smoothedVoiceLevel = 0;

      applyVoiceVisuals(smoothedVoiceLevel);
    }, 45);
  } catch {
    // Gracefully skip mic meter if hardware/device denies secondary stream
    stopVoiceMeter();
  } finally {
    voiceStarting = false;
  }
}

function scheduleVoiceMeterStart(): void {
  voiceMeterWanted = true;
  if (voiceStream || voiceStarting || voiceStartDelayTimer) return;
  voiceStartDelayTimer = setTimeout(() => {
    voiceStartDelayTimer = null;
    void openVoiceMeterStream();
  }, 900);
}

function syncVoiceMeter(snapshot: OrbSnapshot): void {
  const shouldMeasure = snapshot.state === 'IN_CALL' && !snapshot.muted;
  if (shouldMeasure) {
    scheduleVoiceMeterStart();
  } else {
    stopVoiceMeter();
  }
}

function renderSnapshot(snapshot: OrbSnapshot): void {
  const tr = getTranslations(snapshot.language);
  document.documentElement.lang = snapshot.language;
  document.documentElement.style.setProperty('--orb-size', `${snapshot.orbSize}px`);
  orbEl.setAttribute('aria-label', tr.orbAriaLabel);

  stageEl.dataset.state = snapshot.state;
  stageEl.dataset.muted = String(snapshot.muted);
  stageEl.dataset.speaking = String(snapshot.speaking);

  if (snapshot.customAvatarUrl) {
    if (customAvatarEl.src !== snapshot.customAvatarUrl) {
      customAvatarEl.src = snapshot.customAvatarUrl;
    }
    orbEl.classList.add('has-custom-avatar');
  } else {
    orbEl.classList.remove('has-custom-avatar');
    customAvatarEl.removeAttribute('src');
  }

  syncVoiceMeter(snapshot);
}

// ==================== CLICK vs DRAG ====================
orbEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointerDown = true;
  isDragging = false;
  activePointerId = e.pointerId;
  startClientX = e.clientX;
  startClientY = e.clientY;
  try {
    orbEl.setPointerCapture(e.pointerId);
  } catch {
    // Ignore pointer capture errors
  }
});

orbEl.addEventListener('pointermove', (e) => {
  if (!pointerDown || e.pointerId !== activePointerId) return;

  if (!isDragging) {
    const distance = Math.hypot(e.clientX - startClientX, e.clientY - startClientY);
    if (distance >= DRAG_THRESHOLD_PX) {
      isDragging = true;
      orbEl.classList.add('dragging');
      window.dotOrb.dragStart();
    } else {
      return;
    }
  }

  if (!dragMovePending) {
    dragMovePending = true;
    requestAnimationFrame(() => {
      dragMovePending = false;
      if (isDragging) {
        window.dotOrb.dragMove();
      }
    });
  }
});

function finishPointerInteraction(e: PointerEvent, cancelled: boolean): void {
  if (!pointerDown || e.pointerId !== activePointerId) return;

  const wasDragging = isDragging;
  pointerDown = false;
  isDragging = false;
  activePointerId = null;
  orbEl.classList.remove('dragging');

  try {
    if (orbEl.hasPointerCapture(e.pointerId)) {
      orbEl.releasePointerCapture(e.pointerId);
    }
  } catch {
    // Ignore
  }

  if (wasDragging) {
    window.dotOrb.dragEnd();
  } else if (!cancelled) {
    window.dotOrb.clickOrb();
  }
}

orbEl.addEventListener('pointerup', (e) => finishPointerInteraction(e, false));
orbEl.addEventListener('pointercancel', (e) => finishPointerInteraction(e, true));

orbEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    window.dotOrb.clickOrb();
  }
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.dotOrb.openContextMenu();
});

window.addEventListener('beforeunload', () => {
  stopVoiceMeter();
});

async function init(): Promise<void> {
  window.dotOrb.onStateUpdate(renderSnapshot);
  const initial = await window.dotOrb.getSnapshot();
  renderSnapshot(initial);
}

void init();
