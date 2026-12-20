import path from 'node:path';
import { BrowserWindow } from 'electron';
import { getTranslations, type AppLanguage } from '../shared/i18n';
import { type AppSettings, IPC_CHANNELS } from '../shared/types';

export class SettingsWindowManager {
  private win: BrowserWindow | null = null;

  constructor(
    private getAssetPath: (file: string) => string,
    private getLanguage: () => AppLanguage,
  ) {}

  open(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.setSkipTaskbar(true);
      this.win.show();
      this.win.focus();
      return;
    }

    const t = getTranslations(this.getLanguage());
    const win = new BrowserWindow({
      width: 560,
      height: 720,
      minWidth: 480,
      minHeight: 560,
      skipTaskbar: true,
      title: t.settingsWindowTitle,
      icon: this.getAssetPath('icon.png'),
      autoHideMenuBar: true,
      backgroundColor: '#0e111a',
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/settings-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    win.setSkipTaskbar(true);

    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.setSkipTaskbar(true);
        win.show();
        win.focus();
      }
    });

    win.on('closed', () => {
      this.win = null;
    });

    void win.loadFile(path.join(__dirname, '../renderer/settings/index.html'));
    this.win = win;
  }

  broadcastSettings(settings: AppSettings): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.setTitle(getTranslations(settings.language).settingsWindowTitle);
    this.win.webContents.send(IPC_CHANNELS.SETTINGS_UPDATED_EVENT, settings);
  }

  close(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.close();
    }
  }
}
