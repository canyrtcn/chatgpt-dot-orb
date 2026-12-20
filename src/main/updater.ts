import { app, dialog, net, shell } from 'electron';
import type { AppUpdater } from 'electron-updater';
import { getTranslations, type AppLanguage } from '../shared/i18n';
import {
  isNewerVersion,
  pickPlatformAssetUrl,
  type ReleaseAsset,
} from '../shared/semver';
import { GITHUB_REPO } from '../shared/types';

interface GitHubLatestRelease {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: ReleaseAsset[];
}

export class AppUpdaterManager {
  private checking = false;
  private nativeUpdaterWired = false;
  private cachedAutoUpdater: AppUpdater | null = null;

  constructor(private getLanguage: () => AppLanguage) {}

  private getAutoUpdater(): AppUpdater {
    if (!this.cachedAutoUpdater) {
      // Lazy-load electron-updater only when actually checking for updates so cold startup stays fast
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('electron-updater') as { autoUpdater: AppUpdater };
      this.cachedAutoUpdater = mod.autoUpdater;
    }
    return this.cachedAutoUpdater;
  }

  private canUseNativeAutoUpdater(): boolean {
    if (!app.isPackaged) return false;
    // Windows portable builds cannot be in-place replaced by NSIS autoUpdater
    if (process.platform === 'win32' && process.env.PORTABLE_EXECUTABLE_DIR) {
      return false;
    }
    // macOS Squirrel requires Apple Developer code signing; use direct GitHub Release flow if unsigned
    if (process.platform === 'darwin') {
      return false;
    }
    if (process.platform === 'linux' && !process.env.APPIMAGE) {
      return false;
    }
    return true;
  }

  private wireNativeAutoUpdater(): AppUpdater {
    const autoUpdater = this.getAutoUpdater();
    if (this.nativeUpdaterWired) return autoUpdater;
    this.nativeUpdaterWired = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-downloaded', async (info) => {
      const t = getTranslations(this.getLanguage());
      const res = await dialog.showMessageBox({
        type: 'info',
        title: t.updateDownloadedTitle,
        message: t.updateDownloadedMessage(info.version),
        buttons: [t.updateBtnRestartNow, t.updateBtnLater],
        defaultId: 0,
        cancelId: 1,
      });
      if (res.response === 0) {
        autoUpdater.quitAndInstall(false, true);
      }
    });
    return autoUpdater;
  }

  async checkForUpdates(interactive: boolean): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    const t = getTranslations(this.getLanguage());

    try {
      if (this.canUseNativeAutoUpdater()) {
        const autoUpdater = this.wireNativeAutoUpdater();
        const result = await autoUpdater.checkForUpdates();
        const latestVersion = result?.updateInfo?.version;
        const currentVersion = app.getVersion();

        if (latestVersion && isNewerVersion(latestVersion, currentVersion)) {
          const choice = await dialog.showMessageBox({
            type: 'info',
            title: t.updateAvailableTitle,
            message: t.updateAvailableMessage(latestVersion, currentVersion),
            buttons: [t.updateBtnInstall, t.updateBtnLater],
            defaultId: 0,
            cancelId: 1,
          });
          if (choice.response === 0) {
            await autoUpdater.downloadUpdate();
          }
          return;
        }

        if (interactive) {
          await dialog.showMessageBox({
            type: 'info',
            title: t.updateUpToDateTitle,
            message: t.updateUpToDateMessage(currentVersion),
          });
        }
        return;
      }

      // Cross-platform GitHub Releases API check (Windows Portable, macOS DMG, Linux, dev)
      await this.checkViaGitHubApi(interactive);
    } catch (err) {
      if (interactive) {
        const reason = err instanceof Error ? err.message : String(err);
        await dialog.showMessageBox({
          type: 'warning',
          title: t.updateErrorTitle,
          message: t.updateErrorMessage(reason),
        });
      }
    } finally {
      this.checking = false;
    }
  }

  private async checkViaGitHubApi(interactive: boolean): Promise<void> {
    const t = getTranslations(this.getLanguage());
    const apiUrl = `https://api.github.com/repos/${GITHUB_REPO.owner}/${GITHUB_REPO.repo}/releases/latest`;
    const response = await net.fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `${GITHUB_REPO.repo}/${app.getVersion()}`,
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        if (interactive) {
          await dialog.showMessageBox({
            type: 'info',
            title: t.updateUpToDateTitle,
            message: t.updateUpToDateMessage(app.getVersion()),
          });
        }
        return;
      }
      throw new Error(`HTTP ${response.status}`);
    }

    const release = (await response.json()) as GitHubLatestRelease;
    const latestTag = (release.tag_name ?? '').trim();
    const latestClean = latestTag.replace(/^v/i, '');
    const currentVersion = app.getVersion();

    if (latestClean && isNewerVersion(latestClean, currentVersion)) {
      const preferPortableWin = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
      const assetUrl = pickPlatformAssetUrl(
        release.assets ?? [],
        process.platform,
        process.arch,
        preferPortableWin,
      );
      const targetUrl =
        assetUrl ??
        release.html_url ??
        `https://github.com/${GITHUB_REPO.owner}/${GITHUB_REPO.repo}/releases/latest`;

      const choice = await dialog.showMessageBox({
        type: 'info',
        title: t.updateAvailableTitle,
        message: t.updateAvailableMessage(latestClean, currentVersion),
        detail: release.body ? release.body.slice(0, 600) : undefined,
        buttons: [t.updateBtnOpenRelease, t.updateBtnLater],
        defaultId: 0,
        cancelId: 1,
      });
      if (choice.response === 0) {
        await shell.openExternal(targetUrl);
      }
      return;
    }

    if (interactive) {
      await dialog.showMessageBox({
        type: 'info',
        title: t.updateUpToDateTitle,
        message: t.updateUpToDateMessage(currentVersion),
      });
    }
  }
}
