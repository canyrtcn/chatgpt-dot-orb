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

// Keep background audio & WebRTC timers alive while the Dot Engine window is hidden.
// Avoid capping V8 old-space size so ChatGPT's React/LiveKit voice runtime never stalls in GC.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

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
  const hudVisible =
    settings.showMiniHud && (appState === 'CONNECTING' || appState === 'IN_CALL');

  return {
    language: settings.language,
    state: appState,
    muted: isMuted,
    speaking: isSpeaking,
    callStartedAt,
    statusMessage,
    hudVisible,
    hudSide: orbManager?.getHudSide() ?? 'left',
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
    menu.popup({ window: win });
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
        broadcastState();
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

  const isSmokeTest = process.argv.includes('--smoke-test');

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

  if (isSmokeTest) {
    orbWin.once('ready-to-show', async () => {
      try {
        await new Promise((r) => setTimeout(r, 200));
        const idleBounds = orbWin.getBounds();
        const hudLazyUnallocatedInitially = orbManager.getHudWindow() === null;

        setState('IN_CALL', 'Smoke test call active');
        await new Promise((r) => setTimeout(r, 450));
        const hudWin = orbManager.getHudWindow();
        const orbBoundsDuringCall = orbWin.getBounds();
        const hudVisibleInCall = Boolean(hudWin && hudWin.isVisible());
        const hudBounds = hudWin?.getBounds() ?? null;

        setState('IDLE', 'Smoke test complete');
        await new Promise((r) => setTimeout(r, 200));
        const hudHiddenAfterCall = Boolean(!orbManager.getHudWindow()?.isVisible());

        const summary = {
          ok:
            idleBounds.width === 116 &&
            idleBounds.height === 116 &&
            orbBoundsDuringCall.x === idleBounds.x &&
            orbBoundsDuringCall.y === idleBounds.y &&
            orbBoundsDuringCall.width === idleBounds.width &&
            orbWin.getTitle() === '' &&
            hudLazyUnallocatedInitially &&
            hudVisibleInCall &&
            hudHiddenAfterCall &&
            Boolean(hudBounds && hudBounds.width === 262),
          electronVersion: process.versions.electron,
          language: initialSettings.language,
          idleBounds,
          orbBoundsDuringCall,
          hudBounds,
          orbTitle: orbWin.getTitle(),
          hudLazyUnallocatedInitially,
          trayCreated: Boolean(tray),
          shortcutRegistered: Boolean(registeredShortcut),
        };
        console.log('SMOKE_TEST_RESULT:' + JSON.stringify(summary));
        quitApp();
        process.exit(summary.ok ? 0 : 1);
      } catch (err) {
        console.error('SMOKE_TEST_ERROR:', err);
        quitApp();
        process.exit(1);
      }
    });
    return;
  }

  // Defer background Dot Engine preload until AFTER the floating orb has painted
  // so cold startup feels instant with zero CPU/GPU contention.
  if (initialSettings.preloadEngineOnStartup) {
    orbWin.once('ready-to-show', () => {
      startupPreloadTimer = setTimeout(() => {
        startupPreloadTimer = null;
        void dotEngine.ensureLoaded();
      }, 1100);
    });
  }

  if (initialSettings.autoCheckUpdates) {
    startupUpdateTimer = setTimeout(() => {
      startupUpdateTimer = null;
      void updater.checkForUpdates(false);
    }, 10000);
  }
});
