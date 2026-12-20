import crypto from 'node:crypto';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  session,
  shell,
} from 'electron';
import {
  type AppSettings,
  type DotCommandResult,
  type DotDomReport,
  IPC_CHANNELS,
} from '../shared/types';
import {
  buildCleanDesktopUserAgent,
  isAuthPopupUrl,
  isAuthUrl,
  isTrustedChatGptOrigin,
  isVerificationUrl,
} from '../shared/url-rules';
import {
  computeDotPopoverBelowIslandBounds,
  computeDotPopoverBounds,
  type Point,
} from './geometry';

export const DOT_SESSION_PARTITION = 'persist:chatgpt-dot';

export interface DotEngineCallbacks {
  onDomReport: (report: DotDomReport) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onVisibilityChange: (visible: boolean) => void;
  onWindowSizeChange: (width: number, height: number) => void;
  onLoadFailed: (description: string) => void;
}

interface PendingCommand {
  resolve: (result: DotCommandResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class DotEngineManager {
  private win: BrowserWindow | null = null;
  private isQuitting = false;
  private cleanUserAgent = '';
  private sessionConfigured = false;
  private loadedOnce = false;
  private openedForAuth = false;
  private pendingCommands = new Map<string, PendingCommand>();
  private audibleTimer: ReturnType<typeof setInterval> | null = null;
  private lastAudible = false;
  private latestReport: DotDomReport | null = null;
  private powerMode: 'active' | 'idle' = 'active';
  private hadCallSinceLoad = false;
  private recycling = false;

  constructor(
    private getSettings: () => AppSettings,
    private getAssetPath: (file: string) => string,
    private callbacks: DotEngineCallbacks,
  ) {
    ipcMain.on(IPC_CHANNELS.DOT_STATE_REPORT, (event, report: DotDomReport) => {
      if (!this.win || event.sender.id !== this.win.webContents.id) return;
      this.handleDomReport(report);
    });

    ipcMain.on(
      IPC_CHANNELS.DOT_COMMAND_RESPONSE,
      (
        event,
        payload: { requestId: string; result: DotCommandResult },
      ) => {
        if (!this.win || event.sender.id !== this.win.webContents.id) return;
        const pending = this.pendingCommands.get(payload.requestId);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pendingCommands.delete(payload.requestId);
        pending.resolve(payload.result);
      },
    );
  }

  markQuitting(): void {
    this.isQuitting = true;
    this.stopAudiblePolling();
  }

  isVisible(): boolean {
    return Boolean(this.win && !this.win.isDestroyed() && this.win.isVisible());
  }

  getLatestReport(): DotDomReport | null {
    return this.latestReport;
  }

  hasPostCallBloat(): boolean {
    return this.hadCallSinceLoad && Boolean(this.win && !this.win.isDestroyed());
  }

  markCallActivity(): void {
    this.hadCallSinceLoad = true;
  }

  private configureSession(): Electron.Session {
    const dotSession = session.fromPartition(DOT_SESSION_PARTITION);
    if (this.sessionConfigured) {
      return dotSession;
    }

    this.cleanUserAgent = buildCleanDesktopUserAgent(
      dotSession.getUserAgent(),
      app.getName(),
    );
    dotSession.setUserAgent(this.cleanUserAgent);

    const allowedPermissions = new Set([
      'media',
      'audioCapture',
      'microphone',
      'notifications',
      'clipboard-read',
      'clipboard-sanitized-write',
      'speaker-selection',
    ]);

    dotSession.setPermissionRequestHandler(
      (webContents, permission, callback, details) => {
        const origin = details.requestingUrl || webContents.getURL();
        if (!allowedPermissions.has(permission) || !isTrustedChatGptOrigin(origin)) {
          callback(false);
          return;
        }
        // Voice-only client: deny pure camera/video capture requests to avoid spawning webcam capture buffers
        if (permission === 'media') {
          const mediaTypes = (details as { mediaTypes?: string[] }).mediaTypes;
          if (Array.isArray(mediaTypes) && mediaTypes.includes('video') && !mediaTypes.includes('audio')) {
            callback(false);
            return;
          }
        }
        callback(true);
      },
    );

    dotSession.setPermissionCheckHandler(
      (webContents, permission, requestingOrigin) => {
        const origin = requestingOrigin || webContents?.getURL() || '';
        return allowedPermissions.has(permission) && isTrustedChatGptOrigin(origin);
      },
    );

    this.sessionConfigured = true;
    return dotSession;
  }

  ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) {
      return this.win;
    }

    this.configureSession();
    const settings = this.getSettings();

    const win = new BrowserWindow({
      width: settings.dotWindowSize.width,
      height: settings.dotWindowSize.height,
      minWidth: 420,
      minHeight: 480,
      show: false,
      paintWhenInitiallyHidden: false,
      skipTaskbar: true,
      title: 'ChatGPT Dot',
      icon: this.getAssetPath('icon.png'),
      autoHideMenuBar: true,
      backgroundColor: '#11141d',
      webPreferences: {
        preload: path.join(__dirname, '../preload/dot-preload.js'),
        partition: DOT_SESSION_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        spellcheck: false,
      },
    });

    win.setSkipTaskbar(true);
    win.webContents.setUserAgent(this.cleanUserAgent);

    win.webContents.setWindowOpenHandler((details) => {
      if (isAuthPopupUrl(details.url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            skipTaskbar: true,
            autoHideMenuBar: true,
            backgroundColor: '#11141d',
            icon: this.getAssetPath('icon.png'),
            webPreferences: {
              partition: DOT_SESSION_PARTITION,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }

      if (/^https?:\/\//i.test(details.url)) {
        void shell.openExternal(details.url);
      }
      return { action: 'deny' };
    });

    win.webContents.on('did-create-window', (childWin) => {
      childWin.webContents.setUserAgent(this.cleanUserAgent);
    });

    win.webContents.on('did-finish-load', () => {
      this.syncCustomSelectors();
      this.syncPowerModeToRenderer();
      this.checkPostAuthRedirect(win.webContents.getURL());
    });

    win.webContents.on('did-navigate-in-page', (_event, url) => {
      this.syncCustomSelectors();
      this.checkPostAuthRedirect(url);
    });

    win.webContents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
        // Ignore aborted navigations during SPA redirects (-3)
        if (!isMainFrame || errorCode === -3) return;
        this.callbacks.onLoadFailed(errorDescription || `Load error (${errorCode})`);
      },
    );

    win.on('show', () => {
      win.setSkipTaskbar(true);
      this.callbacks.onVisibilityChange(true);
    });
    win.on('hide', () => this.callbacks.onVisibilityChange(false));

    win.on('resized', () => {
      if (win.isDestroyed()) return;
      const [width, height] = win.getSize();
      this.callbacks.onWindowSizeChange(width, height);
    });

    win.on('close', (event) => {
      if (this.isQuitting) return;
      event.preventDefault();
      this.openedForAuth = false;
      win.hide();
    });

    win.on('closed', () => {
      this.stopAudiblePolling();
      this.rejectAllPending('WINDOW_CLOSED');
      this.win = null;
      this.loadedOnce = false;
      this.callbacks.onVisibilityChange(false);
    });

    this.win = win;
    return win;
  }

  async ensureLoaded(forceReload = false): Promise<void> {
    const win = this.ensureWindow();
    const targetUrl = this.getSettings().targetUrl;

    if (!this.loadedOnce || forceReload || !win.webContents.getURL()) {
      this.loadedOnce = true;
      try {
        await win.loadURL(targetUrl, { userAgent: this.cleanUserAgent });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Ignore ERR_ABORTED from immediate auth redirects
        if (!message.includes('ERR_ABORTED')) {
          this.callbacks.onLoadFailed(message);
        }
      }
    }
  }

  syncCustomSelectors(): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.send(
      IPC_CHANNELS.DOT_UPDATE_SELECTORS,
      this.getSettings().customSelectors,
    );
  }

  /**
   * Switches the hidden Dot renderer between low-power idle throttling (lets Windows
   * Efficiency Mode & Chromium suspend background timers) and full-speed active mode
   * before/during voice calls so audio & WebRTC never stutter.
   */
  setPowerMode(mode: 'active' | 'idle'): void {
    this.powerMode = mode;
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.setBackgroundThrottling(mode === 'idle');
    this.syncPowerModeToRenderer();
  }

  private syncPowerModeToRenderer(): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.send(IPC_CHANNELS.DOT_SET_IDLE_MODE, this.powerMode === 'idle');
  }

  /**
   * Optional Idle Memory Saver: unloads the hidden Dot window after inactivity
   * while keeping persistent OpenAI login cookies intact in persist:chatgpt-dot.
   */
  hibernate(): void {
    if (!this.win || this.win.isDestroyed() || this.win.isVisible()) return;
    this.stopAudiblePolling();
    this.rejectAllPending('HIBERNATED');
    const win = this.win;
    this.win = null;
    this.loadedOnce = false;
    this.hadCallSinceLoad = false;
    this.latestReport = null;
    win.destroy();
  }

  /**
   * Post-Call Warm Recycle: after a voice call finishes and the hidden Dot window
   * stays unused, silently replaces the hidden window with a clean fresh preload of
   * targetUrl. This frees lingering LiveKit/WebRTC buffers, WebGL textures, and extra
   * cross-origin sub-renderers (~100-120 MB & 3-4 processes) while keeping the next
   * one-click call instant.
   */
  async warmRecycle(): Promise<void> {
    if (this.recycling || !this.hadCallSinceLoad) return;
    if (!this.win || this.win.isDestroyed() || this.win.isVisible()) return;
    this.recycling = true;
    try {
      this.hibernate();
      await new Promise<void>((r) => setTimeout(r, 350));
      if (this.isQuitting || this.win || this.hadCallSinceLoad) return;
      if (this.getSettings().preloadEngineOnStartup) {
        this.powerMode = 'active';
        await this.ensureLoaded(true);
      }
    } finally {
      this.recycling = false;
    }
  }

  showForAuth(): void {
    const win = this.ensureWindow();
    this.setPowerMode('active');
    this.openedForAuth = true;
    win.center();
    win.show();
    win.focus();
  }

  showAsPopoverNearOrb(orbAnchor: Point): void {
    const win = this.ensureWindow();
    this.setPowerMode('active');
    this.openedForAuth = false;
    const settings = this.getSettings();
    const display = screen.getDisplayNearestPoint(orbAnchor);
    const useIslandAnchor =
      process.platform === 'darwin' && settings.macDynamicIsland;
    const bounds = useIslandAnchor
      ? computeDotPopoverBelowIslandBounds({
          displayBounds: display.bounds,
          workArea: display.workArea,
          popoverWidth: settings.dotWindowSize.width,
          popoverHeight: settings.dotWindowSize.height,
        })
      : computeDotPopoverBounds({
          orbAnchorX: orbAnchor.x,
          orbAnchorY: orbAnchor.y,
          popoverWidth: settings.dotWindowSize.width,
          popoverHeight: settings.dotWindowSize.height,
          workArea: display.workArea,
        });
    win.setBounds(bounds);
    win.show();
    win.focus();
  }

  hide(): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.openedForAuth = false;
    this.win.hide();
  }

  togglePopover(orbAnchor: Point): void {
    if (this.isVisible()) {
      this.hide();
    } else {
      void this.ensureLoaded();
      this.showAsPopoverNearOrb(orbAnchor);
    }
  }

  async clearSessionAndReload(): Promise<void> {
    const dotSession = this.configureSession();
    await dotSession.clearStorageData();
    await dotSession.clearCache();
    this.latestReport = null;
    this.loadedOnce = false;
    this.showForAuth();
    await this.ensureLoaded(true);
  }

  async sendCommand(
    action: 'START_CALL' | 'END_CALL' | 'TOGGLE_MUTE' | 'DIAGNOSE',
    timeoutMs = 5000,
  ): Promise<DotCommandResult> {
    if (action === 'START_CALL') {
      this.hadCallSinceLoad = true;
    }
    this.setPowerMode('active');
    await this.ensureLoaded();
    const win = this.ensureWindow();
    this.setPowerMode('active');
    if (win.isDestroyed()) {
      return { ok: false, action, reason: 'WINDOW_DESTROYED' };
    }

    // If a post-login redirect or SPA load is still finishing, wait briefly before sending IPC
    if (win.webContents.isLoadingMainFrame()) {
      await new Promise<void>((resolve) => {
        const waitTimer = setTimeout(resolve, 3500);
        win.webContents.once('did-finish-load', () => {
          clearTimeout(waitTimer);
          resolve();
        });
      });
    }

    if (win.isDestroyed()) {
      return { ok: false, action, reason: 'WINDOW_DESTROYED' };
    }

    // If OAuth dropped the session onto chatgpt.com root instead of /dots, navigate to targetUrl first
    if (action === 'START_CALL') {
      const currentUrl = win.webContents.getURL();
      const targetUrl = this.getSettings().targetUrl;
      try {
        const curr = new URL(currentUrl);
        const target = new URL(targetUrl);
        if (
          curr.hostname.toLowerCase() === target.hostname.toLowerCase() &&
          (curr.pathname === '/' || curr.pathname === '') &&
          target.pathname !== '/'
        ) {
          await win.loadURL(targetUrl, { userAgent: this.cleanUserAgent });
        }
      } catch {
        // Ignore URL parsing errors
      }
    }

    const requestId = crypto.randomUUID();
    return new Promise<DotCommandResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingCommands.delete(requestId);
        resolve({ ok: false, action, reason: 'COMMAND_TIMEOUT' });
      }, timeoutMs);

      this.pendingCommands.set(requestId, { resolve, timer });
      win.webContents.send(IPC_CHANNELS.DOT_EXECUTE_COMMAND, {
        requestId,
        action,
      });
    });
  }

  private handleDomReport(report: DotDomReport): void {
    this.latestReport = report;

    if (report.inCall) {
      this.hadCallSinceLoad = true;
      this.startAudiblePolling();
    } else {
      this.stopAudiblePolling();
    }

    // If user just finished signing in via the auto-opened auth window, tuck it away smoothly
    if (
      this.openedForAuth &&
      !report.authRequired &&
      !report.verificationRequired &&
      isTrustedChatGptOrigin(report.url) &&
      !isAuthUrl(report.url) &&
      !isVerificationUrl(report.url)
    ) {
      const targetUrl = this.getSettings().targetUrl;
      const onTargetPath = this.isOnTargetDotPath(report.url, targetUrl);
      if (onTargetPath) {
        this.openedForAuth = false;
        setTimeout(() => {
          if (this.win && !this.win.isDestroyed() && !this.openedForAuth) {
            this.win.hide();
          }
        }, 700);
      }
    }

    this.callbacks.onDomReport(report);
  }

  private isOnTargetDotPath(currentUrl: string, targetUrl: string): boolean {
    try {
      const curr = new URL(currentUrl);
      const target = new URL(targetUrl);
      return (
        curr.hostname.toLowerCase() === target.hostname.toLowerCase() &&
        curr.pathname.toLowerCase().startsWith(target.pathname.toLowerCase())
      );
    } catch {
      return false;
    }
  }

  private checkPostAuthRedirect(currentUrl: string): void {
    if (!this.openedForAuth || !this.win || this.win.isDestroyed()) return;
    if (isAuthUrl(currentUrl) || isVerificationUrl(currentUrl)) return;

    const targetUrl = this.getSettings().targetUrl;
    try {
      const curr = new URL(currentUrl);
      const target = new URL(targetUrl);
      if (
        curr.hostname.toLowerCase() === target.hostname.toLowerCase() &&
        (curr.pathname === '/' || curr.pathname === '') &&
        target.pathname !== '/'
      ) {
        void this.win.loadURL(targetUrl, { userAgent: this.cleanUserAgent });
      }
    } catch {
      // Ignore invalid URLs
    }
  }

  private startAudiblePolling(): void {
    if (this.audibleTimer) return;
    this.audibleTimer = setInterval(() => {
      if (!this.win || this.win.isDestroyed()) {
        this.stopAudiblePolling();
        return;
      }
      const audible = this.win.webContents.isCurrentlyAudible();
      if (audible !== this.lastAudible) {
        this.lastAudible = audible;
        this.callbacks.onSpeakingChange(audible);
      }
    }, 320);
  }

  private stopAudiblePolling(): void {
    if (this.audibleTimer) {
      clearInterval(this.audibleTimer);
      this.audibleTimer = null;
    }
    if (this.lastAudible) {
      this.lastAudible = false;
      this.callbacks.onSpeakingChange(false);
    }
  }

  private rejectAllPending(reason: string): void {
    for (const [id, pending] of this.pendingCommands.entries()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, action: 'DIAGNOSE', reason });
      this.pendingCommands.delete(id);
    }
  }
}
