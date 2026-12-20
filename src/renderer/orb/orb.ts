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
const plasmaEl = document.querySelector('.orb-plasma') as HTMLElement | null;
const customAvatarEl = document.getElementById('custom-avatar') as HTMLImageElement;

let pointerDown = false;
let activePointerId: number | null = null;
let isDragging = false;
let isHovered = false;
let startClientX = 0;
let startClientY = 0;
let dragMovePending = false;
let latestSnapshot: OrbSnapshot | null = null;

// ==================== SEAMLESS UNIFIED PLASMA ROTATION CONTROLLER ====================
// Single continuous angle source (plasmaDeg) across ALL states so hover enter/leave,
// connecting, speaking, and returning to idle NEVER teleport or jump back to 0 deg.
// - IDLE + gentle: ~8 FPS lightweight timer (~0.16% GPU CPU)
// - IDLE + hover-only: completely paused at current angle (0% CPU)
// - Hover / CONNECTING / IN_CALL: smooth rAF advancing from the exact current angle
let idleAnimTimer: ReturnType<typeof setInterval> | null = null;
let smoothRafId: number | null = null;
let lastRafTs = 0;
let plasmaDeg = 0;

function applyPlasmaAngle(): void {
  if (!plasmaEl) return;
  plasmaEl.style.transform = `rotate(${plasmaDeg.toFixed(2)}deg)`;
}

function getSmoothDegPerSec(): number {
  const snap = latestSnapshot;
  if (!snap) return 0;
  if (snap.state === 'CONNECTING') return 100;
  if (snap.state === 'IN_CALL') return snap.speaking ? 125 : 36;
  if (snap.state === 'IDLE' && isHovered) return 42;
  return 0;
}

function stopIdleAnimation(): void {
  if (idleAnimTimer) {
    clearInterval(idleAnimTimer);
    idleAnimTimer = null;
  }
  if (smoothRafId !== null) {
    cancelAnimationFrame(smoothRafId);
    smoothRafId = null;
    lastRafTs = 0;
  }
}

function runSmoothFrame(ts: number): void {
  smoothRafId = null;
  const speed = getSmoothDegPerSec();
  if (speed <= 0 || document.hidden || latestSnapshot?.customAvatarUrl) {
    lastRafTs = 0;
    syncIdleAnimation();
    return;
  }
  if (lastRafTs > 0) {
    const dtSec = Math.min(0.1, (ts - lastRafTs) / 1000);
    plasmaDeg = (plasmaDeg + speed * dtSec) % 360;
    applyPlasmaAngle();
  }
  lastRafTs = ts;
  smoothRafId = requestAnimationFrame(runSmoothFrame);
}

function setHovered(next: boolean): void {
  if (isHovered === next) return;
  isHovered = next;
  orbEl.classList.toggle('is-hovered', next);
  syncIdleAnimation();
}

function syncIdleAnimation(): void {
  const snap = latestSnapshot;
  if (!snap || !plasmaEl || snap.customAvatarUrl || document.hidden) {
    stopIdleAnimation();
    return;
  }

  // Active states or hover: smooth rAF continuing from exact current plasmaDeg
  if (getSmoothDegPerSec() > 0) {
    if (idleAnimTimer) {
      clearInterval(idleAnimTimer);
      idleAnimTimer = null;
    }
    if (smoothRafId === null) {
      lastRafTs = 0;
      smoothRafId = requestAnimationFrame(runSmoothFrame);
    }
    return;
  }

  // Stop smooth rAF cleanly, preserving exact plasmaDeg without snapping
  if (smoothRafId !== null) {
    cancelAnimationFrame(smoothRafId);
    smoothRafId = null;
    lastRafTs = 0;
  }

  // IDLE + gentle: continue smoothly from exact plasmaDeg at low-CPU ~8 FPS
  if (snap.state === 'IDLE' && snap.idleAnimationMode === 'gentle') {
    if (idleAnimTimer) return;
    idleAnimTimer = setInterval(() => {
      if (!plasmaEl || document.hidden || isHovered) return;
      plasmaDeg = (plasmaDeg + 2.4) % 360;
      applyPlasmaAngle();
    }, 125);
    return;
  }

  // IDLE + hover-only (or AUTH_REQUIRED / ERROR): pause right at current plasmaDeg (0% CPU)
  if (idleAnimTimer) {
    clearInterval(idleAnimTimer);
    idleAnimTimer = null;
  }
}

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
  lastAppliedScale = '1';
  document.documentElement.style.removeProperty('--voice-scale');
  document.documentElement.style.removeProperty('--voice-energy');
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
  const prevState = latestSnapshot?.state;
  latestSnapshot = snapshot;
  const tr = getTranslations(snapshot.language);
  document.documentElement.lang = snapshot.language;
  document.documentElement.style.setProperty('--orb-size', `${snapshot.orbSize}px`);
  orbEl.setAttribute('aria-label', tr.orbAriaLabel);

  stageEl.dataset.state = snapshot.state;
  stageEl.dataset.muted = String(snapshot.muted);
  stageEl.dataset.speaking = String(snapshot.speaking);
  stageEl.dataset.idleAnim = snapshot.idleAnimationMode;

  // Prevent stale hover animation when returning to IDLE (e.g. after clicking End Call on HUD)
  if (prevState && prevState !== 'IDLE' && snapshot.state === 'IDLE') {
    setHovered(false);
  }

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
  syncIdleAnimation();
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
    setHovered(false);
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

orbEl.addEventListener('pointerenter', () => {
  setHovered(true);
});

orbEl.addEventListener('pointerleave', () => {
  setHovered(false);
});

document.documentElement.addEventListener('mouseleave', () => {
  setHovered(false);
});

window.addEventListener('blur', () => {
  setHovered(false);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) setHovered(false);
  syncIdleAnimation();
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.dotOrb.openContextMenu();
});

window.addEventListener('beforeunload', () => {
  stopIdleAnimation();
  stopVoiceMeter();
});

async function init(): Promise<void> {
  window.dotOrb.onStateUpdate(renderSnapshot);
  const initial = await window.dotOrb.getSnapshot();
  renderSnapshot(initial);
}

void init();
