import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dot-orb-tests-'));

function loadTsModule(relPath) {
  const outFile = path.join(
    tmpDir,
    `${path.basename(relPath, '.ts')}-${Math.random().toString(36).slice(2)}.mjs`,
  );
  esbuild.buildSync({
    entryPoints: [path.join(root, relPath)],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
  });
  return import(pathToFileURL(outFile).href);
}

const geometry = await loadTsModule('src/main/geometry.ts');
const urlRules = await loadTsModule('src/shared/url-rules.ts');
const domMatching = await loadTsModule('src/shared/dom-matching.ts');
const i18n = await loadTsModule('src/shared/i18n.ts');
const semver = await loadTsModule('src/shared/semver.ts');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Mini HUD window docks to the left when orb sits on the right half without overlapping orb', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  const orbX = 1780;
  const orbY = 900;

  const { bounds, hudSide } = geometry.computeHudWindowBounds({
    orbX,
    orbY,
    workArea,
  });
  assert.equal(hudSide, 'left');
  assert.equal(bounds.width, geometry.HUD_WINDOW_WIDTH);
  assert.equal(bounds.height, geometry.HUD_WINDOW_HEIGHT);
  assert.equal(bounds.x + bounds.width + geometry.HUD_GAP, orbX);
  assert.equal(
    bounds.y,
    Math.round(orbY + (geometry.ORB_WINDOW_SIZE - geometry.HUD_WINDOW_HEIGHT) / 2),
  );
});

test('Mini HUD window docks to the right when orb sits on the left half and stays on screen', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  const orbX = 24;
  const orbY = 200;

  const { bounds, hudSide } = geometry.computeHudWindowBounds({
    orbX,
    orbY,
    workArea,
  });
  assert.equal(hudSide, 'right');
  assert.equal(bounds.x, orbX + geometry.ORB_WINDOW_SIZE + geometry.HUD_GAP);
  assert.ok(bounds.x + bounds.width <= workArea.x + workArea.width);
});

test('Dot popover stays fully inside workArea bounds regardless of orb corner', () => {
  const workArea = { x: 0, y: 0, width: 1366, height: 728 };
  const bounds = geometry.computeDotPopoverBounds({
    orbAnchorX: 1260,
    orbAnchorY: 620,
    popoverWidth: 960,
    popoverHeight: 720,
    workArea,
  });
  assert.ok(bounds.x >= workArea.x);
  assert.ok(bounds.y >= workArea.y);
  assert.ok(bounds.x + bounds.width <= workArea.x + workArea.width);
  assert.ok(bounds.y + bounds.height <= workArea.y + workArea.height);
});

test('URL rules strip Electron token cleanly and guard trusted origins & OAuth popups', () => {
  const rawUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) chatgpt-dot-orb/1.0.0 Chrome/134.0.6998.88 Electron/35.7.5 Safari/537.36';
  const cleanUa = urlRules.buildCleanDesktopUserAgent(rawUa, 'chatgpt-dot-orb');
  assert.ok(!cleanUa.includes('Electron/'));
  assert.ok(!cleanUa.includes('chatgpt-dot-orb/'));
  assert.ok(cleanUa.includes('Chrome/134.0.6998.88'));

  assert.equal(urlRules.isTrustedChatGptOrigin('https://chatgpt.com/dots'), true);
  assert.equal(urlRules.isTrustedChatGptOrigin('https://auth.openai.com/login'), true);
  assert.equal(urlRules.isTrustedChatGptOrigin('https://chatgpt.com.evil.example/dots'), false);

  assert.equal(urlRules.isAuthPopupUrl('https://accounts.google.com/o/oauth2/v2/auth'), true);
  assert.equal(urlRules.isAuthPopupUrl('about:blank'), true);
  assert.equal(urlRules.isAuthPopupUrl('https://en.wikipedia.org/wiki/Electron'), false);

  assert.equal(urlRules.isAuthUrl('https://auth.openai.com/log-in'), true);
  assert.equal(urlRules.isAuthUrl('https://chatgpt.com/dots'), false);
  assert.equal(urlRules.isVerificationUrl('https://challenges.cloudflare.com/turnstile'), true);
});

test('DOM button scoring prefers voice/call triggers and rejects dictation & search noise', () => {
  const voiceBtn = {
    ariaLabel: 'Start voice mode',
    title: '',
    testId: 'composer-speech-button',
    text: '',
    disabled: false,
    hasPhoneOrWaveIcon: true,
  };
  const turkishCallBtn = {
    ariaLabel: 'Sesli arama başlat',
    title: '',
    testId: '',
    text: '',
    disabled: false,
    hasPhoneOrWaveIcon: true,
  };
  const dictationBtn = {
    ariaLabel: 'Dictate button',
    title: 'Dictate',
    testId: 'composer-dictate-button',
    text: '',
    disabled: false,
  };
  const turkishSearchBtn = {
    ariaLabel: 'Ara',
    title: 'Sohbetlerde ara',
    testId: 'sidebar-search',
    text: 'Ara',
    disabled: false,
    inSidebar: true,
    inSearchRegion: true,
  };

  assert.ok(domMatching.scoreStartCallButton(voiceBtn) >= 150);
  assert.ok(domMatching.scoreStartCallButton(turkishCallBtn) >= 90);
  assert.equal(domMatching.scoreStartCallButton(dictationBtn), -1);
  assert.equal(domMatching.scoreStartCallButton(turkishSearchBtn), -1);
});

test('DOM button scoring identifies end-call & mute states across English and Turkish', () => {
  const endCallBtn = {
    ariaLabel: 'Aramayı sonlandır',
    title: '',
    testId: '',
    text: '',
    disabled: false,
    isRedDestructive: true,
  };
  assert.ok(domMatching.scoreEndCallButton(endCallBtn) >= 100);

  const unmuteBtn = {
    ariaLabel: 'Sesi aç',
    title: '',
    testId: 'voice-mute-button',
    text: '',
    disabled: false,
    ariaPressed: 'true',
  };
  assert.ok(domMatching.scoreMuteButton(unmuteBtn) >= 100);
  assert.equal(domMatching.inferMutedState(unmuteBtn), true);

  const activeMicBtn = {
    ariaLabel: 'Mute microphone',
    title: '',
    testId: 'voice-mute-button',
    text: '',
    disabled: false,
    ariaPressed: 'false',
  };
  assert.equal(domMatching.inferMutedState(activeMicBtn), false);

  // Critical regression guard: composer "Send" button must NEVER match End Call ("S" + "end")
  const sendBtn = {
    ariaLabel: 'Send prompt',
    title: 'Send message',
    testId: 'send-button',
    text: 'Send',
    disabled: false,
  };
  assert.equal(domMatching.scoreEndCallButton(sendBtn), -1);
});

test('determineInCall detects remote Dot hang-up even when stale audio tags linger', () => {
  // Active call with End Call button
  assert.equal(
    domMatching.determineInCall({
      authRequired: false,
      verificationRequired: false,
      customInCall: false,
      hasEndCallButton: true,
      hasMuteButton: true,
      hasStartCallButton: false,
      hasActiveCallMedia: true,
    }),
    true,
  );

  // Dot hangs up remotely: End/Mute buttons gone, Start Call button is back, stale audio tag remains
  assert.equal(
    domMatching.determineInCall({
      authRequired: false,
      verificationRequired: false,
      customInCall: false,
      hasEndCallButton: false,
      hasMuteButton: false,
      hasStartCallButton: true,
      hasActiveCallMedia: true,
    }),
    false,
  );

  // Dot hangs up remotely while a post-call overlay still shows an End/Close button:
  // closed WebRTC / stopped mic track (remoteEnded=true, live counts=0) overrides leftover DOM controls.
  assert.equal(
    domMatching.determineInCall({
      authRequired: false,
      verificationRequired: false,
      customInCall: false,
      hasEndCallButton: true,
      hasMuteButton: true,
      hasStartCallButton: false,
      hasActiveCallMedia: true,
      rtcLiveCount: 0,
      micLiveCount: 0,
      remoteEnded: true,
    }),
    false,
  );

  // Live WebRTC peer connection + mic track keeps IN_CALL true when idle start button is absent
  assert.equal(
    domMatching.determineInCall({
      authRequired: false,
      verificationRequired: false,
      customInCall: false,
      hasEndCallButton: false,
      hasMuteButton: false,
      hasStartCallButton: false,
      hasActiveCallMedia: false,
      rtcLiveCount: 1,
      micLiveCount: 1,
      remoteEnded: false,
    }),
    true,
  );

  // Idle DOM (Start Call returned, End/Mute gone) overrides a pooled/idle RTCPeerConnection
  assert.equal(
    domMatching.determineInCall({
      authRequired: false,
      verificationRequired: false,
      customInCall: false,
      hasEndCallButton: false,
      hasMuteButton: false,
      hasStartCallButton: true,
      hasActiveCallMedia: false,
      rtcLiveCount: 1,
      micLiveCount: 1,
      remoteEnded: false,
    }),
    false,
  );
});

test('i18n defaults to English and provides complete translations for all 5 languages', () => {
  assert.equal(i18n.DEFAULT_LANGUAGE, 'en');
  assert.equal(i18n.SUPPORTED_LANGUAGES.length, 5);
  for (const code of ['en', 'tr', 'zh', 'es', 'fr']) {
    assert.equal(i18n.isSupportedLanguage(code), true);
    const tr = i18n.getTranslations(code);
    assert.ok(tr.menuStartCall.length > 0);
    assert.ok(tr.menuLanguage.length > 0);
    assert.ok(tr.updateUpToDateMessage('1.0.0').includes('1.0.0'));
  }
  assert.equal(i18n.isSupportedLanguage('de'), false);
});

test('semver comparison and platform release asset picker work across Win/macOS/Linux', () => {
  assert.equal(semver.isNewerVersion('v1.1.0', '1.0.0'), true);
  assert.equal(semver.isNewerVersion('1.0.1', '1.0.0'), true);
  assert.equal(semver.isNewerVersion('1.0.0', '1.0.0'), false);
  assert.equal(semver.isNewerVersion('0.9.9', '1.0.0'), false);

  const assets = [
    { name: 'ChatGPT-Dot-Orb-Setup-1.1.0.exe', browser_download_url: 'https://example.com/setup.exe' },
    { name: 'ChatGPT-Dot-Orb-1.1.0.exe', browser_download_url: 'https://example.com/portable.exe' },
    { name: 'ChatGPT-Dot-Orb-1.1.0-arm64.dmg', browser_download_url: 'https://example.com/mac-arm64.dmg' },
    { name: 'ChatGPT-Dot-Orb-1.1.0.AppImage', browser_download_url: 'https://example.com/linux.AppImage' },
  ];
  assert.equal(semver.pickPlatformAssetUrl(assets, 'win32', 'x64', true), 'https://example.com/portable.exe');
  assert.equal(semver.pickPlatformAssetUrl(assets, 'win32', 'x64', false), 'https://example.com/setup.exe');
  assert.equal(semver.pickPlatformAssetUrl(assets, 'darwin', 'arm64'), 'https://example.com/mac-arm64.dmg');
  assert.equal(semver.pickPlatformAssetUrl(assets, 'linux', 'x64'), 'https://example.com/linux.AppImage');
});
