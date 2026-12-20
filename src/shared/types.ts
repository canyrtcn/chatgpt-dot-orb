import { type AppLanguage, DEFAULT_LANGUAGE } from './i18n';

export type AppState =
  | 'IDLE'
  | 'CONNECTING'
  | 'IN_CALL'
  | 'AUTH_REQUIRED'
  | 'ERROR';

export type AlwaysOnTopLevel = 'normal' | 'floating' | 'screen-saver';

export type HudSide = 'left' | 'right';

export type HudMode = 'floating' | 'dynamic-island';

export type IdleAnimationMode = 'gentle' | 'hover-only';

export interface CustomSelectors {
  startCall: string;
  endCall: string;
  toggleMute: string;
  inCallIndicator: string;
}

export interface AppSettings {
  language: AppLanguage;
  orbX: number | null;
  orbY: number | null;
  orbSize: number;
  showMiniHud: boolean;
  macDynamicIsland: boolean;
  idleAnimationMode: IdleAnimationMode;
  idleSleepMinutes: number;
  alwaysOnTop: boolean;
  alwaysOnTopLevel: AlwaysOnTopLevel;
  globalShortcut: string;
  autoLaunch: boolean;
  preloadEngineOnStartup: boolean;
  autoCheckUpdates: boolean;
  targetUrl: string;
  customAvatarPath: string | null;
  dotWindowSize: {
    width: number;
    height: number;
  };
  customSelectors: CustomSelectors;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: DEFAULT_LANGUAGE,
  orbX: null,
  orbY: null,
  orbSize: 68,
  showMiniHud: true,
  macDynamicIsland: false,
  idleAnimationMode: 'gentle',
  idleSleepMinutes: 0,
  alwaysOnTop: true,
  alwaysOnTopLevel: 'floating',
  globalShortcut: 'CommandOrControl+Shift+D',
  autoLaunch: false,
  preloadEngineOnStartup: true,
  autoCheckUpdates: true,
  targetUrl: 'https://chatgpt.com/dots',
  customAvatarPath: null,
  dotWindowSize: {
    width: 960,
    height: 720,
  },
  customSelectors: {
    startCall: '',
    endCall: '',
    toggleMute: '',
    inCallIndicator: '',
  },
};

export interface OrbSnapshot {
  language: AppLanguage;
  state: AppState;
  muted: boolean;
  speaking: boolean;
  callStartedAt: number | null;
  statusMessage: string;
  hudVisible: boolean;
  hudSide: HudSide;
  hudMode: HudMode;
  notchHeight: number;
  idleAnimationMode: IdleAnimationMode;
  orbSize: number;
  customAvatarUrl: string | null;
  dotWindowVisible: boolean;
}

export interface DetectedButtonSummary {
  ariaLabel: string;
  testId: string;
  text: string;
  title: string;
  disabled: boolean;
}

export interface DotDomReport {
  url: string;
  authRequired: boolean;
  verificationRequired: boolean;
  inCall: boolean;
  muted: boolean;
  hasStartCallButton: boolean;
  hasEndCallButton: boolean;
  hasMuteButton: boolean;
  timestamp: number;
}

export interface DotCommandResult {
  ok: boolean;
  action: 'START_CALL' | 'END_CALL' | 'TOGGLE_MUTE' | 'DIAGNOSE';
  reason?: string;
  inCall?: boolean;
  muted?: boolean;
  diagnostics?: {
    url: string;
    authRequired: boolean;
    verificationRequired: boolean;
    inCall: boolean;
    muted: boolean;
    buttons: DetectedButtonSummary[];
  };
}

export const GITHUB_REPO = {
  owner: 'canyrtcn',
  repo: 'chatgpt-dot-orb',
} as const;

export const IPC_CHANNELS = {
  // Orb & HUD Renderer -> Main
  ORB_GET_SNAPSHOT: 'orb:get-snapshot',
  ORB_CLICK: 'orb:click',
  ORB_CONTEXT_MENU: 'orb:context-menu',
  ORB_DRAG_START: 'orb:drag-start',
  ORB_DRAG_MOVE: 'orb:drag-move',
  ORB_DRAG_END: 'orb:drag-end',
  ORB_HUD_TOGGLE_MUTE: 'orb:hud-toggle-mute',
  ORB_HUD_END_CALL: 'orb:hud-end-call',
  ORB_HUD_TOGGLE_DOT_WINDOW: 'orb:hud-toggle-dot-window',

  // Main -> Orb & HUD Renderer
  ORB_STATE_UPDATE: 'orb:state-update',

  // Dot Preload <-> Main
  DOT_STATE_REPORT: 'dot:state-report',
  DOT_EXECUTE_COMMAND: 'dot:execute-command',
  DOT_COMMAND_RESPONSE: 'dot:command-response',
  DOT_UPDATE_SELECTORS: 'dot:update-selectors',
  DOT_SET_IDLE_MODE: 'dot:set-idle-mode',

  // Settings Renderer <-> Main
  SETTINGS_GET: 'settings:get',
  SETTINGS_GET_VERSION: 'settings:get-version',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_PICK_AVATAR: 'settings:pick-avatar',
  SETTINGS_RESET_AVATAR: 'settings:reset-avatar',
  SETTINGS_RESET_POSITION: 'settings:reset-position',
  SETTINGS_OPEN_DOT_WINDOW: 'settings:open-dot-window',
  SETTINGS_CLEAR_SESSION: 'settings:clear-session',
  SETTINGS_CHECK_UPDATES: 'settings:check-updates',
  SETTINGS_OPEN_EXTERNAL: 'settings:open-external',
  SETTINGS_DIAGNOSE_DOM: 'settings:diagnose-dom',
  SETTINGS_UPDATED_EVENT: 'settings:updated-event',
} as const;
