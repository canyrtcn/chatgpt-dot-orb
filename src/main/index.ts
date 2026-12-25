import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  session,
  shell,
  Tray,
  type MenuItemConstructorOptions,
  type NativeImage,
} from 'electron';
import {
  getTranslations,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
} from '../shared/i18n';
import {
  type AppSettings,
  type AppState,
  type DotDomReport,
  IPC_CHANNELS,
  type OrbSnapshot,
} from '../shared/types';
import { DotEngineManager } from './dot-engine';
import { OrbWindowManager } from './orb-window';
import { SettingsStore } from './settings-store';
import { SettingsWindowManager } from './settings-window';
import { AppUpdaterManager } from './updater';

// Allow WebRTC voice playback without gesture prompts while keeping Chromium lean:
// Disable unused background subsystems (Cast/MediaRouter, Translate, Autofill, component updates)
// and rely on dynamic per-window setBackgroundThrottling(false) ONLY during active calls so
// Windows Efficiency Mode / EcoQoS can reduce idle CPU & RAM automatically.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch(
  'disable-features',
  'MediaRouter,HardwareMediaKeyHandling,AutofillServerCommunication,Translate',
);
app.commandLine.appendSwitch('disable-component-update');

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
}

let settingsStore: SettingsStore;
let orbManager: OrbWindowManager;
let dotEngine: DotEngineManager;
let settingsWindow: SettingsWindowManager;
let updater: AppUpdaterManager;
let tray: Tray | null = null;
let trayIconIdle: NativeImage | null = null;
let trayIconActive: NativeImage | null = null;
let lastTraySignature = '';

let appState: AppState = 'IDLE';
let isMuted = false;
let isSpeaking = false;
let callStartedAt: number | null = null;
let statusMessage = getTranslations('en').statusReady;
let avatarVersion = Date.now();
let connectingGuardTimer: ReturnType<typeof setTimeout> | null = null;
let startupPreloadTimer: ReturnType<typeof setTimeout> | null = null;
let startupUpdateTimer: ReturnType<typeof setTimeout> | null = null;
let dotIdlePowerTimer: ReturnType<typeof setTimeout> | null = null;
let dotPostCallRecycleTimer: ReturnType<typeof setTimeout> | null = null;
let dotHibernateTimer: ReturnType<typeof setTimeout> | null = null;
let registeredShortcut: string | null = null;
let dotWindowVisible = false;

function currentLanguage(): AppLanguage {
  return settingsStore ? settingsStore.get().language : 'en';
}

function t() {
  return getTranslations(currentLanguage());
}

function getAssetPath(fileName: string): string {
  const candidates = [
    path.join(app.getAppPath(), 'assets', fileName),
    path.join(__dirname, '../../assets', fileName),
    path.join(process.resourcesPath, 'assets', fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function resolveAvatarUrl(settings: AppSettings): string | null {
  if (!settings.customAvatarPath || !fs.existsSync(settings.customAvatarPath)) {
    return null;
  }
  return `${pathToFileURL(settings.customAvatarPath).toString()}?v=${avatarVersion}`;
}

function buildSnapshot(): OrbSnapshot {
  const settings = settingsStore.get();
  const isDynamicIsland =
    process.platform === 'darwin' && settings.macDynamicIsland;
  const hudVisible =
    (settings.showMiniHud || isDynamicIsland) &&
    (appState === 'CONNECTING' || appState === 'IN_CALL');

  return {
    language: settings.language,
    state: appState,
    muted: isMuted,
    speaking: isSpeaking,
    callStartedAt,
    statusMessage,
    hudVisible,
    hudSide: orbManager?.getHudSide() ?? 'left',
    hudMode: orbManager?.getHudMode() ?? (isDynamicIsland ? 'dynamic-island' : 'floating'),
    notchHeight: orbManager?.getNotchHeight() ?? 34,
    idleAnimationMode: settings.idleAnimationMode,
    orbSize: settings.orbSize,
    customAvatarUrl: resolveAvatarUrl(settings),
    dotWindowVisible,
  };
}

function broadcastState(): void {
  if (!orbManager) return;
  orbManager.syncSnapshot(buildSnapshot());
  refreshTray();
}

function clearConnectingGuard(): void {
  if (connectingGuardTimer) {
    clearTimeout(connectingGuardTimer);
    connectingGuardTimer = null;
  }
}

function clearPowerTimers(): void {
  if (dotIdlePowerTimer) {
    clearTimeout(dotIdlePowerTimer);
    dotIdlePowerTimer = null;
  }
  if (dotPostCallRecycleTimer) {
    clearTimeout(dotPostCallRecycleTimer);
    dotPostCallRecycleTimer = null;
  }
  if (dotHibernateTimer) {
    clearTimeout(dotHibernateTimer);
    dotHibernateTimer = null;
  }
}

function syncDotPowerState(): void {
  if (!dotEngine || !settingsStore) return;
  clearPowerTimers();

  const shouldStayActive =
    appState === 'CONNECTING' ||
    appState === 'IN_CALL' ||
    appState === 'AUTH_REQUIRED' ||
    dotWindowVisible;

  if (shouldStayActive) {
    dotEngine.setPowerMode('active');
    return;
  }

  // After settling into hidden IDLE, throttle the hidden Dot renderer (0% idle CPU, instant wake on click)
  dotIdlePowerTimer = setTimeout(() => {
    dotIdlePowerTimer = null;
    if (appState === 'IDLE' && !dotWindowVisible) {
      dotEngine.setPowerMode('idle');
    }
  }, 3000);

  // Post-Call Warm Recycle: 45s after a call ends (while Dot window remains hidden),
  // silently refresh the hidden Dot window so lingering WebRTC/LiveKit sub-renderers
  // and WebGL textures are freed while keeping the next click instant.
  if (dotEngine.hasPostCallBloat()) {
    dotPostCallRecycleTimer = setTimeout(() => {
      dotPostCallRecycleTimer = null;
      if (appState === 'IDLE' && !dotWindowVisible) {
        void dotEngine.warmRecycle().then(() => {
          syncDotPowerState();
        });
      }
    }, 45_000);
  }

  // Optional Idle Memory Saver (disabled by default: 0 minutes = always instant calls)
  const sleepMinutes = settingsStore.get().idleSleepMinutes;
  if (sleepMinutes > 0) {
    dotHibernateTimer = setTimeout(() => {
      dotHibernateTimer = null;
      if (appState === 'IDLE' && !dotWindowVisible) {
        dotEngine.hibernate();
      }
    }, sleepMinutes * 60_000);
  }
}

function setState(
  next: AppState,
  message: string,
  opts?: { resetCallTimer?: boolean },
): void {
  appState = next;
  statusMessage = message;

  if (next === 'IN_CALL') {
    clearConnectingGuard();
    if (!callStartedAt) {
      callStartedAt = Date.now();
    }
  } else if (next !== 'CONNECTING' || opts?.resetCallTimer) {
    clearConnectingGuard();
    callStartedAt = null;
    isMuted = false;
    isSpeaking = false;
  }

  syncDotPowerState();
  broadcastState();
}

function handleDomReport(report: DotDomReport): void {
  const tr = t();

  if (report.verificationRequired) {
    setState('AUTH_REQUIRED', tr.statusVerificationRequired);
    dotEngine.showForAuth();
    return;
  }

  if (report.authRequired) {
    setState('AUTH_REQUIRED', tr.statusAuthRequired);
    if (appState === 'CONNECTING') {
      dotEngine.showForAuth();
    }
    return;
  }

  if (report.inCall) {
    isMuted = report.muted;
    setState('IN_CALL', report.muted ? tr.statusMuted : tr.statusInCall);
    return;
  }

  if (appState === 'CONNECTING') {
    return;
  }

  isMuted = false;
  setState('IDLE', tr.statusReady);
}

async function triggerStartCall(): Promise<void> {
  if (appState === 'CONNECTING') return;
  const tr = t();

  setState('CONNECTING', tr.statusConnecting, { resetCallTimer: true });

  clearConnectingGuard();
  connectingGuardTimer = setTimeout(() => {
    if (appState !== 'CONNECTING') return;
    setState('IDLE', t().statusVerifyTimeoutOpened);
    dotEngine.showAsPopoverNearOrb(orbManager.getAnchor());
  }, 12000);

  const result = await dotEngine.sendCommand('START_CALL', 6000);

  if (result.ok) {
    if (result.inCall) {
      isMuted = Boolean(result.muted);
      setState('IN_CALL', isMuted ? t().statusMuted : t().statusInCall);
    }
    return;
  }

  clearConnectingGuard();

  if (result.reason === 'AUTH_REQUIRED' || result.reason === 'VERIFICATION_REQUIRED') {
    setState(
      'AUTH_REQUIRED',
      result.reason === 'VERIFICATION_REQUIRED'
        ? t().statusVerificationRequired
        : t().statusAuthRequired,
    );
    dotEngine.showForAuth();
    return;
  }

  setState('IDLE', t().statusFallbackOpened);
  dotEngine.showAsPopoverNearOrb(orbManager.getAnchor());
}

async function triggerEndCall(): Promise<void> {
  clearConnectingGuard();
  const result = await dotEngine.sendCommand('END_CALL', 4000);
  if (result.ok) {
    setState('IDLE', t().statusCallEnded);
    return;
  }

  dotEngine.showAsPopoverNearOrb(orbManager.getAnchor());
}

async function triggerToggleMute(): Promise<void> {
  if (appState !== 'IN_CALL') return;
  const result = await dotEngine.sendCommand('TOGGLE_MUTE', 3500);
  if (result.ok && typeof result.muted === 'boolean') {
    isMuted = result.muted;
    statusMessage = isMuted ? t().statusMuted : t().statusInCall;
    broadcastState();
  } else {
    dotEngine.showAsPopoverNearOrb(orbManager.getAnchor());
  }
}

async function handlePrimaryOrbAction(): Promise<void> {
  if (appState === 'AUTH_REQUIRED') {
    await dotEngine.ensureLoaded();
    dotEngine.showForAuth();
    return;
  }

  if (appState === 'IN_CALL') {
    await triggerEndCall();
    return;
  }

  if (appState === 'CONNECTING') {
    clearConnectingGuard();
    setState('IDLE', t().statusCallCancelled);
    return;
  }

  await triggerStartCall();
}

async function pickCustomAvatar(): Promise<AppSettings> {
  const tr = t();
  const result = await dialog.showOpenDialog({
    title: tr.dialogPickAvatarTitle,
    properties: ['openFile'],
    filters: [
      {
        name: tr.dialogPickAvatarFilter,
        extensions: ['gif', 'webp', 'png', 'jpg', 'jpeg', 'svg'],
      },
    ],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return settingsStore.get();
  }

  const sourcePath = result.filePaths[0];
  const ext = path.extname(sourcePath).toLowerCase() || '.png';
  const avatarsDir = path.join(app.getPath('userData'), 'avatars');
  fs.mkdirSync(avatarsDir, { recursive: true });

  const destPath = path.join(avatarsDir, `custom-avatar${ext}`);
  fs.copyFileSync(sourcePath, destPath);
  avatarVersion = Date.now();

  return applySettingsUpdate({ customAvatarPath: destPath });
}

function applyAutoLaunch(enabled: boolean): void {
  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      if (app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: enabled });
      } else {
        app.setLoginItemSettings({
          openAtLogin: enabled,
          path: process.execPath,
          args: [app.getAppPath()],
        });
      }
    }
  } catch (err) {
    console.warn('[AutoLaunch] Failed to update login item:', err);
  }
}

function registerAppGlobalShortcut(accelerator: string): void {
  if (registeredShortcut) {
    globalShortcut.unregister(registeredShortcut);
    registeredShortcut = null;
  }

  const trimmed = accelerator.trim();
  if (!trimmed) return;

  try {
    const ok = globalShortcut.register(trimmed, () => {
      void handlePrimaryOrbAction();
    });
    if (ok) {
      registeredShortcut = trimmed;
    } else {
      console.warn(`[Shortcut] Could not register shortcut: ${trimmed}`);
    }
  } catch (err) {
    console.warn(`[Shortcut] Invalid shortcut "${trimmed}":`, err);
  }
}

function applySettingsUpdate(patch: Partial<AppSettings>): AppSettings {
  const prev = settingsStore.get();
  const next = settingsStore.update(patch);

  orbManager.applySettings(next);
  dotEngine.syncCustomSelectors();

  if (prev.language !== next.language) {
    const tr = getTranslations(next.language);
    if (appState === 'IDLE') statusMessage = tr.statusReady;
    else if (appState === 'CONNECTING') statusMessage = tr.statusConnecting;
    else if (appState === 'IN_CALL') {
      statusMessage = isMuted ? tr.statusMuted : tr.statusInCall;
    } else if (appState === 'AUTH_REQUIRED') {
      statusMessage = tr.statusAuthRequired;
    }
  }

  if (prev.globalShortcut !== next.globalShortcut) {
    registerAppGlobalShortcut(next.globalShortcut);
  }
  if (prev.autoLaunch !== next.autoLaunch) {
    applyAutoLaunch(next.autoLaunch);
  }
  if (prev.targetUrl !== next.targetUrl) {
    void dotEngine.ensureLoaded(true);
  }
  if (prev.idleSleepMinutes !== next.idleSleepMinutes) {
    syncDotPowerState();
  }

  settingsWindow.broadcastSettings(next);
  broadcastState();
  return next;
}

function buildContextMenuTemplate(): MenuItemConstructorOptions[] {
  const settings = settingsStore.get();
  const tr = getTranslations(settings.language);
  const inCall = appState === 'IN_CALL';
  const connecting = appState === 'CONNECTING';
  const orbVisible = Boolean(orbManager.getWindow()?.isVisible());

  const items: MenuItemConstructorOptions[] = [
    {
      label: inCall
        ? tr.menuEndCall
        : connecting
          ? tr.menuCancelConnecting
          : appState === 'AUTH_REQUIRED'
            ? tr.menuSignIn
            : tr.menuStartCall,
      click: () => {
        void handlePrimaryOrbAction();
      },
    },
  ];

  if (inCall) {
    items.push({
      label: isMuted ? tr.menuUnmuteMic : tr.menuMuteMic,
      click: () => {
        void triggerToggleMute();
      },
    });
  }

  const languageSubmenu: MenuItemConstructorOptions[] = SUPPORTED_LANGUAGES.map(
    (lang) => ({
      label: lang.nativeName,
      type: 'radio',
      checked: settings.language === lang.code,
      click: () => {
        applySettingsUpdate({ language: lang.code });
      },
    }),
  );

  items.push(
    {
      label: dotEngine.isVisible() ? tr.menuHideDotWindow : tr.menuShowDotWindow,
      click: () => {
        dotEngine.togglePopover(orbManager.getAnchor());
      },
    },
    { type: 'separator' },
    {
      label: orbVisible ? tr.menuHideOrb : tr.menuShowOrb,
      click: () => {
        orbManager.toggleVisibility();
        refreshTray();
      },
    },
    {
      label: tr.menuAlwaysOnTop,
      type: 'checkbox',
      checked: settings.alwaysOnTop,
      click: (item) => {
        applySettingsUpdate({ alwaysOnTop: item.checked });
      },
    },
    {
      label: tr.menuPickAvatar,
      click: () => {
        void pickCustomAvatar();
      },
    },
    {
      label: tr.menuResetPosition,
      click: () => {
        orbManager.resetPosition();
      },
    },
    {
      label: tr.menuLanguage,
      submenu: languageSubmenu,
    },
    {
      label: tr.menuSettings,
      click: () => {
        settingsWindow.open();
      },
    },
    {
      label: tr.menuCheckUpdates,
      click: () => {
        void updater.checkForUpdates(true);
      },
    },
    { type: 'separator' },
    {
      label: tr.menuAutoLaunch,
      type: 'checkbox',
      checked: settings.autoLaunch,
      click: (item) => {
        applySettingsUpdate({ autoLaunch: item.checked });
      },
    },
    {
      label: tr.menuQuit,
      click: () => {
        quitApp();
      },
    },
  );

  return items;
}

function createTray(): void {
  trayIconIdle = nativeImage.createFromPath(getAssetPath('tray-icon.png'));
  trayIconActive = nativeImage.createFromPath(getAssetPath('tray-icon-active.png'));
  tray = new Tray(
    trayIconIdle.isEmpty() ? nativeImage.createEmpty() : trayIconIdle,
  );
  tray.setToolTip(t().trayTooltipIdle);

  tray.on('click', () => {
    orbManager.show();
  });

  refreshTray();
}

function refreshTray(): void {
  if (!tray) return;
  const settings = settingsStore.get();
  const tr = getTranslations(settings.language);
  const orbVisible = Boolean(orbManager.getWindow()?.isVisible());
  const signature = `${settings.language}|${appState}|${isMuted}|${dotWindowVisible}|${orbVisible}|${settings.alwaysOnTop}|${settings.autoLaunch}`;
  if (signature === lastTraySignature) return;
  lastTraySignature = signature;

  const icon = appState === 'IN_CALL' ? trayIconActive : trayIconIdle;
  if (icon && !icon.isEmpty()) {
    tray.setImage(icon);
  }
  tray.setToolTip(
    appState === 'IN_CALL'
      ? tr.trayTooltipInCall
      : appState === 'CONNECTING'
        ? tr.trayTooltipConnecting
        : tr.trayTooltipIdle,
  );
  tray.setContextMenu(Menu.buildFromTemplate(buildContextMenuTemplate()));
}

function setupIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.ORB_GET_SNAPSHOT, () => buildSnapshot());

  ipcMain.on(IPC_CHANNELS.ORB_CLICK, () => {
    void handlePrimaryOrbAction();
  });

  ipcMain.on(IPC_CHANNELS.ORB_CONTEXT_MENU, () => {
    const win = orbManager.getWindow();
    if (!win) return;
    const menu = Menu.buildFromTemplate(buildContextMenuTemplate());
    orbManager.setContextMenuOpen(true);
    menu.popup({
      window: win,
      callback: () => {
        orbManager.setContextMenuOpen(false);
      },
    });
  });

  ipcMain.on(IPC_CHANNELS.ORB_DRAG_START, () => {
    orbManager.startDrag();
  });

  ipcMain.on(IPC_CHANNELS.ORB_DRAG_MOVE, () => {
    orbManager.moveDrag();
  });

  ipcMain.on(IPC_CHANNELS.ORB_DRAG_END, () => {
    orbManager.endDrag();
    broadcastState();
  });

  ipcMain.on(IPC_CHANNELS.ORB_HUD_TOGGLE_MUTE, () => {
    void triggerToggleMute();
  });

  ipcMain.on(IPC_CHANNELS.ORB_HUD_END_CALL, () => {
    void triggerEndCall();
  });

  ipcMain.on(IPC_CHANNELS.ORB_HUD_TOGGLE_DOT_WINDOW, () => {
    dotEngine.togglePopover(orbManager.getAnchor());
  });

  // Settings window IPC
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => settingsStore.get());
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET_VERSION, () => app.getVersion());
  ipcMain.handle(
    IPC_CHANNELS.SETTINGS_UPDATE,
    (_event, patch: Partial<AppSettings>) => applySettingsUpdate(patch),
  );
  ipcMain.handle(IPC_CHANNELS.SETTINGS_PICK_AVATAR, () => pickCustomAvatar());
  ipcMain.handle(IPC_CHANNELS.SETTINGS_RESET_AVATAR, () =>
    applySettingsUpdate({ customAvatarPath: null }),
  );
  ipcMain.handle(IPC_CHANNELS.SETTINGS_RESET_POSITION, () => {
    orbManager.resetPosition();
    return settingsStore.get();
  });
  ipcMain.handle(IPC_CHANNELS.SETTINGS_OPEN_DOT_WINDOW, async () => {
    await dotEngine.ensureLoaded();
    dotEngine.showAsPopoverNearOrb(orbManager.getAnchor());
  });
  ipcMain.handle(IPC_CHANNELS.SETTINGS_CLEAR_SESSION, async () => {
    setState('AUTH_REQUIRED', t().statusSessionCleared);
    await dotEngine.clearSessionAndReload();
  });
  ipcMain.handle(IPC_CHANNELS.SETTINGS_CHECK_UPDATES, async () => {
    await updater.checkForUpdates(true);
  });
  ipcMain.handle(IPC_CHANNELS.SETTINGS_OPEN_EXTERNAL, async (_event, rawUrl: string) => {
    const allowed = new Set([
      'https://github.com/canyrtcn',
      'https://github.com/canyrtcn/chatgpt-dot-orb',
      'https://github.com/canyrtcn/chatgpt-dot-orb/releases',
    ]);
    if (allowed.has(rawUrl)) {
      await shell.openExternal(rawUrl);
    }
  });
  ipcMain.handle(IPC_CHANNELS.SETTINGS_DIAGNOSE_DOM, () =>
    dotEngine.sendCommand('DIAGNOSE', 4500),
  );
}

function quitApp(): void {
  clearConnectingGuard();
  clearPowerTimers();
  if (startupPreloadTimer) {
    clearTimeout(startupPreloadTimer);
    startupPreloadTimer = null;
  }
  if (startupUpdateTimer) {
    clearTimeout(startupUpdateTimer);
    startupUpdateTimer = null;
  }
  orbManager?.markQuitting();
  dotEngine?.markQuitting();
  settingsWindow?.close();
  app.quit();
}

app.on('second-instance', () => {
  orbManager?.show();
});

app.on('before-quit', () => {
  clearConnectingGuard();
  clearPowerTimers();
  if (startupPreloadTimer) {
    clearTimeout(startupPreloadTimer);
    startupPreloadTimer = null;
  }
  if (startupUpdateTimer) {
    clearTimeout(startupUpdateTimer);
    startupUpdateTimer = null;
  }
  orbManager?.markQuitting();
  dotEngine?.markQuitting();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  orbManager?.destroyListeners();
});

app.on('window-all-closed', () => {
  // Keep running in the system tray even if auxiliary windows close
});

app.whenReady().then(async () => {
  // Keep the app strictly tray-only (no macOS Dock icon)
  if (process.platform === 'darwin') {
    app.dock?.hide();
  }

  settingsStore = new SettingsStore();
  statusMessage = t().statusReady;
  settingsWindow = new SettingsWindowManager(getAssetPath, currentLanguage);
  updater = new AppUpdaterManager(currentLanguage);

  orbManager = new OrbWindowManager(
    () => settingsStore.get(),
    getAssetPath,
    {
      onPositionPersisted: (x, y) => {
        settingsStore.update({ orbX: x, orbY: y });
      },
    },
  );

  dotEngine = new DotEngineManager(
    () => settingsStore.get(),
    getAssetPath,
    {
      onDomReport: handleDomReport,
      onSpeakingChange: (speaking) => {
        isSpeaking = speaking;
        broadcastState();
      },
      onVisibilityChange: (visible) => {
        dotWindowVisible = visible;
        syncDotPowerState();
        broadcastState();
        if (!visible) {
          orbManager.scheduleTopmostReinforce(120, true);
        }
      },
      onWindowSizeChange: (width, height) => {
        settingsStore.update({ dotWindowSize: { width, height } });
      },
      onLoadFailed: (description) => {
        if (appState === 'CONNECTING') {
          clearConnectingGuard();
        }
        setState('ERROR', t().statusConnectionError(description));
      },
    },
  );

  setupIpcHandlers();
  const orbWin = orbManager.create(buildSnapshot());

  // Allow microphone level metering exclusively for our local Orb window during active calls
  const orbAudioPerms = new Set(['media', 'audioCapture', 'microphone']);
  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      const isOrb = Boolean(
        orbWin && !orbWin.isDestroyed() && webContents.id === orbWin.webContents.id,
      );
      callback(isOrb && orbAudioPerms.has(permission));
    },
  );
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    const isOrb = Boolean(
      orbWin && !orbWin.isDestroyed() && webContents?.id === orbWin.webContents.id,
    );
    return isOrb && orbAudioPerms.has(permission);
  });

  createTray();

  const initialSettings = settingsStore.get();
  registerAppGlobalShortcut(initialSettings.globalShortcut);

  // Defer background Dot Engine preload until AFTER the floating orb has painted
  // so cold startup feels instant with zero CPU/GPU contention.
  if (initialSettings.preloadEngineOnStartup) {
    orbWin.once('ready-to-show', () => {
      startupPreloadTimer = setTimeout(() => {
        startupPreloadTimer = null;
        void dotEngine.ensureLoaded().then(() => {
          syncDotPowerState();
        });
      }, 1100);
    });
  }

  if (initialSettings.autoCheckUpdates) {
    startupUpdateTimer = setTimeout(() => {
      startupUpdateTimer = null;
      void updater.checkForUpdates(false);
    }, 10000);
  }

  // Drop immediately into lowest power mode when user locks the screen or suspends PC,
  // and re-assert Always on Top when DWM restores the desktop on unlock/wake.
  powerMonitor.on('lock-screen', () => {
    orbManager.setScreenLocked(true);
    if (appState === 'IDLE' && !dotWindowVisible) {
      dotEngine.setPowerMode('idle');
    }
  });
  powerMonitor.on('unlock-screen', () => {
    orbManager.setScreenLocked(false);
  });
  powerMonitor.on('suspend', () => {
    orbManager.setScreenLocked(true);
    if (appState === 'IDLE' && !dotWindowVisible) {
      dotEngine.setPowerMode('idle');
    }
  });
  powerMonitor.on('resume', () => {
    orbManager.setScreenLocked(false);
  });
});
