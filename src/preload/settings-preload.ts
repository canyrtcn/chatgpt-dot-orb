import { contextBridge, ipcRenderer } from 'electron';
import {
  type AppSettings,
  type DotCommandResult,
  IPC_CHANNELS,
} from '../shared/types';

const settingsApi = {
  isMac: process.platform === 'darwin',
  getSettings: (): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  getAppVersion: (): Promise<string> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET_VERSION),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
  pickAvatar: (): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_PICK_AVATAR),
  resetAvatar: (): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_RESET_AVATAR),
  resetPosition: (): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_RESET_POSITION),
  openDotWindow: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_OPEN_DOT_WINDOW),
  clearSession: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_CLEAR_SESSION),
  checkUpdates: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_CHECK_UPDATES),
  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_OPEN_EXTERNAL, url),
  diagnoseDom: (): Promise<DotCommandResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_DIAGNOSE_DOM),
  onSettingsUpdated: (callback: (settings: AppSettings) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings) => {
      callback(settings);
    };
    ipcRenderer.on(IPC_CHANNELS.SETTINGS_UPDATED_EVENT, listener);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.SETTINGS_UPDATED_EVENT, listener);
    };
  },
};

contextBridge.exposeInMainWorld('dotSettings', settingsApi);
