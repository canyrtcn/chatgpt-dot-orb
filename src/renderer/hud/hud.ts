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

const rootEl = document.getElementById('hud-root') as HTMLElement;
const hudSectionEl = document.querySelector('.mini-hud') as HTMLElement;
const hudLabelEl = document.getElementById('hud-label') as HTMLElement;
const hudTimerEl = document.getElementById('hud-timer') as HTMLElement;
const islandTimerEl = document.getElementById('island-timer') as HTMLElement | null;
const hudMuteBtn = document.getElementById('hud-mute') as HTMLButtonElement;
const hudChatBtn = document.getElementById('hud-chat') as HTMLButtonElement;
const hudEndBtn = document.getElementById('hud-end') as HTMLButtonElement;

let currentSnapshot: OrbSnapshot | null = null;
let callTimerInterval: ReturnType<typeof setInterval> | null = null;

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function updateCallTimer(): void {
  if (!currentSnapshot) return;
  const tr = getTranslations(currentSnapshot.language);
  const isIsland = currentSnapshot.hudMode === 'dynamic-island';
  if (currentSnapshot.state === 'CONNECTING') {
    hudLabelEl.textContent = tr.hudLabelApp;
    hudTimerEl.textContent = tr.hudConnecting;
    if (islandTimerEl) islandTimerEl.textContent = '•••';
    return;
  }
  if (currentSnapshot.state === 'IN_CALL') {
    const statusText = currentSnapshot.muted
      ? tr.statusMuted
      : currentSnapshot.speaking
        ? tr.statusDotSpeaking
        : tr.statusListening;
    const elapsed = currentSnapshot.callStartedAt
      ? Date.now() - currentSnapshot.callStartedAt
      : 0;
    const clock = formatDuration(elapsed);

    if (isIsland) {
      hudLabelEl.textContent = tr.hudLabelApp;
      hudTimerEl.textContent = statusText;
    } else {
      hudLabelEl.textContent = statusText;
      hudTimerEl.textContent = clock;
    }
    if (islandTimerEl) {
      islandTimerEl.textContent = clock;
    }
  }
}

function syncTimerLoop(snapshot: OrbSnapshot): void {
  if (snapshot.state === 'IN_CALL' || snapshot.state === 'CONNECTING') {
    updateCallTimer();
    if (!callTimerInterval) {
      callTimerInterval = setInterval(updateCallTimer, 500);
    }
  } else if (callTimerInterval) {
    clearInterval(callTimerInterval);
    callTimerInterval = null;
  }
}

function renderSnapshot(snapshot: OrbSnapshot): void {
  currentSnapshot = snapshot;
  const tr = getTranslations(snapshot.language);

  document.documentElement.lang = snapshot.language;
  rootEl.dataset.state = snapshot.state;
  rootEl.dataset.muted = String(snapshot.muted);
  rootEl.dataset.speaking = String(snapshot.speaking);
  rootEl.dataset.mode = snapshot.hudMode ?? 'floating';
  const notchPx = Math.max(28, Math.min(44, snapshot.notchHeight || 34));
  rootEl.style.setProperty('--notch-clearance', `${notchPx}px`);
  hudSectionEl?.setAttribute('aria-label', tr.hudAriaControls);

  hudMuteBtn.classList.toggle('is-muted', snapshot.muted);
  hudMuteBtn.disabled = snapshot.state !== 'IN_CALL';
  const muteLabel = snapshot.muted ? tr.hudUnmuteTitle : tr.hudMuteTitle;
  hudMuteBtn.title = muteLabel;
  hudMuteBtn.setAttribute('aria-label', muteLabel);

  hudChatBtn.classList.toggle('is-active', snapshot.dotWindowVisible);
  hudChatBtn.title = tr.hudChatTitle;
  hudChatBtn.setAttribute('aria-label', tr.hudChatTitle);

  const endLabel =
    snapshot.state === 'CONNECTING' ? tr.hudCancelTitle : tr.hudEndTitle;
  hudEndBtn.title = endLabel;
  hudEndBtn.setAttribute('aria-label', endLabel);

  syncTimerLoop(snapshot);
}

hudMuteBtn.addEventListener('click', () => {
  window.dotOrb.toggleMute();
});

hudChatBtn.addEventListener('click', () => {
  window.dotOrb.toggleDotWindow();
});

hudEndBtn.addEventListener('click', () => {
  if (currentSnapshot?.state === 'CONNECTING') {
    window.dotOrb.clickOrb();
  } else {
    window.dotOrb.endCall();
  }
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.dotOrb.openContextMenu();
});

async function init(): Promise<void> {
  window.dotOrb.onStateUpdate(renderSnapshot);
  const initial = await window.dotOrb.getSnapshot();
  renderSnapshot(initial);
}

void init();
