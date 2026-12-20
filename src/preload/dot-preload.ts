import { ipcRenderer, webFrame } from 'electron';
import {
  type CustomSelectors,
  type DetectedButtonSummary,
  type DotCommandResult,
  type DotDomReport,
  IPC_CHANNELS,
} from '../shared/types';
import {
  type ButtonDescriptor,
  determineInCall,
  inferMutedState,
  POST_CALL_ENDED_TEXT_RE,
  scoreEndCallButton,
  scoreMuteButton,
  scoreStartCallButton,
} from '../shared/dom-matching';
import { MEDIA_LIFECYCLE_HOOK_SCRIPT } from '../shared/media-hook';
import { isAuthUrl, isVerificationUrl } from '../shared/url-rules';

let customSelectors: CustomSelectors = {
  startCall: '',
  endCall: '',
  toggleMute: '',
  inCallIndicator: '',
};

let reportTimer: ReturnType<typeof setTimeout> | null = null;
let heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
let lastReportSignature = '';
let lastReportedInCall = false;

// Session lifecycle tracking so remote hang-ups by ChatGPT Dot are caught immediately
let callSessionStartedAt = 0;
let callSawLiveRtc = false;
let callSawLiveRemoteAudio = false;
let callSawLiveMic = false;
let callSawLiveWs = false;
let callSawEndButton = false;
let remoteEndedAt = 0;

function installMediaLifecycleHook(): void {
  void webFrame.executeJavaScript(MEDIA_LIFECYCLE_HOOK_SCRIPT).catch(() => {
    // Ignore if frame is navigating; dot-engine also injects on dom-ready
  });
}

function readHookTelemetry(): {
  hookInstalled: boolean;
  rtcLiveCount: number;
  remoteAudioLiveCount: number;
  micLiveCount: number;
  wsLiveCount: number;
  mediaStartedAt: number;
  rtcEndedAt: number;
  rtcStalledAt: number;
  remoteAudioEndedAt: number;
  micEndedAt: number;
  wsEndedAt: number;
} {
  const root = document.documentElement;
  if (!root) {
    return {
      hookInstalled: false,
      rtcLiveCount: 0,
      remoteAudioLiveCount: 0,
      micLiveCount: 0,
      wsLiveCount: 0,
      mediaStartedAt: 0,
      rtcEndedAt: 0,
      rtcStalledAt: 0,
      remoteAudioEndedAt: 0,
      micEndedAt: 0,
      wsEndedAt: 0,
    };
  }
  return {
    hookInstalled: root.getAttribute('data-dot-hook') === '1',
    rtcLiveCount: Number(root.getAttribute('data-dot-rtc-live') || '0') || 0,
    remoteAudioLiveCount:
      Number(root.getAttribute('data-dot-remote-audio-live') || '0') || 0,
    micLiveCount: Number(root.getAttribute('data-dot-mic-live') || '0') || 0,
    wsLiveCount: Number(root.getAttribute('data-dot-ws-live') || '0') || 0,
    mediaStartedAt:
      Number(root.getAttribute('data-dot-media-started-at') || '0') || 0,
    rtcEndedAt: Number(root.getAttribute('data-dot-rtc-ended-at') || '0') || 0,
    rtcStalledAt: Number(root.getAttribute('data-dot-rtc-stalled-at') || '0') || 0,
    remoteAudioEndedAt:
      Number(root.getAttribute('data-dot-remote-audio-ended-at') || '0') || 0,
    micEndedAt: Number(root.getAttribute('data-dot-mic-ended-at') || '0') || 0,
    wsEndedAt: Number(root.getAttribute('data-dot-ws-ended-at') || '0') || 0,
  };
}

function isElementVisible(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    parseFloat(style.opacity || '1') <= 0.02
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4;
}

function isRedDestructiveButton(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  const bg = style.backgroundColor || '';
  const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!match) return false;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  return r >= 175 && g <= 95 && b <= 95;
}

function hasPhoneOrWaveSvg(el: HTMLElement): boolean {
  const svg = el.querySelector('svg');
  if (!svg) return false;
  const svgText = `${svg.getAttribute('class') ?? ''} ${svg.getAttribute('data-icon') ?? ''} ${svg.getAttribute('aria-label') ?? ''}`;
  if (/(phone|call|voice|wave|audio|mic)/i.test(svgText)) {
    return true;
  }
  const paths = svg.querySelectorAll('path, rect, line, circle');
  if (paths.length >= 1 && paths.length <= 8) {
    const rects = svg.querySelectorAll('rect, line');
    if (rects.length >= 3 && rects.length <= 6) return true;
    const d = svg.querySelector('path')?.getAttribute('d') ?? '';
    if (d.length > 40 && /[cCqQaAsS]/.test(d)) return true;
  }
  return false;
}

function describeElement(el: HTMLElement): ButtonDescriptor {
  const inSidebar = Boolean(el.closest('nav, aside, [data-testid*="sidebar" i]'));
  const inSearchRegion = Boolean(
    el.closest('[role="search"], form[role="search"], [data-testid*="search" i]'),
  );
  return {
    ariaLabel: (el.getAttribute('aria-label') ?? '').trim(),
    title: (el.getAttribute('title') ?? '').trim(),
    testId: (el.getAttribute('data-testid') ?? '').trim(),
    text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    disabled:
      el.hasAttribute('disabled') ||
      el.getAttribute('aria-disabled') === 'true',
    isRedDestructive: isRedDestructiveButton(el),
    hasPhoneOrWaveIcon: hasPhoneOrWaveSvg(el),
    inSearchRegion,
    inSidebar,
    ariaPressed: el.getAttribute('aria-pressed'),
  };
}

function collectVisibleButtons(): Array<{ el: HTMLElement; desc: ButtonDescriptor }> {
  const nodes = document.querySelectorAll('button, [role="button"]');
  const result: Array<{ el: HTMLElement; desc: ButtonDescriptor }> = [];
  for (const node of nodes) {
    if (isElementVisible(node)) {
      result.push({ el: node, desc: describeElement(node) });
    }
  }
  return result;
}

function queryCustomVisibleElement(selector: string): HTMLElement | null {
  if (!selector) return null;
  try {
    const found = document.querySelector(selector);
    return isElementVisible(found) ? found : null;
  } catch {
    return null;
  }
}

function findBestButton(
  buttons: Array<{ el: HTMLElement; desc: ButtonDescriptor }>,
  customSelector: string,
  scorer: (desc: ButtonDescriptor) => number,
): { el: HTMLElement; desc: ButtonDescriptor } | null {
  const customEl = queryCustomVisibleElement(customSelector);
  if (customEl) {
    return { el: customEl, desc: describeElement(customEl) };
  }

  let best: { el: HTMLElement; desc: ButtonDescriptor; score: number } | null = null;
  for (const item of buttons) {
    const score = scorer(item.desc);
    if (score > 0 && (!best || score > best.score)) {
      best = { ...item, score };
    }
  }
  return best ? { el: best.el, desc: best.desc } : null;
}

function hasActiveCallMedia(): boolean {
  const mediaElements = document.querySelectorAll('audio, video');
  for (const el of mediaElements) {
    const media = el as HTMLMediaElement;
    if (media.paused || media.ended || media.readyState < 2) continue;
    const stream = media.srcObject;
    if (stream && typeof MediaStream !== 'undefined' && stream instanceof MediaStream) {
      const activeAudio = stream
        .getAudioTracks()
        .some((track) => track.readyState === 'live' && track.enabled && !track.muted);
      if (activeAudio) return true;
    }
  }
  return false;
}

function detectPostCallEndedText(): boolean {
  // Scan compact status headings/alerts/dialogs for explicit "Call ended" notices
  const candidates = document.querySelectorAll(
    '[role="status"], [role="alert"], [role="dialog"] h1, [role="dialog"] h2, [role="dialog"] p, [role="dialog"] span, [data-testid*="voice" i] span, [data-testid*="call" i] span',
  );
  let checked = 0;
  for (const node of candidates) {
    if (++checked > 80) break;
    if (!isElementVisible(node)) continue;
    const text = (node.innerText || node.textContent || '').trim();
    if (text.length > 0 && text.length <= 48 && POST_CALL_ENDED_TEXT_RE.test(text)) {
      return true;
    }
  }
  return false;
}

function detectVerificationRequired(): boolean {
  if (isVerificationUrl(window.location.href)) return true;
  if (
    document.querySelector(
      '#challenge-running, #challenge-stage, .cf-turnstile, iframe[src*="challenges.cloudflare.com"]',
    )
  ) {
    return true;
  }
  return false;
}

function detectAuthRequired(
  buttons: Array<{ el: HTMLElement; desc: ButtonDescriptor }>,
): boolean {
  if (isAuthUrl(window.location.href)) return true;

  const hasComposer = Boolean(
    document.querySelector(
      '#prompt-textarea, textarea[data-id], [contenteditable="true"][id*="prompt" i], [data-testid*="composer" i]',
    ),
  );
  if (hasComposer) return false;

  for (const { desc } of buttons) {
    const label = `${desc.ariaLabel} ${desc.text} ${desc.testId}`.trim();
    if (
      /^(log\s*in|sign\s*in|oturum\s*aç|giriş\s*yap|iniciar\s*sesión|se\s*connecter|登录)$/i.test(
        desc.text,
      ) ||
      /login[-_]?button/i.test(desc.testId)
    ) {
      return true;
    }
    if (/\b(log\s*in|sign\s*in|giriş\s*yap)\b/i.test(label) && buttons.length <= 12) {
      return true;
    }
  }
  return false;
}

function inspectDomState(): {
  report: DotDomReport;
  telemetry: ReturnType<typeof readHookTelemetry>;
  postCallTextVisible: boolean;
  startBtnDesc: string;
  endBtnDesc: string;
  muteBtnDesc: string;
} {
  const buttons = collectVisibleButtons();
  const verificationRequired = detectVerificationRequired();
  const authRequired = !verificationRequired && detectAuthRequired(buttons);

  const startBtn = findBestButton(buttons, customSelectors.startCall, scoreStartCallButton);
  const endBtn = findBestButton(buttons, customSelectors.endCall, scoreEndCallButton);
  const muteBtn = findBestButton(buttons, customSelectors.toggleMute, scoreMuteButton);
  const customInCall = Boolean(queryCustomVisibleElement(customSelectors.inCallIndicator));
  const activeMedia = hasActiveCallMedia();
  const postCallTextVisible = lastReportedInCall ? detectPostCallEndedText() : false;
  const telemetry = readHookTelemetry();

  // Clear latch if a brand-new RTC connection, remote audio track, mic stream, or voice WS started
  if (remoteEndedAt > 0 && telemetry.mediaStartedAt > remoteEndedAt) {
    remoteEndedAt = 0;
  }

  if (remoteEndedAt === 0) {
    if (telemetry.rtcLiveCount > 0) callSawLiveRtc = true;
    if (telemetry.remoteAudioLiveCount > 0) callSawLiveRemoteAudio = true;
    if (telemetry.micLiveCount > 0) callSawLiveMic = true;
    if (telemetry.wsLiveCount > 0) callSawLiveWs = true;
    if (endBtn) callSawEndButton = true;
  }

  // Detect remote hang-up across all WebRTC, RTP packet flow, WebSocket, mic, and DOM layers
  const rtcDropped =
    callSawLiveRtc &&
    telemetry.rtcLiveCount === 0 &&
    telemetry.rtcEndedAt >= callSessionStartedAt;
  const rtcStalled =
    callSawLiveRtc &&
    telemetry.rtcStalledAt >= callSessionStartedAt &&
    telemetry.rtcStalledAt > telemetry.mediaStartedAt;
  const remoteAudioDropped =
    callSawLiveRemoteAudio &&
    telemetry.remoteAudioLiveCount === 0 &&
    telemetry.remoteAudioEndedAt >= callSessionStartedAt;
  const micDropped =
    callSawLiveMic &&
    telemetry.micLiveCount === 0 &&
    telemetry.micEndedAt >= callSessionStartedAt;
  const wsDropped =
    callSawLiveWs &&
    telemetry.wsLiveCount === 0 &&
    telemetry.wsEndedAt >= callSessionStartedAt;
  const endButtonVanished = callSawEndButton && !endBtn && !activeMedia;

  if (
    rtcDropped ||
    rtcStalled ||
    remoteAudioDropped ||
    micDropped ||
    wsDropped ||
    endButtonVanished
  ) {
    remoteEndedAt = Math.max(
      telemetry.rtcEndedAt,
      telemetry.rtcStalledAt,
      telemetry.remoteAudioEndedAt,
      telemetry.micEndedAt,
      telemetry.wsEndedAt,
      Date.now(),
    );
    callSawLiveRtc = false;
    callSawLiveRemoteAudio = false;
    callSawLiveMic = false;
    callSawLiveWs = false;
    callSawEndButton = false;
  }

  // Clear latch once post-call UI and media tracks have fully settled back to idle
  if (
    remoteEndedAt > 0 &&
    !endBtn &&
    !muteBtn &&
    telemetry.rtcLiveCount === 0 &&
    telemetry.remoteAudioLiveCount === 0 &&
    telemetry.micLiveCount === 0
  ) {
    remoteEndedAt = 0;
  }

  const inCall = determineInCall({
    authRequired,
    verificationRequired,
    customInCall,
    hasEndCallButton: Boolean(endBtn),
    hasMuteButton: Boolean(muteBtn),
    hasStartCallButton: Boolean(startBtn),
    hasActiveCallMedia: activeMedia,
    rtcLiveCount: telemetry.rtcLiveCount,
    remoteAudioLiveCount: telemetry.remoteAudioLiveCount,
    micLiveCount: telemetry.micLiveCount,
    remoteEnded: remoteEndedAt > 0,
    postCallTextVisible,
  });

  if (inCall && !lastReportedInCall) {
    callSessionStartedAt = Date.now();
  } else if (!inCall && lastReportedInCall) {
    callSawLiveRtc = false;
    callSawLiveRemoteAudio = false;
    callSawLiveMic = false;
    callSawLiveWs = false;
    callSawEndButton = false;
  }

  const muted = muteBtn ? inferMutedState(muteBtn.desc) : false;

  const fmtBtn = (b: { desc: ButtonDescriptor } | null): string =>
    b ? `${b.desc.testId || b.desc.ariaLabel || b.desc.text || 'matched'}` : 'none';

  return {
    report: {
      url: window.location.href,
      authRequired,
      verificationRequired,
      inCall,
      muted,
      hasStartCallButton: Boolean(startBtn),
      hasEndCallButton: Boolean(endBtn),
      hasMuteButton: Boolean(muteBtn),
      timestamp: Date.now(),
    },
    telemetry,
    postCallTextVisible,
    startBtnDesc: fmtBtn(startBtn),
    endBtnDesc: fmtBtn(endBtn),
    muteBtnDesc: fmtBtn(muteBtn),
  };
}

function scheduleHeartbeat(): void {
  if (heartbeatTimer) clearTimeout(heartbeatTimer);
  const intervalMs = lastReportedInCall ? 650 : 5000;
  heartbeatTimer = setTimeout(() => {
    emitDomReport(false);
    scheduleHeartbeat();
  }, intervalMs);
}

function emitDomReport(force = false): void {
  const { report } = inspectDomState();
  const inCallChanged = report.inCall !== lastReportedInCall;
  lastReportedInCall = report.inCall;

  const signature = JSON.stringify([
    report.url,
    report.authRequired,
    report.verificationRequired,
    report.inCall,
    report.muted,
    report.hasStartCallButton,
    report.hasEndCallButton,
    report.hasMuteButton,
  ]);
  if (force || signature !== lastReportSignature) {
    lastReportSignature = signature;
    ipcRenderer.send(IPC_CHANNELS.DOT_STATE_REPORT, report);
  }
  if (inCallChanged) {
    scheduleHeartbeat();
  }
}

function scheduleReport(delayMs = 260): void {
  if (reportTimer) clearTimeout(reportTimer);
  reportTimer = setTimeout(() => {
    reportTimer = null;
    emitDomReport(false);
  }, delayMs);
}

function triggerClick(el: HTMLElement): void {
  try {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  } catch {
    // Ignore scroll failures in hidden layout
  }
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const commonInit: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX: cx,
    clientY: cy,
    button: 0,
  };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...commonInit, isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mousedown', commonInit));
  el.dispatchEvent(new PointerEvent('pointerup', { ...commonInit, isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mouseup', commonInit));
  el.click();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function handleCommand(
  action: 'START_CALL' | 'END_CALL' | 'TOGGLE_MUTE' | 'DIAGNOSE',
): Promise<DotCommandResult> {
  if (action === 'DIAGNOSE') {
    const inspected = inspectDomState();
    const { report, telemetry } = inspected;
    const buttons: DetectedButtonSummary[] = collectVisibleButtons()
      .slice(0, 60)
      .map(({ desc }) => ({
        ariaLabel: desc.ariaLabel,
        testId: desc.testId,
        text: desc.text,
        title: desc.title,
        disabled: desc.disabled,
      }));
    return {
      ok: true,
      action,
      inCall: report.inCall,
      muted: report.muted,
      diagnostics: {
        url: `${report.url} [hook=${telemetry.hookInstalled}, rtc=${telemetry.rtcLiveCount}, remoteAudio=${telemetry.remoteAudioLiveCount}, mic=${telemetry.micLiveCount}, ws=${telemetry.wsLiveCount}, start=${inspected.startBtnDesc}, end=${inspected.endBtnDesc}, mute=${inspected.muteBtnDesc}]`,
        authRequired: report.authRequired,
        verificationRequired: report.verificationRequired,
        inCall: report.inCall,
        muted: report.muted,
        buttons,
      },
    };
  }

  const { report: initial } = inspectDomState();
  if (initial.verificationRequired) {
    return { ok: false, action, reason: 'VERIFICATION_REQUIRED' };
  }
  if (initial.authRequired) {
    return { ok: false, action, reason: 'AUTH_REQUIRED' };
  }

  if (action === 'START_CALL') {
    remoteEndedAt = 0;
    callSawLiveRtc = false;
    callSawLiveRemoteAudio = false;
    callSawLiveMic = false;
    callSawLiveWs = false;
    callSawEndButton = false;
    callSessionStartedAt = Date.now();

    if (initial.inCall) {
      return { ok: true, action, inCall: true, muted: initial.muted };
    }

    const deadline = Date.now() + 2600;
    while (Date.now() < deadline) {
      const buttons = collectVisibleButtons();
      const found = findBestButton(buttons, customSelectors.startCall, scoreStartCallButton);
      if (found) {
        triggerClick(found.el);
        scheduleReport(300);
        return { ok: true, action, inCall: false };
      }
      await sleep(220);
    }

    return { ok: false, action, reason: 'CALL_BUTTON_NOT_FOUND' };
  }

  if (action === 'END_CALL') {
    const buttons = collectVisibleButtons();
    const found = findBestButton(buttons, customSelectors.endCall, scoreEndCallButton);
    if (found) {
      triggerClick(found.el);
      scheduleReport(260);
      return { ok: true, action, inCall: false };
    }
    return { ok: false, action, reason: 'END_CALL_BUTTON_NOT_FOUND' };
  }

  if (action === 'TOGGLE_MUTE') {
    const buttons = collectVisibleButtons();
    const found = findBestButton(buttons, customSelectors.toggleMute, scoreMuteButton);
    if (!found) {
      return { ok: false, action, reason: 'MUTE_BUTTON_NOT_FOUND' };
    }
    triggerClick(found.el);
    await sleep(160);
    const { report: updated } = inspectDomState();
    emitDomReport(true);
    return {
      ok: true,
      action,
      inCall: updated.inCall,
      muted: updated.muted,
    };
  }

  return { ok: false, action, reason: 'UNKNOWN_ACTION' };
}

ipcRenderer.on(
  IPC_CHANNELS.DOT_UPDATE_SELECTORS,
  (_event, selectors: CustomSelectors) => {
    customSelectors = {
      startCall: selectors?.startCall ?? '',
      endCall: selectors?.endCall ?? '',
      toggleMute: selectors?.toggleMute ?? '',
      inCallIndicator: selectors?.inCallIndicator ?? '',
    };
    emitDomReport(true);
  },
);

ipcRenderer.on(
  IPC_CHANNELS.DOT_EXECUTE_COMMAND,
  async (
    _event,
    payload: {
      requestId: string;
      action: 'START_CALL' | 'END_CALL' | 'TOGGLE_MUTE' | 'DIAGNOSE';
    },
  ) => {
    try {
      const result = await handleCommand(payload.action);
      ipcRenderer.send(IPC_CHANNELS.DOT_COMMAND_RESPONSE, {
        requestId: payload.requestId,
        result,
      });
    } catch (err) {
      ipcRenderer.send(IPC_CHANNELS.DOT_COMMAND_RESPONSE, {
        requestId: payload.requestId,
        result: {
          ok: false,
          action: payload.action,
          reason: err instanceof Error ? err.message : 'COMMAND_ERROR',
        } satisfies DotCommandResult,
      });
    }
  },
);

function startObserving(): void {
  installMediaLifecycleHook();

  const observer = new MutationObserver(() => {
    scheduleReport(260);
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'aria-label',
        'aria-pressed',
        'data-testid',
        'disabled',
        'data-dot-media-started-at',
        'data-dot-rtc-live',
        'data-dot-rtc-ended-at',
        'data-dot-rtc-stalled-at',
        'data-dot-remote-audio-live',
        'data-dot-remote-audio-ended-at',
        'data-dot-mic-live',
        'data-dot-mic-ended-at',
        'data-dot-ws-live',
        'data-dot-ws-ended-at',
      ],
    });
  }

  window.addEventListener('popstate', () => scheduleReport(220));
  window.addEventListener('hashchange', () => scheduleReport(220));
  emitDomReport(true);
  scheduleHeartbeat();
}

installMediaLifecycleHook();

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', startObserving, { once: true });
} else {
  startObserving();
}
