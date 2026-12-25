import path from 'node:path';
import { BrowserWindow, screen } from 'electron';
import {
  type AlwaysOnTopLevel,
  type AppSettings,
  type HudMode,
  type HudSide,
  IPC_CHANNELS,
  type OrbSnapshot,
} from '../shared/types';
import {
  clampOrbPosition,
  computeDynamicIslandBounds,
  computeHudWindowBounds,
  getDefaultOrbPosition,
  HUD_WINDOW_HEIGHT,
  HUD_WINDOW_WIDTH,
  ISLAND_WINDOW_HEIGHT,
  ISLAND_WINDOW_WIDTH,
  ORB_WINDOW_SIZE,
  type Point,
  type Rect,
} from './geometry';

export interface OrbWindowCallbacks {
  onPositionPersisted: (x: number, y: number) => void;
}

export class OrbWindowManager {
  private orbWin: BrowserWindow | null = null;
  private hudWin: BrowserWindow | null = null;
  private hudDestroyTimer: ReturnType<typeof setTimeout> | null = null;
  private topmostWatchdogTimer: ReturnType<typeof setInterval> | null = null;
  private topmostReinforceTimers = new Set<ReturnType<typeof setTimeout>>();
  private orbAnchor: Point = { x: 100, y: 100 };
  private hudVisible = false;
  private hudSide: HudSide = 'left';
  private activeHudMode: HudMode = 'floating';
  private notchHeight = 34;
  private isDragging = false;
  private contextMenuOpen = false;
  private screenLocked = false;
  private dragStartCursor: Point = { x: 0, y: 0 };
  private dragStartAnchor: Point = { x: 0, y: 0 };
  private isQuitting = false;
  private latestSnapshot: OrbSnapshot | null = null;
  private lastAppliedOrbPos: Point | null = null;
  private lastAppliedHudBounds: Rect | null = null;

  constructor(
    private getSettings: () => AppSettings,
    private getAssetPath: (file: string) => string,
    private callbacks: OrbWindowCallbacks,
  ) {}

  markQuitting(): void {
    this.isQuitting = true;
    this.clearHudDestroyTimer();
    this.stopTopmostWatchdog();
    this.clearTopmostReinforceTimers();
  }

  setContextMenuOpen(open: boolean): void {
    this.contextMenuOpen = open;
    if (!open) {
      this.scheduleTopmostReinforce(120, true);
    }
  }

  setScreenLocked(locked: boolean): void {
    this.screenLocked = locked;
    if (!locked) {
      this.scheduleTopmostReinforce(600, true);
      this.scheduleTopmostReinforce(2500, true);
    }
  }

  getWindow(): BrowserWindow | null {
    return this.orbWin && !this.orbWin.isDestroyed() ? this.orbWin : null;
  }

  getHudWindow(): BrowserWindow | null {
    return this.hudWin && !this.hudWin.isDestroyed() ? this.hudWin : null;
  }

  getAnchor(): Point {
    return { ...this.orbAnchor };
  }

  getHudSide(): HudSide {
    return this.hudSide;
  }

  getHudMode(): HudMode {
    return this.resolveHudMode(this.getSettings());
  }

  getNotchHeight(): number {
    return this.notchHeight;
  }

  private resolveHudMode(settings: AppSettings): HudMode {
    return process.platform === 'darwin' && settings.macDynamicIsland
      ? 'dynamic-island'
      : 'floating';
  }

  create(initialSnapshot: OrbSnapshot): BrowserWindow {
    if (this.orbWin && !this.orbWin.isDestroyed()) {
      return this.orbWin;
    }

    const settings = this.getSettings();
    this.hudVisible = initialSnapshot.hudVisible;
    this.latestSnapshot = initialSnapshot;

    const initialWorkArea = this.resolveInitialAnchor(settings);
    const hudLayout = computeHudWindowBounds({
      orbX: this.orbAnchor.x,
      orbY: this.orbAnchor.y,
      workArea: initialWorkArea,
    });
    this.hudSide = hudLayout.hudSide;

    const orbWin = new BrowserWindow({
      x: this.orbAnchor.x,
      y: this.orbAnchor.y,
      width: ORB_WINDOW_SIZE,
      height: ORB_WINDOW_SIZE,
      transparent: true,
      frame: false,
      resizable: false,
      thickFrame: false,
      roundedCorners: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: settings.alwaysOnTop,
      backgroundColor: '#00000000',
      title: '',
      icon: this.getAssetPath('icon.png'),
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/orb-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
      },
    });

    orbWin.setMenu(null);
    orbWin.setSkipTaskbar(true);
    orbWin.on('page-title-updated', (e) => e.preventDefault());
    this.applyAlwaysOnTop(orbWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);

    if (process.platform === 'darwin') {
      orbWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }

    orbWin.once('ready-to-show', () => {
      if (orbWin.isDestroyed()) return;
      this.positionWindows();
      orbWin.setSkipTaskbar(true);
      orbWin.showInactive();
      orbWin.setSkipTaskbar(true);
      // Apply Always on Top AFTER the HWND is actually visible and taskbar style is set.
      // Also reinforce at +1.5s / +4.5s / +10s to survive Windows reboot shell (explorer.exe) init.
      this.reinforceAlwaysOnTop(true);
      this.scheduleTopmostReinforce(1500, true);
      this.scheduleTopmostReinforce(4500, true);
      this.scheduleTopmostReinforce(10000, true);
      this.syncTopmostWatchdog();
    });

    orbWin.on('show', () => {
      this.scheduleTopmostReinforce(80, true);
      this.syncTopmostWatchdog();
    });

    orbWin.on('restore', () => {
      this.scheduleTopmostReinforce(80, true);
    });

    orbWin.on('hide', () => {
      this.syncTopmostWatchdog();
    });

    orbWin.on('blur', () => {
      // On Windows, losing focus (e.g. clicking another app or closing a popup menu)
      // can drop Z-order behind other windows; re-assert topmost without stealing focus.
      if (!this.contextMenuOpen && !this.isDragging) {
        this.scheduleTopmostReinforce(140, false);
      }
    });

    orbWin.on('close', (event) => {
      if (this.isQuitting) return;
      event.preventDefault();
      orbWin.hide();
      this.hideAndScheduleHudCleanup();
    });

    orbWin.on('closed', () => {
      this.orbWin = null;
      this.stopTopmostWatchdog();
      this.clearTopmostReinforceTimers();
    });

    void orbWin.loadFile(path.join(__dirname, '../renderer/orb/index.html'));
    this.orbWin = orbWin;

    screen.on('display-added', this.handleDisplayChange);
    screen.on('display-metrics-changed', this.handleDisplayChange);
    screen.on('display-removed', this.handleDisplayChange);

    return orbWin;
  }

  /**
   * Lazily creates the Mini HUD (or macOS Dynamic Island) window only while
   * CONNECTING / IN_CALL so idle RAM stays minimal (~25-40 MB saved when idle).
   */
  private ensureHudWindow(): BrowserWindow {
    this.clearHudDestroyTimer();
    const settings = this.getSettings();
    const targetMode = this.resolveHudMode(settings);

    if (this.hudWin && !this.hudWin.isDestroyed()) {
      if (this.activeHudMode === targetMode) {
        return this.hudWin;
      }
      // Mode changed (floating <-> dynamic-island); recreate with exact fixed dimensions
      this.hudWin.destroy();
      this.hudWin = null;
      this.lastAppliedHudBounds = null;
    }

    this.activeHudMode = targetMode;
    const isIsland = targetMode === 'dynamic-island';
    const display = screen.getDisplayNearestPoint(this.orbAnchor);

    let bounds: Rect;
    if (isIsland) {
      const island = computeDynamicIslandBounds({
        displayBounds: display.bounds,
        workArea: display.workArea,
      });
      this.notchHeight = island.notchHeight;
      bounds = island.bounds;
    } else {
      const floating = computeHudWindowBounds({
        orbX: this.orbAnchor.x,
        orbY: this.orbAnchor.y,
        workArea: display.workArea,
      });
      this.hudSide = floating.hudSide;
      bounds = floating.bounds;
    }

    const hudWin = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: isIsland ? ISLAND_WINDOW_WIDTH : HUD_WINDOW_WIDTH,
      height: isIsland ? ISLAND_WINDOW_HEIGHT : HUD_WINDOW_HEIGHT,
      transparent: true,
      frame: false,
      resizable: false,
      movable: !isIsland,
      enableLargerThanScreen: isIsland,
      thickFrame: false,
      roundedCorners: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: isIsland ? true : settings.alwaysOnTop,
      backgroundColor: '#00000000',
      title: '',
      icon: this.getAssetPath('icon.png'),
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/orb-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
      },
    });

    hudWin.setMenu(null);
    hudWin.setSkipTaskbar(true);
    hudWin.on('page-title-updated', (e) => e.preventDefault());

    if (isIsland) {
      // Elevate above the macOS menu bar so the island sits flush over the hardware notch at y = 0
      hudWin.setAlwaysOnTop(true, 'screen-saver', 1);
      hudWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      hudWin.setBounds(bounds);
    } else {
      this.applyAlwaysOnTop(hudWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);
      if (process.platform === 'darwin') {
        hudWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      }
    }
    this.lastAppliedHudBounds = { ...bounds };

    hudWin.once('ready-to-show', () => {
      if (hudWin.isDestroyed()) return;
      if (this.latestSnapshot) {
        hudWin.webContents.send(IPC_CHANNELS.ORB_STATE_UPDATE, {
          ...this.latestSnapshot,
          hudSide: this.hudSide,
          hudMode: this.activeHudMode,
          notchHeight: this.notchHeight,
        });
      }
      if (this.hudVisible && this.orbWin?.isVisible()) {
        if (isIsland) {
          hudWin.setBounds(bounds);
        }
        hudWin.setSkipTaskbar(true);
        hudWin.showInactive();
        hudWin.setSkipTaskbar(true);
        if (isIsland) {
          hudWin.setAlwaysOnTop(true, 'screen-saver', 1);
          hudWin.moveTop();
        } else {
          this.reinforceAlwaysOnTop(true);
        }
      }
    });

    hudWin.on('close', (event) => {
      if (this.isQuitting) return;
      event.preventDefault();
      hudWin.hide();
    });

    hudWin.on('closed', () => {
      this.hudWin = null;
      this.lastAppliedHudBounds = null;
    });

    void hudWin.loadFile(path.join(__dirname, '../renderer/hud/index.html'));
    this.hudWin = hudWin;
    return hudWin;
  }

  private clearHudDestroyTimer(): void {
    if (this.hudDestroyTimer) {
      clearTimeout(this.hudDestroyTimer);
      this.hudDestroyTimer = null;
    }
  }

  private hideAndScheduleHudCleanup(): void {
    const hudWin = this.getHudWindow();
    if (!hudWin) return;
    hudWin.hide();
    this.clearHudDestroyTimer();
    this.hudDestroyTimer = setTimeout(() => {
      this.hudDestroyTimer = null;
      if (!this.hudVisible && this.hudWin && !this.hudWin.isDestroyed()) {
        this.hudWin.destroy();
        this.hudWin = null;
      }
    }, 2000);
  }

  destroyListeners(): void {
    this.clearHudDestroyTimer();
    this.stopTopmostWatchdog();
    this.clearTopmostReinforceTimers();
    screen.removeListener('display-added', this.handleDisplayChange);
    screen.removeListener('display-metrics-changed', this.handleDisplayChange);
    screen.removeListener('display-removed', this.handleDisplayChange);
  }

  private handleDisplayChange = (): void => {
    this.positionWindows();
    this.scheduleTopmostReinforce(300, true);
  };

  private clearTopmostReinforceTimers(): void {
    for (const timer of this.topmostReinforceTimers) {
      clearTimeout(timer);
    }
    this.topmostReinforceTimers.clear();
  }

  private stopTopmostWatchdog(): void {
    if (this.topmostWatchdogTimer) {
      clearInterval(this.topmostWatchdogTimer);
      this.topmostWatchdogTimer = null;
    }
  }

  private syncTopmostWatchdog(): void {
    const settings = this.getSettings();
    const orbWin = this.getWindow();
    const shouldWatch =
      process.platform !== 'darwin' &&
      !this.isQuitting &&
      settings.alwaysOnTop &&
      Boolean(orbWin && orbWin.isVisible());

    if (!shouldWatch) {
      this.stopTopmostWatchdog();
      return;
    }

    if (this.topmostWatchdogTimer) return;
    // Lightweight 3-second self-healing guard for external Windows DWM Z-order drops
    // (fullscreen exit, Win+D, Start Menu, Taskbar click, UAC, Explorer restart).
    this.topmostWatchdogTimer = setInterval(() => {
      if (this.isQuitting || this.isDragging || this.contextMenuOpen || this.screenLocked) {
        return;
      }
      this.reinforceAlwaysOnTop(false);
    }, 3000);
  }

  scheduleTopmostReinforce(delayMs = 120, forceToggle = false): void {
    if (this.isQuitting) return;
    const timer = setTimeout(() => {
      this.topmostReinforceTimers.delete(timer);
      this.reinforceAlwaysOnTop(forceToggle);
    }, delayMs);
    this.topmostReinforceTimers.add(timer);
  }

  /**
   * Re-asserts Always on Top on visible Orb (and HUD) windows without stealing focus.
   * When Windows DWM strips WS_EX_TOPMOST externally (or at startup before Explorer
   * finishes initializing), forceToggle performs a synchronous false -> true cycle
   * to bypass Chromium's cached Z-order state and issue a real Win32 SetWindowPos.
   */
  reinforceAlwaysOnTop(forceToggle = false): void {
    if (this.isQuitting || this.isDragging || this.contextMenuOpen || this.screenLocked) {
      return;
    }
    const settings = this.getSettings();
    if (!settings.alwaysOnTop) return;

    const orbWin = this.getWindow();
    if (!orbWin || !orbWin.isVisible()) return;

    const level = settings.alwaysOnTopLevel;
    const hudWin = this.getHudWindow();
    const isIsland = this.activeHudMode === 'dynamic-island';

    if (hudWin && hudWin.isVisible()) {
      if (isIsland) {
        hudWin.setAlwaysOnTop(true, 'screen-saver', 1);
        hudWin.moveTop();
      } else {
        this.assertWindowTopmost(hudWin, level, forceToggle);
      }
    }

    this.assertWindowTopmost(orbWin, level, forceToggle);
  }

  private assertWindowTopmost(
    win: BrowserWindow,
    level: AlwaysOnTopLevel,
    forceToggle: boolean,
  ): void {
    if (win.isDestroyed() || !win.isVisible()) return;
    const lostTopmost = !win.isAlwaysOnTop();
    if (forceToggle || lostTopmost) {
      if (process.platform === 'win32' && forceToggle) {
        win.setAlwaysOnTop(false);
      }
      win.setAlwaysOnTop(true, level);
    }
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
    win.moveTop();
  }

  private resolveInitialAnchor(settings: AppSettings): Rect {
    if (settings.orbX !== null && settings.orbY !== null) {
      const display = screen.getDisplayNearestPoint({
        x: settings.orbX,
        y: settings.orbY,
      });
      this.orbAnchor = clampOrbPosition(
        settings.orbX,
        settings.orbY,
        display.workArea,
      );
      return display.workArea;
    }

    const primary = screen.getPrimaryDisplay();
    this.orbAnchor = getDefaultOrbPosition(primary.workArea);
    return primary.workArea;
  }

  private applyAlwaysOnTop(
    win: BrowserWindow,
    enabled: boolean,
    level: AlwaysOnTopLevel,
  ): void {
    if (enabled) {
      if (process.platform === 'win32' && win.isVisible()) {
        win.setAlwaysOnTop(false);
      }
      win.setAlwaysOnTop(true, level);
      if (win.isVisible()) {
        win.moveTop();
      }
    } else {
      win.setAlwaysOnTop(false);
    }
  }

  applySettings(settings: AppSettings): void {
    const orbWin = this.getWindow();
    const hudWin = this.getHudWindow();
    const targetMode = this.resolveHudMode(settings);
    if (orbWin) {
      this.applyAlwaysOnTop(orbWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);
    }
    if (hudWin) {
      if (this.activeHudMode !== targetMode) {
        hudWin.destroy();
        this.hudWin = null;
        this.lastAppliedHudBounds = null;
      } else if (targetMode === 'dynamic-island') {
        hudWin.setAlwaysOnTop(true, 'screen-saver', 1);
      } else {
        this.applyAlwaysOnTop(hudWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);
      }
    }
    this.syncTopmostWatchdog();
    this.positionWindows();
  }

  resetPosition(): void {
    const primary = screen.getPrimaryDisplay();
    this.orbAnchor = getDefaultOrbPosition(primary.workArea);
    this.callbacks.onPositionPersisted(this.orbAnchor.x, this.orbAnchor.y);
    this.positionWindows();
    this.show();
  }

  show(): void {
    const orbWin = this.getWindow();
    if (!orbWin) return;
    orbWin.setSkipTaskbar(true);
    orbWin.showInactive();
    orbWin.setSkipTaskbar(true);
    this.reinforceAlwaysOnTop(true);
    this.syncTopmostWatchdog();
    if (this.hudVisible) {
      this.showHud();
    }
  }

  hide(): void {
    this.getWindow()?.hide();
    this.hideAndScheduleHudCleanup();
  }

  toggleVisibility(): void {
    const orbWin = this.getWindow();
    if (!orbWin) return;
    if (orbWin.isVisible()) {
      this.hide();
    } else {
      this.show();
    }
  }

  startDrag(): void {
    const orbWin = this.getWindow();
    if (!orbWin) return;
    this.isDragging = true;
    this.dragStartCursor = screen.getCursorScreenPoint();
    const current = orbWin.getBounds();
    this.dragStartAnchor = { x: current.x, y: current.y };
  }

  moveDrag(): void {
    const orbWin = this.getWindow();
    if (!orbWin || !this.isDragging) return;

    const cursor = screen.getCursorScreenPoint();
    const rawX = Math.round(this.dragStartAnchor.x + (cursor.x - this.dragStartCursor.x));
    const rawY = Math.round(this.dragStartAnchor.y + (cursor.y - this.dragStartCursor.y));

    const activeDisplay = screen.getDisplayNearestPoint(cursor);
    const clamped = clampOrbPosition(rawX, rawY, activeDisplay.workArea);
    this.orbAnchor = clamped;
    this.lastAppliedOrbPos = { x: clamped.x, y: clamped.y };

    orbWin.setBounds({
      x: clamped.x,
      y: clamped.y,
      width: ORB_WINDOW_SIZE,
      height: ORB_WINDOW_SIZE,
    });

    if (this.hudVisible && this.getHudWindow()) {
      this.positionHudOnly(activeDisplay.bounds, activeDisplay.workArea);
    }
  }

  endDrag(): void {
    const orbWin = this.getWindow();
    if (!orbWin || !this.isDragging) return;

    this.isDragging = false;
    const current = orbWin.getBounds();
    const display = screen.getDisplayNearestPoint({ x: current.x, y: current.y });
    this.orbAnchor = clampOrbPosition(current.x, current.y, display.workArea);
    this.positionWindows();
    this.reinforceAlwaysOnTop(true);
    this.callbacks.onPositionPersisted(this.orbAnchor.x, this.orbAnchor.y);
  }

  syncSnapshot(snapshot: OrbSnapshot): OrbSnapshot {
    const orbWin = this.getWindow();
    this.hudVisible = snapshot.hudVisible;
    this.latestSnapshot = snapshot;

    if (!this.isDragging) {
      this.positionWindows();
    }

    const enriched: OrbSnapshot = {
      ...snapshot,
      hudSide: this.hudSide,
      hudMode: this.resolveHudMode(this.getSettings()),
      notchHeight: this.notchHeight,
    };

    if (orbWin && !orbWin.webContents.isLoadingMainFrame()) {
      orbWin.webContents.send(IPC_CHANNELS.ORB_STATE_UPDATE, enriched);
    }

    if (this.hudVisible && orbWin?.isVisible()) {
      const hudWin = this.ensureHudWindow();
      const hudPayload: OrbSnapshot = {
        ...enriched,
        hudSide: this.hudSide,
        hudMode: this.activeHudMode,
        notchHeight: this.notchHeight,
      };
      if (!hudWin.webContents.isLoadingMainFrame()) {
        hudWin.webContents.send(IPC_CHANNELS.ORB_STATE_UPDATE, hudPayload);
        this.showHud();
      }
    } else {
      this.hideAndScheduleHudCleanup();
    }

    return enriched;
  }

  private showHud(): void {
    const hudWin = this.getHudWindow();
    if (!hudWin) return;
    if (!hudWin.isVisible()) {
      if (this.activeHudMode === 'dynamic-island' && this.lastAppliedHudBounds) {
        hudWin.setAlwaysOnTop(true, 'screen-saver', 1);
        hudWin.setBounds(this.lastAppliedHudBounds);
      }
      hudWin.setSkipTaskbar(true);
      hudWin.showInactive();
      hudWin.setSkipTaskbar(true);
      if (this.activeHudMode === 'dynamic-island') {
        hudWin.moveTop();
      } else {
        this.reinforceAlwaysOnTop(true);
      }
    }
  }

  private positionWindows(): void {
    const orbWin = this.getWindow();
    if (!orbWin) return;

    const display = screen.getDisplayNearestPoint(this.orbAnchor);
    this.orbAnchor = clampOrbPosition(
      this.orbAnchor.x,
      this.orbAnchor.y,
      display.workArea,
    );

    if (
      !this.lastAppliedOrbPos ||
      this.lastAppliedOrbPos.x !== this.orbAnchor.x ||
      this.lastAppliedOrbPos.y !== this.orbAnchor.y
    ) {
      this.lastAppliedOrbPos = { x: this.orbAnchor.x, y: this.orbAnchor.y };
      orbWin.setBounds({
        x: this.orbAnchor.x,
        y: this.orbAnchor.y,
        width: ORB_WINDOW_SIZE,
        height: ORB_WINDOW_SIZE,
      });
    }

    if (this.getHudWindow()) {
      this.positionHudOnly(display.bounds, display.workArea);
    }
  }

  private positionHudOnly(displayBounds: Rect, workArea: Rect): void {
    const hudWin = this.getHudWindow();
    if (!hudWin) return;

    let bounds: Rect;
    if (this.activeHudMode === 'dynamic-island') {
      const island = computeDynamicIslandBounds({ displayBounds, workArea });
      this.notchHeight = island.notchHeight;
      bounds = island.bounds;
    } else {
      const floating = computeHudWindowBounds({
        orbX: this.orbAnchor.x,
        orbY: this.orbAnchor.y,
        workArea,
      });
      this.hudSide = floating.hudSide;
      bounds = floating.bounds;
    }

    if (
      !this.lastAppliedHudBounds ||
      this.lastAppliedHudBounds.x !== bounds.x ||
      this.lastAppliedHudBounds.y !== bounds.y ||
      this.lastAppliedHudBounds.width !== bounds.width ||
      this.lastAppliedHudBounds.height !== bounds.height
    ) {
      this.lastAppliedHudBounds = { ...bounds };
      hudWin.setBounds(bounds);
    }
  }
}
