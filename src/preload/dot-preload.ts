import { ipcRenderer } from 'electron';
import {
  type CustomSelectors,
  type DetectedButtonSummary,
  type DotCommandResult,
  type DotDomReport,
  IPC_CHANNELS,
} from '../shared/types';
import {
  type ButtonDescriptor,
  inferMutedState,
  scoreEndCallButton,
  scoreMuteButton,
  scoreStartCallButton,
} from '../shared/dom-matching';
import { isAuthUrl, isVerificationUrl } from '../shared/url-rules';

let customSelectors: CustomSelectors = {
  startCall: '',
  endCall: '',
  toggleMute: '',
  inCallIndicator: '',
};

let reportTimer: ReturnType<typeof setTimeout> | null = null;
let heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
let domObserver: MutationObserver | null = null;
let idlePaused = false;
let lastReportSignature = '';
let lastReportedInCall = false;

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

function inspectDomState(): DotDomReport {
  const buttons = collectVisibleButtons();
  const verificationRequired = detectVerificationRequired();
  const authRequired = !verificationRequired && detectAuthRequired(buttons);

  const startBtn = findBestButton(buttons, customSelectors.startCall, scoreStartCallButton);
  const endBtn = findBestButton(buttons, customSelectors.endCall, scoreEndCallButton);
  const muteBtn = findBestButton(buttons, customSelectors.toggleMute, scoreMuteButton);
  const customInCall = Boolean(queryCustomVisibleElement(customSelectors.inCallIndicator));

  const inCall =
    !authRequired &&
    !verificationRequired &&
    (customInCall || Boolean(endBtn) || (Boolean(muteBtn) && !startBtn));

  const muted = muteBtn ? inferMutedState(muteBtn.desc) : false;

  return {
    url: window.location.href,
    authRequired,
    verificationRequired,
    inCall,
    muted,
    hasStartCallButton: Boolean(startBtn),
    hasEndCallButton: Boolean(endBtn),
    hasMuteButton: Boolean(muteBtn),
    timestamp: Date.now(),
  };
}

function scheduleHeartbeat(): void {
  if (heartbeatTimer) {
    clearTimeout(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (idlePaused && !lastReportedInCall) return;
  const intervalMs = lastReportedInCall ? 1800 : 5000;
  heartbeatTimer = setTimeout(() => {
    emitDomReport(false);
    scheduleHeartbeat();
  }, intervalMs);
}

function attachDomObserver(): void {
  if (domObserver || !document.documentElement) return;
  domObserver = new MutationObserver(() => {
    scheduleReport(320);
  });
  domObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-label', 'aria-pressed', 'data-testid', 'disabled'],
  });
}

function detachDomObserver(): void {
  if (domObserver) {
    domObserver.disconnect();
    domObserver = null;
  }
  if (reportTimer) {
    clearTimeout(reportTimer);
    reportTimer = null;
  }
  if (heartbeatTimer) {
    clearTimeout(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function applyIdleMode(paused: boolean): void {
  idlePaused = paused;
  if (paused && !lastReportedInCall) {
    detachDomObserver();
  } else {
    attachDomObserver();
    scheduleHeartbeat();
  }
}

function emitDomReport(force = false): void {
  const report = inspectDomState();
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

function scheduleReport(delayMs = 300): void {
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
  if (action === 'START_CALL' || action === 'TOGGLE_MUTE') {
    applyIdleMode(false);
  }
  if (action === 'DIAGNOSE') {
    const report = inspectDomState();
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
        url: report.url,
        authRequired: report.authRequired,
        verificationRequired: report.verificationRequired,
        inCall: report.inCall,
        muted: report.muted,
        buttons,
      },
    };
  }

  const initial = inspectDomState();
  if (initial.verificationRequired) {
    return { ok: false, action, reason: 'VERIFICATION_REQUIRED' };
  }
  if (initial.authRequired) {
    return { ok: false, action, reason: 'AUTH_REQUIRED' };
  }

  if (action === 'START_CALL') {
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
    const updated = inspectDomState();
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
  IPC_CHANNELS.DOT_SET_IDLE_MODE,
  (_event, paused: boolean) => {
    applyIdleMode(Boolean(paused));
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
  attachDomObserver();
  window.addEventListener('popstate', () => {
    if (!idlePaused) scheduleReport(220);
  });
  window.addEventListener('hashchange', () => {
    if (!idlePaused) scheduleReport(220);
  });
  emitDomReport(true);
  scheduleHeartbeat();
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', startObserving, { once: true });
} else {
  startObserving();
}
