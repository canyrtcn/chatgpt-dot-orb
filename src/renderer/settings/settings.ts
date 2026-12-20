import {
  getTranslations,
  type AppLanguage,
  type Translations,
} from '../../shared/i18n';
import type {
  AlwaysOnTopLevel,
  AppSettings,
  DotCommandResult,
  IdleAnimationMode,
} from '../../shared/types';

interface DotSettingsBridge {
  isMac: boolean;
  getSettings: () => Promise<AppSettings>;
  getAppVersion: () => Promise<string>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  pickAvatar: () => Promise<AppSettings>;
  resetAvatar: () => Promise<AppSettings>;
  resetPosition: () => Promise<AppSettings>;
  openDotWindow: () => Promise<void>;
  clearSession: () => Promise<void>;
  checkUpdates: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  diagnoseDom: () => Promise<DotCommandResult>;
  onSettingsUpdated: (callback: (settings: AppSettings) => void) => () => void;
}

declare global {
  interface Window {
    dotSettings: DotSettingsBridge;
  }
}

const saveToast = document.getElementById('save-toast') as HTMLElement;
const languageSelect = document.getElementById('language-select') as HTMLSelectElement;
const orbSizeInput = document.getElementById('orb-size') as HTMLInputElement;
const orbSizeValue = document.getElementById('orb-size-value') as HTMLElement;
const avatarPreview = document.getElementById('avatar-preview') as HTMLElement;
const avatarPreviewImg = document.getElementById('avatar-preview-img') as HTMLImageElement;
const btnPickAvatar = document.getElementById('btn-pick-avatar') as HTMLButtonElement;
const btnResetAvatar = document.getElementById('btn-reset-avatar') as HTMLButtonElement;
const showMiniHudInput = document.getElementById('show-mini-hud') as HTMLInputElement;
const macDynamicIslandRow = document.getElementById('row-mac-dynamic-island') as HTMLElement;
const macDynamicIslandInput = document.getElementById('mac-dynamic-island') as HTMLInputElement;
const idleAnimationSelect = document.getElementById('idle-animation') as HTMLSelectElement;
const alwaysOnTopInput = document.getElementById('always-on-top') as HTMLInputElement;
const topLevelSelect = document.getElementById('top-level') as HTMLSelectElement;
const globalShortcutInput = document.getElementById('global-shortcut') as HTMLInputElement;
const btnSaveShortcut = document.getElementById('btn-save-shortcut') as HTMLButtonElement;
const autoLaunchInput = document.getElementById('auto-launch') as HTMLInputElement;
const preloadEngineInput = document.getElementById('preload-engine') as HTMLInputElement;
const idleSleepSelect = document.getElementById('idle-sleep') as HTMLSelectElement;
const autoCheckUpdatesInput = document.getElementById('auto-check-updates') as HTMLInputElement;
const btnResetPos = document.getElementById('btn-reset-pos') as HTMLButtonElement;
const targetUrlInput = document.getElementById('target-url') as HTMLInputElement;
const btnSaveUrl = document.getElementById('btn-save-url') as HTMLButtonElement;
const btnOpenDot = document.getElementById('btn-open-dot') as HTMLButtonElement;
const btnCheckUpdates = document.getElementById('btn-check-updates') as HTMLButtonElement;
const btnClearSession = document.getElementById('btn-clear-session') as HTMLButtonElement;
const versionLabel = document.getElementById('version-label') as HTMLElement;
const selStartInput = document.getElementById('sel-start') as HTMLInputElement;
const selEndInput = document.getElementById('sel-end') as HTMLInputElement;
const selMuteInput = document.getElementById('sel-mute') as HTMLInputElement;
const selInCallInput = document.getElementById('sel-incall') as HTMLInputElement;
const btnSaveSelectors = document.getElementById('btn-save-selectors') as HTMLButtonElement;
const btnDiagnose = document.getElementById('btn-diagnose') as HTMLButtonElement;
const btnCopyDiagnose = document.getElementById('btn-copy-diagnose') as HTMLButtonElement;
const diagnoseOutput = document.getElementById('diagnose-output') as HTMLPreElement;
const btnGithubProfile = document.getElementById('btn-github-profile') as HTMLButtonElement;
const btnGithubRepo = document.getElementById('btn-github-repo') as HTMLButtonElement;
const btnToggleLicense = document.getElementById('btn-toggle-license') as HTMLButtonElement;
const licenseDrawer = document.getElementById('license-drawer') as HTMLElement;

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let currentLang: AppLanguage = 'en';
let appVersion = '1.0.0';

function tr(): Translations {
  return getTranslations(currentLang);
}

function applyTranslations(lang: AppLanguage): void {
  currentLang = lang;
  const strings = getTranslations(lang);
  document.documentElement.lang = lang;
  document.title = strings.settingsWindowTitle;

  const nodes = document.querySelectorAll<HTMLElement>('[data-i18n]');
  for (const node of nodes) {
    const key = node.dataset.i18n as keyof Translations | undefined;
    if (!key) continue;
    const val = strings[key];
    if (typeof val === 'string') {
      node.textContent = val;
    }
  }
  versionLabel.textContent = strings.settingsVersionLabel(appVersion);
}

function showToast(text?: string): void {
  saveToast.textContent = text ?? tr().settingsSaved;
  saveToast.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    saveToast.classList.remove('visible');
  }, 1800);
}

function toFileUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  return encodeURI(normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`);
}

function populateForm(settings: AppSettings): void {
  applyTranslations(settings.language);
  languageSelect.value = settings.language;

  orbSizeInput.value = String(settings.orbSize);
  orbSizeValue.textContent = `${settings.orbSize} px`;

  if (settings.customAvatarPath) {
    avatarPreviewImg.src = `${toFileUrl(settings.customAvatarPath)}?t=${Date.now()}`;
    avatarPreview.classList.add('has-image');
  } else {
    avatarPreview.classList.remove('has-image');
    avatarPreviewImg.removeAttribute('src');
  }

  showMiniHudInput.checked = settings.showMiniHud;
  macDynamicIslandInput.checked = settings.macDynamicIsland;
  idleAnimationSelect.value = settings.idleAnimationMode;
  alwaysOnTopInput.checked = settings.alwaysOnTop;
  topLevelSelect.value = settings.alwaysOnTopLevel;
  topLevelSelect.disabled = !settings.alwaysOnTop;
  globalShortcutInput.value = settings.globalShortcut;
  autoLaunchInput.checked = settings.autoLaunch;
  preloadEngineInput.checked = settings.preloadEngineOnStartup;
  idleSleepSelect.value = String(settings.idleSleepMinutes);
  autoCheckUpdatesInput.checked = settings.autoCheckUpdates;
  targetUrlInput.value = settings.targetUrl;

  selStartInput.value = settings.customSelectors.startCall;
  selEndInput.value = settings.customSelectors.endCall;
  selMuteInput.value = settings.customSelectors.toggleMute;
  selInCallInput.value = settings.customSelectors.inCallIndicator;
}

async function savePatch(patch: Partial<AppSettings>, toastMsg?: string): Promise<void> {
  const updated = await window.dotSettings.updateSettings(patch);
  populateForm(updated);
  showToast(toastMsg ?? getTranslations(updated.language).settingsSaved);
}

languageSelect.addEventListener('change', () => {
  void savePatch({ language: languageSelect.value as AppLanguage });
});

orbSizeInput.addEventListener('input', () => {
  orbSizeValue.textContent = `${orbSizeInput.value} px`;
});

orbSizeInput.addEventListener('change', () => {
  void savePatch({ orbSize: Number(orbSizeInput.value) });
});

btnPickAvatar.addEventListener('click', async () => {
  const updated = await window.dotSettings.pickAvatar();
  populateForm(updated);
  showToast(tr().settingsToastAvatarUpdated);
});

btnResetAvatar.addEventListener('click', async () => {
  const updated = await window.dotSettings.resetAvatar();
  populateForm(updated);
  showToast(tr().settingsToastDefaultOrb);
});

showMiniHudInput.addEventListener('change', () => {
  void savePatch({ showMiniHud: showMiniHudInput.checked });
});

macDynamicIslandInput.addEventListener('change', () => {
  void savePatch({ macDynamicIsland: macDynamicIslandInput.checked });
});

idleAnimationSelect.addEventListener('change', () => {
  void savePatch({
    idleAnimationMode: idleAnimationSelect.value as IdleAnimationMode,
  });
});

alwaysOnTopInput.addEventListener('change', () => {
  void savePatch({ alwaysOnTop: alwaysOnTopInput.checked });
});

topLevelSelect.addEventListener('change', () => {
  void savePatch({
    alwaysOnTopLevel: topLevelSelect.value as AlwaysOnTopLevel,
  });
});

btnSaveShortcut.addEventListener('click', () => {
  void savePatch(
    { globalShortcut: globalShortcutInput.value.trim() },
    tr().settingsToastShortcutUpdated,
  );
});

autoLaunchInput.addEventListener('change', () => {
  void savePatch({ autoLaunch: autoLaunchInput.checked });
});

preloadEngineInput.addEventListener('change', () => {
  void savePatch({ preloadEngineOnStartup: preloadEngineInput.checked });
});

idleSleepSelect.addEventListener('change', () => {
  void savePatch({ idleSleepMinutes: Number(idleSleepSelect.value) });
});

autoCheckUpdatesInput.addEventListener('change', () => {
  void savePatch({ autoCheckUpdates: autoCheckUpdatesInput.checked });
});

btnResetPos.addEventListener('click', async () => {
  const updated = await window.dotSettings.resetPosition();
  populateForm(updated);
  showToast(tr().settingsToastPositionReset);
});

btnSaveUrl.addEventListener('click', () => {
  void savePatch({ targetUrl: targetUrlInput.value.trim() }, tr().settingsToastUrlSaved);
});

btnOpenDot.addEventListener('click', () => {
  void window.dotSettings.openDotWindow();
});

btnCheckUpdates.addEventListener('click', () => {
  void window.dotSettings.checkUpdates();
});

btnClearSession.addEventListener('click', async () => {
  const confirmed = window.confirm(tr().settingsConfirmClearSession);
  if (!confirmed) return;
  await window.dotSettings.clearSession();
  showToast(tr().settingsToastSessionCleared);
});

btnSaveSelectors.addEventListener('click', () => {
  void savePatch(
    {
      customSelectors: {
        startCall: selStartInput.value.trim(),
        endCall: selEndInput.value.trim(),
        toggleMute: selMuteInput.value.trim(),
        inCallIndicator: selInCallInput.value.trim(),
      },
    },
    tr().settingsToastSelectorsSaved,
  );
});

btnDiagnose.addEventListener('click', async () => {
  diagnoseOutput.hidden = false;
  btnCopyDiagnose.hidden = true;
  diagnoseOutput.textContent = tr().settingsDiagnosing;
  const result = await window.dotSettings.diagnoseDom();
  diagnoseOutput.textContent = JSON.stringify(result, null, 2);
  btnCopyDiagnose.hidden = false;
});

btnCopyDiagnose.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(diagnoseOutput.textContent ?? '');
    showToast(tr().settingsToastDiagnoseCopied);
  } catch {
    // Ignore clipboard failure
  }
});

btnGithubProfile.addEventListener('click', () => {
  void window.dotSettings.openExternal('https://github.com/canyrtcn');
});

btnGithubRepo.addEventListener('click', () => {
  void window.dotSettings.openExternal('https://github.com/canyrtcn/chatgpt-dot-orb');
});

btnToggleLicense.addEventListener('click', () => {
  const nextHidden = !licenseDrawer.hidden;
  licenseDrawer.hidden = nextHidden;
  btnToggleLicense.classList.toggle('is-open', !nextHidden);
});

async function init(): Promise<void> {
  // Strictly show Dynamic Island option on macOS only
  macDynamicIslandRow.hidden = !window.dotSettings.isMac;
  window.dotSettings.onSettingsUpdated(populateForm);
  const [initial, version] = await Promise.all([
    window.dotSettings.getSettings(),
    window.dotSettings.getAppVersion(),
  ]);
  appVersion = version;
  populateForm(initial);
}

void init();
