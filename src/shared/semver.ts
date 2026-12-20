export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
  };
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const next = parseSemver(candidate);
  const curr = parseSemver(current);
  if (!next || !curr) return false;

  if (next.major !== curr.major) return next.major > curr.major;
  if (next.minor !== curr.minor) return next.minor > curr.minor;
  if (next.patch !== curr.patch) return next.patch > curr.patch;

  // Stable release is newer than a prerelease of the same version
  if (!next.prerelease && curr.prerelease) return true;
  return false;
}

export interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}

export function pickPlatformAssetUrl(
  assets: ReleaseAsset[],
  platform: NodeJS.Platform,
  arch: string,
  preferPortableWin = false,
): string | null {
  const lower = assets.map((a) => ({
    name: a.name.toLowerCase(),
    url: a.browser_download_url,
  }));

  if (platform === 'win32') {
    const portable = lower.find((a) => a.name.endsWith('.exe') && !a.name.includes('setup'));
    const setup = lower.find((a) => a.name.endsWith('.exe') && a.name.includes('setup'));
    if (preferPortableWin) {
      return portable?.url ?? setup?.url ?? null;
    }
    return setup?.url ?? portable?.url ?? null;
  }

  if (platform === 'darwin') {
    const archHint = arch === 'arm64' ? 'arm64' : 'x64';
    const exactDmg = lower.find((a) => a.name.endsWith('.dmg') && a.name.includes(archHint));
    const anyDmg = lower.find((a) => a.name.endsWith('.dmg'));
    const anyZip = lower.find((a) => a.name.endsWith('.zip') && a.name.includes('mac'));
    return exactDmg?.url ?? anyDmg?.url ?? anyZip?.url ?? null;
  }

  if (platform === 'linux') {
    const appImage = lower.find((a) => a.name.endsWith('.appimage'));
    const deb = lower.find((a) => a.name.endsWith('.deb'));
    return appImage?.url ?? deb?.url ?? null;
  }

  return null;
}
