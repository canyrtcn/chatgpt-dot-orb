const CHATGPT_TRUSTED_HOSTS = new Set([
  'chatgpt.com',
  'www.chatgpt.com',
  'chat.openai.com',
  'auth.openai.com',
  'auth0.openai.com',
  'openai.com',
  'platform.openai.com',
]);

const AUTH_POPUP_HOSTS = new Set([
  'chatgpt.com',
  'www.chatgpt.com',
  'chat.openai.com',
  'auth.openai.com',
  'auth0.openai.com',
  'openai.com',
  'accounts.google.com',
  'accounts.youtube.com',
  'login.microsoftonline.com',
  'login.live.com',
  'account.live.com',
  'appleid.apple.com',
  'idmsa.apple.com',
  'challenges.cloudflare.com',
]);

export function parseHost(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isTrustedChatGptOrigin(rawUrl: string): boolean {
  const host = parseHost(rawUrl);
  if (!host) return false;
  if (CHATGPT_TRUSTED_HOSTS.has(host)) return true;
  return host.endsWith('.chatgpt.com') || host.endsWith('.openai.com');
}

export function isAuthPopupUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (AUTH_POPUP_HOSTS.has(host)) return true;
    if (
      host.endsWith('.openai.com') ||
      host.endsWith('.chatgpt.com') ||
      host.endsWith('.auth0.com') ||
      host.endsWith('.microsoftonline.com') ||
      host.endsWith('.google.com')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (
      host.includes('auth.openai.com') ||
      host.includes('auth0.openai.com') ||
      host === 'accounts.google.com' ||
      host === 'login.microsoftonline.com' ||
      host === 'appleid.apple.com'
    ) {
      return true;
    }
    if (
      (host === 'chatgpt.com' || host.endsWith('.chatgpt.com')) &&
      (path.startsWith('/auth') || path === '/login' || path.startsWith('/u/login'))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isVerificationUrl(rawUrl: string): boolean {
  const host = parseHost(rawUrl);
  if (!host) return false;
  return host === 'challenges.cloudflare.com' || host.endsWith('.cloudflare.com');
}

/**
 * Strips Electron and custom app tokens from Chromium's default User-Agent
 * so OpenAI and OAuth providers recognize a standard desktop Chrome browser.
 */
export function buildCleanDesktopUserAgent(defaultUa: string, appName?: string): string {
  let cleaned = defaultUa
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*chatgpt-dot-orb\/[^\s]+/gi, '');

  if (appName) {
    const escaped = appName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`\\s*${escaped}\\/[^\\s]+`, 'gi'), '');
  }

  return cleaned.replace(/\s{2,}/g, ' ').trim();
}
