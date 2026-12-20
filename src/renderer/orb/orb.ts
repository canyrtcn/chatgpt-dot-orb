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

// ==================== LIGHTWEIGHT 32-BIT FLOAT VOICE-REACTIVE METER ====================
// Runs ONLY while state === 'IN_CALL' && !muted (~22 Hz, zero idle mic/CPU/RAM).
// Uses getFloatTimeDomainData (full 32-bit float resolution, avoiding 8-bit quantization)
// plus automatic noise-floor & speech-peak normalization so quiet indoor speech reacts smoothly.
let voiceMeterWanted = false;
let voiceStarting = false;
let voiceStartDelayTimer: ReturnType<typeof setTimeout> | null = null;
let voiceStream: MediaStream | null = null;
let voiceAudioCtx: AudioContext | null = null;
let voiceAnalyser: AnalyserNode | null = null;
let voiceSamples: Float32Array<ArrayBuffer> | null = null;
let voicePollTimer: ReturnType<typeof setInterval> | null = null;
let smoothedVoiceLevel = 0;
let adaptiveNoiseFloor = 0.0012;
let adaptiveSpeechPeak = 0.012;
let lastAppliedScale = '1';

function applyVoiceVisuals(level: number): void {
  const clamped = Math.max(0, Math.min(1, level));
  // Clearly noticeable yet graceful organic swell: 1.000 -> 1.180
  const scale = (1 + clamped * 0.18).toFixed(3);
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
  adaptiveNoiseFloor = 0.0012;
  adaptiveSpeechPeak = 0.012;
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

    if (!voiceMeterWanted) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    const ctx = new AudioContext({ latencyHint: 'playback' });
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);

    voiceStream = stream;
    voiceAudioCtx = ctx;
    voiceAnalyser = analyser;
    voiceSamples = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    voicePollTimer = setInterval(() => {
      if (!voiceAnalyser || !voiceSamples) return;
      voiceAnalyser.getFloatTimeDomainData(voiceSamples);

      let sumSq = 0;
      const len = voiceSamples.length;
      for (let i = 0; i < len; i++) {
        const s = voiceSamples[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / len);

      // Track quiet room noise floor (down to 0.0005, up to 0.012)
      if (rms < adaptiveNoiseFloor * 1.45) {
        adaptiveNoiseFloor = Math.max(
          0.0005,
          Math.min(0.012, adaptiveNoiseFloor * 0.92 + rms * 0.08),
        );
      }

      const gate = Math.max(0.0014, adaptiveNoiseFloor * 1.3);
      const above = Math.max(0, rms - gate);

      // Auto-calibrate speech peak to the user's own microphone gain
      if (above > adaptiveSpeechPeak) {
        adaptiveSpeechPeak = adaptiveSpeechPeak * 0.72 + above * 0.28;
      } else {
        adaptiveSpeechPeak = Math.max(0.009, adaptiveSpeechPeak * 0.992);
      }

      const linear = above <= 0 ? 0 : Math.min(1, above / adaptiveSpeechPeak);
      // Responsive perceptual curve so normal relaxed speech produces clear movement
      const shaped = linear > 0 ? Math.pow(linear, 0.56) : 0;
      const alpha = shaped > smoothedVoiceLevel ? 0.58 : 0.26;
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
