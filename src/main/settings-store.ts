import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  type AppSettings,
  DEFAULT_SETTINGS,
  type AlwaysOnTopLevel,
  type IdleAnimationMode,
} from '../shared/types';
import { DEFAULT_LANGUAGE, isSupportedLanguage } from '../shared/i18n';

const ALLOWED_TOP_LEVELS = new Set<AlwaysOnTopLevel>([
  'normal',
  'floating',
  'screen-saver',
]);

const ALLOWED_IDLE_ANIMATIONS = new Set<IdleAnimationMode>([
  'gentle',
  'hover-only',
]);

const ALLOWED_IDLE_SLEEP_MINUTES = new Set([0, 5, 15]);

export class SettingsStore {
  private readonly filePath: string;
  private settings: AppSettings;

  constructor(baseDir?: string) {
    const dir = baseDir ?? app.getPath('userData');
    this.filePath = path.join(dir, 'settings.json');
    this.settings = this.load();
  }

  get(): AppSettings {
    return {
      ...this.settings,
      dotWindowSize: { ...this.settings.dotWindowSize },
      customSelectors: { ...this.settings.customSelectors },
    };
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = {
      ...this.settings,
      ...patch,
      dotWindowSize: {
        ...this.settings.dotWindowSize,
        ...(patch.dotWindowSize ?? {}),
      },
      customSelectors: {
        ...this.settings.customSelectors,
        ...(patch.customSelectors ?? {}),
      },
    };

    this.settings = this.sanitize(merged);
    this.save();
    return this.get();
  }

  private load(): AppSettings {
    try {
      if (!fs.existsSync(this.filePath)) {
        return this.sanitize(DEFAULT_SETTINGS);
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return this.sanitize({
        ...DEFAULT_SETTINGS,
        ...parsed,
        dotWindowSize: {
          ...DEFAULT_SETTINGS.dotWindowSize,
          ...(parsed.dotWindowSize ?? {}),
        },
        customSelectors: {
          ...DEFAULT_SETTINGS.customSelectors,
          ...(parsed.customSelectors ?? {}),
        },
      });
    } catch {
      return this.sanitize(DEFAULT_SETTINGS);
    }
  }

  private sanitize(input: AppSettings): AppSettings {
    const language = isSupportedLanguage(input.language)
      ? input.language
      : DEFAULT_LANGUAGE;

    const orbSize = Number.isFinite(input.orbSize)
      ? Math.min(84, Math.max(48, Math.round(input.orbSize)))
      : DEFAULT_SETTINGS.orbSize;

    const topLevel: AlwaysOnTopLevel = ALLOWED_TOP_LEVELS.has(
      input.alwaysOnTopLevel,
    )
      ? input.alwaysOnTopLevel
      : DEFAULT_SETTINGS.alwaysOnTopLevel;

    let targetUrl =
      typeof input.targetUrl === 'string' && input.targetUrl.trim()
        ? input.targetUrl.trim()
        : DEFAULT_SETTINGS.targetUrl;
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        targetUrl = DEFAULT_SETTINGS.targetUrl;
      }
    } catch {
      targetUrl = DEFAULT_SETTINGS.targetUrl;
    }

    const customAvatarPath =
      typeof input.customAvatarPath === 'string' &&
      input.customAvatarPath.trim().length > 0 &&
      fs.existsSync(input.customAvatarPath)
        ? input.customAvatarPath
        : null;

    const idleAnimationMode: IdleAnimationMode = ALLOWED_IDLE_ANIMATIONS.has(
      input.idleAnimationMode,
    )
      ? input.idleAnimationMode
      : DEFAULT_SETTINGS.idleAnimationMode;

    const rawSleep = Number(input.idleSleepMinutes);
    const idleSleepMinutes = ALLOWED_IDLE_SLEEP_MINUTES.has(rawSleep)
      ? rawSleep
      : DEFAULT_SETTINGS.idleSleepMinutes;

    return {
      language,
      orbX: typeof input.orbX === 'number' && Number.isFinite(input.orbX) ? Math.round(input.orbX) : null,
      orbY: typeof input.orbY === 'number' && Number.isFinite(input.orbY) ? Math.round(input.orbY) : null,
      orbSize,
      showMiniHud: Boolean(input.showMiniHud),
      macDynamicIsland: Boolean(input.macDynamicIsland),
      idleAnimationMode,
      idleSleepMinutes,
      alwaysOnTop: Boolean(input.alwaysOnTop),
      alwaysOnTopLevel: topLevel,
      globalShortcut:
        typeof input.globalShortcut === 'string'
          ? input.globalShortcut.trim()
          : DEFAULT_SETTINGS.globalShortcut,
      autoLaunch: Boolean(input.autoLaunch),
      preloadEngineOnStartup: Boolean(input.preloadEngineOnStartup),
      autoCheckUpdates:
        typeof input.autoCheckUpdates === 'boolean'
          ? input.autoCheckUpdates
          : DEFAULT_SETTINGS.autoCheckUpdates,
      targetUrl,
      customAvatarPath,
      dotWindowSize: {
        width: Math.min(
          1600,
          Math.max(420, Math.round(input.dotWindowSize?.width ?? DEFAULT_SETTINGS.dotWindowSize.width)),
        ),
        height: Math.min(
          1200,
          Math.max(480, Math.round(input.dotWindowSize?.height ?? DEFAULT_SETTINGS.dotWindowSize.height)),
        ),
      },
      customSelectors: {
        startCall: String(input.customSelectors?.startCall ?? '').trim(),
        endCall: String(input.customSelectors?.endCall ?? '').trim(),
        toggleMute: String(input.customSelectors?.toggleMute ?? '').trim(),
        inCallIndicator: String(input.customSelectors?.inCallIndicator ?? '').trim(),
      },
    };
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.settings, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('[SettingsStore] Failed to save settings:', err);
    }
  }
}
