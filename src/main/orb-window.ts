import path from 'node:path';
import { BrowserWindow, screen } from 'electron';
import {
  type AlwaysOnTopLevel,
  type AppSettings,
  type HudSide,
  IPC_CHANNELS,
  type OrbSnapshot,
} from '../shared/types';
import {
  clampOrbPosition,
  computeHudWindowBounds,
  getDefaultOrbPosition,
  HUD_WINDOW_HEIGHT,
  HUD_WINDOW_WIDTH,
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
  private orbAnchor: Point = { x: 100, y: 100 };
  private hudVisible = false;
  private hudSide: HudSide = 'left';
  private isDragging = false;
  private dragStartCursor: Point = { x: 0, y: 0 };
  private dragStartAnchor: Point = { x: 0, y: 0 };
  private isQuitting = false;
  private latestSnapshot: OrbSnapshot | null = null;
  private lastAppliedOrbPos: Point | null = null;
  private lastAppliedHudPos: Point | null = null;

  constructor(
    private getSettings: () => AppSettings,
    private getAssetPath: (file: string) => string,
    private callbacks: OrbWindowCallbacks,
  ) {}

  markQuitting(): void {
    this.isQuitting = true;
    this.clearHudDestroyTimer();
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
        backgroundThrottling: false,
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
    });

    orbWin.on('close', (event) => {
      if (this.isQuitting) return;
      event.preventDefault();
      orbWin.hide();
      this.hideAndScheduleHudCleanup();
    });

    orbWin.on('closed', () => {
      this.orbWin = null;
    });

    void orbWin.loadFile(path.join(__dirname, '../renderer/orb/index.html'));
    this.orbWin = orbWin;

    screen.on('display-metrics-changed', this.handleDisplayChange);
    screen.on('display-removed', this.handleDisplayChange);

    return orbWin;
  }

  /**
   * Lazily creates the Mini HUD window only while CONNECTING / IN_CALL
   * so idle RAM stays minimal (~25-40 MB saved when not in a call).
   */
  private ensureHudWindow(): BrowserWindow {
    this.clearHudDestroyTimer();
    if (this.hudWin && !this.hudWin.isDestroyed()) {
      return this.hudWin;
    }

    const settings = this.getSettings();
    const display = screen.getDisplayNearestPoint(this.orbAnchor);
    const { bounds, hudSide } = computeHudWindowBounds({
      orbX: this.orbAnchor.x,
      orbY: this.orbAnchor.y,
      workArea: display.workArea,
    });
    this.hudSide = hudSide;

    const hudWin = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: HUD_WINDOW_WIDTH,
      height: HUD_WINDOW_HEIGHT,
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
        backgroundThrottling: false,
      },
    });

    hudWin.setMenu(null);
    hudWin.setSkipTaskbar(true);
    hudWin.on('page-title-updated', (e) => e.preventDefault());
    this.applyAlwaysOnTop(hudWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);

    if (process.platform === 'darwin') {
      hudWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }

    hudWin.once('ready-to-show', () => {
      if (hudWin.isDestroyed()) return;
      if (this.latestSnapshot) {
        hudWin.webContents.send(IPC_CHANNELS.ORB_STATE_UPDATE, {
          ...this.latestSnapshot,
          hudSide: this.hudSide,
        });
      }
      if (this.hudVisible && this.orbWin?.isVisible()) {
        hudWin.setSkipTaskbar(true);
        hudWin.showInactive();
        hudWin.setSkipTaskbar(true);
        hudWin.moveTop();
        this.orbWin.moveTop();
      }
    });

    hudWin.on('close', (event) => {
      if (this.isQuitting) return;
      event.preventDefault();
      hudWin.hide();
    });

    hudWin.on('closed', () => {
      this.hudWin = null;
      this.lastAppliedHudPos = null;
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
    screen.removeListener('display-metrics-changed', this.handleDisplayChange);
    screen.removeListener('display-removed', this.handleDisplayChange);
  }

  private handleDisplayChange = (): void => {
    this.positionWindows();
  };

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
      win.setAlwaysOnTop(true, level);
    } else {
      win.setAlwaysOnTop(false);
    }
  }

  applySettings(settings: AppSettings): void {
    const orbWin = this.getWindow();
    const hudWin = this.getHudWindow();
    if (orbWin) {
      this.applyAlwaysOnTop(orbWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);
    }
    if (hudWin) {
      this.applyAlwaysOnTop(hudWin, settings.alwaysOnTop, settings.alwaysOnTopLevel);
    }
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
    orbWin.moveTop();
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
      this.positionHudOnly(activeDisplay.workArea);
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
    };

    if (orbWin && !orbWin.webContents.isLoadingMainFrame()) {
      orbWin.webContents.send(IPC_CHANNELS.ORB_STATE_UPDATE, enriched);
    }

    if (this.hudVisible && orbWin?.isVisible()) {
      const hudWin = this.ensureHudWindow();
      if (!hudWin.webContents.isLoadingMainFrame()) {
        hudWin.webContents.send(IPC_CHANNELS.ORB_STATE_UPDATE, enriched);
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
      hudWin.setSkipTaskbar(true);
      hudWin.showInactive();
      hudWin.setSkipTaskbar(true);
      hudWin.moveTop();
      this.getWindow()?.moveTop();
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
      this.positionHudOnly(display.workArea);
    }
  }

  private positionHudOnly(workArea: Rect): void {
    const hudWin = this.getHudWindow();
    if (!hudWin) return;

    const { bounds, hudSide } = computeHudWindowBounds({
      orbX: this.orbAnchor.x,
      orbY: this.orbAnchor.y,
      workArea,
    });
    this.hudSide = hudSide;

    if (
      !this.lastAppliedHudPos ||
      this.lastAppliedHudPos.x !== bounds.x ||
      this.lastAppliedHudPos.y !== bounds.y
    ) {
      this.lastAppliedHudPos = { x: bounds.x, y: bounds.y };
      hudWin.setBounds({
        x: bounds.x,
        y: bounds.y,
        width: HUD_WINDOW_WIDTH,
        height: HUD_WINDOW_HEIGHT,
      });
    }
  }
}
