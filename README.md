<div align="center">

<img src="assets/media/hero.png" alt="ChatGPT Dot Orb — Desktop Voice Client" width="100%" />

<br />
<br />

[![Release](https://img.shields.io/github/v/release/canyrtcn/chatgpt-dot-orb?style=flat-square&label=Release&labelColor=09090b&color=27272a)](https://github.com/canyrtcn/chatgpt-dot-orb/releases)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-27272a?style=flat-square&labelColor=09090b)](#downloads)
[![Electron](https://img.shields.io/badge/Electron-45-27272a?style=flat-square&labelColor=09090b&logo=electron&logoColor=ffffff)](#architecture)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-27272a?style=flat-square&labelColor=09090b&logo=typescript&logoColor=ffffff)](#development)
[![License](https://img.shields.io/badge/License-MIT-27272a?style=flat-square&labelColor=09090b)](LICENSE)

<p>
  <a href="#overview">Overview</a> &nbsp;&middot;&nbsp;
  <a href="#capabilities">Capabilities</a> &nbsp;&middot;&nbsp;
  <a href="#downloads">Downloads</a> &nbsp;&middot;&nbsp;
  <a href="#localization">Localization</a> &nbsp;&middot;&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;&middot;&nbsp;
  <a href="#security--privacy">Security</a> &nbsp;&middot;&nbsp;
  <a href="#development">Development</a>
</p>

</div>

---

## Overview

**ChatGPT Dot Orb** is a minimal, tray-only desktop client for initiating voice conversations with [ChatGPT Dot](https://chatgpt.com/dots) directly from any workspace.

Instead of switching to a browser tab or keeping a full desktop window open, the application presents a frameless, always-on-top luminous orb over your workspace. A single click—or the global shortcut `Ctrl+Shift+D` (`Cmd+Shift+D` on macOS)—starts or ends an active Dot voice session while preserving your OpenAI account memory, tools, and settings.

---

## Capabilities

| Capability | Description |
| :--- | :--- |
| **Tray-Only Footprint** | Runs exclusively in the system tray (hidden from the Windows taskbar and macOS Dock) with full menu access from both the tray icon and orb context menu. |
| **Frameless Floating Orb** | Hardware-accelerated, transparent vector-rimmed orb representing `IDLE`, `CONNECTING`, `IN_CALL`, `MUTED`, and `AUTH_REQUIRED` states with a seamless continuous plasma angle and ultra-low idle GPU footprint (`< 0.4%` CPU in default gentle mode, `0%` in optional hover-only mode). |
| **Low-Footprint Power Management** | Automatically throttles the hidden Dot session while idle, recycles post-call WebRTC/WebGL memory after calls without losing instant one-click startup, and offers an optional Idle Memory Saver (`5 min` / `15 min`) in Preferences. |
| **Adaptive Voice Reactivity** | Uses a 32-bit floating-point audio meter with automatic ambient noise-floor calibration so normal conversational speech smoothly scales the orb. Active only during unmuted calls (zero idle microphone or CPU usage). |
| **Contextual Mini HUD** | Lazily created only during calls and automatically positioned to the left or right of the orb based on screen bounds; provides a live call timer, microphone mute toggle, chat popover, and hang-up control, then destroys itself on idle to release memory. |
| **macOS Dynamic Island Mode** | Optional macOS-only setting (off by default) that opens active call controls in a top-center notch-aware Dynamic Island above the menu bar, keeping the hardware camera cutout unobstructed. |
| **Precision Drag & Click** | Uses a `5 px` drag threshold across multi-monitor and high-DPI displays and persists the orb's last screen coordinates. |
| **Custom Visual Assets** | Supports custom `.gif`, `.webp`, `.png`, and `.svg` replacements directly from Preferences or the system tray menu. |
| **Resilient DOM Fallback** | If OpenAI updates the ChatGPT Dot web interface, the embedded Dot window surfaces beside the orb automatically; optional custom CSS selector overrides and a live DOM diagnostics inspector are included in Preferences. |
| **GitHub Release Updates** | Checks GitHub Releases for new versions, supporting native in-app updates (Windows NSIS installer and Linux AppImage) and direct release downloads (Windows Portable and macOS). |

---

## Preferences

<div align="center">
  <img src="assets/media/preferences.png" alt="ChatGPT Dot Orb Preferences" width="840" />
</div>

---

## Downloads

Pre-built binaries for Windows, macOS, and Linux are published on the [**GitHub Releases**](https://github.com/canyrtcn/chatgpt-dot-orb/releases) page.

| Platform | Artifacts | Notes |
| :--- | :--- | :--- |
| **Windows** *(x64)* | `ChatGPT Dot Orb Setup *.exe` *(NSIS Installer)*<br>`ChatGPT Dot Orb *.exe` *(Portable)* | NSIS build supports automatic in-app updates via GitHub Releases. |
| **macOS** *(arm64 / x64)* | `ChatGPT Dot Orb-*-arm64.dmg`<br>`ChatGPT Dot Orb-*-x64.dmg` | Grant microphone access in *System Settings → Privacy & Security → Microphone*. |
| **Linux** *(x64)* | `ChatGPT Dot Orb-*.AppImage`<br>`chatgpt-dot-orb_*_amd64.deb` | Run `chmod +x *.AppImage` before launch; AppImage supports automatic updates. |

### First-Run Setup

1. Launch **ChatGPT Dot Orb**; the orb appears near the lower-right corner of the primary display and its icon registers in the system tray.
2. Click the orb once to sign in to your ChatGPT account inside the embedded session window.
3. Once authenticated, the session window hides automatically. Click the orb—or press `Ctrl+Shift+D` (`Cmd+Shift+D` on macOS)—to start or end calls.

---

## Localization

Switch the interface language at any time via **System Tray → Language** or **Preferences**. The selection persists across restarts and defaults to **English**.

| Language | Native Name | Locale Code |
| :--- | :--- | :--- |
| **English** *(Default)* | English | `en` |
| **Turkish** | Türkçe | `tr` |
| **Chinese (Simplified)** | 中文 (简体) | `zh` |
| **Spanish** | Español | `es` |
| **French** | Français | `fr` |

---

## Architecture

```text
+-----------------------------------------------------------------------+
|                       MAIN PROCESS (Electron)                         |
|  - Tray-only controller & 5-language localization                     |
|  - Call state machine (IDLE | CONNECTING | IN_CALL | AUTH_REQUIRED)   |
|  - Global shortcut, persistent store, lazy-loaded GitHub updater      |
+-----------+---------------------------+-------------------------------+
            | IPC                       | IPC (Lazy during call)        | Isolated Preload
            v                           v                               v
+-----------------------+   +-----------------------+   +-------------------------------+
| FLOATING ORB WINDOW   |   | MINI HUD WINDOW       |   | DOT ENGINE WINDOW (Hidden)    |
| - Fixed 116 x 116     |   | - Fixed 262 x 80      |   | - https://chatgpt.com/dots    |
| - Transparent / Top   |   | - Auto-dock L / R     |   | - Persistent Chromium session |
| - 5 px Drag vs Click  |   | - Timer, Mute, Chat,  |   | - backgroundThrottling: false |
| - 32-bit Float Meter  |   |   End Call            |   | - Resilient DOM bridge        |
+-----------------------+   +-----------------------+   +-------------------------------+
```

### Repository Layout

```text
.
├── .github/workflows/   # Automated multi-OS build, verification, and release pipeline
├── assets/              # Application icons, tray assets, and documentation media
├── scripts/             # esbuild bundler, icon generator, and privacy scanner
└── src/
    ├── main/            # Electron main process, windows, Dot engine, store, updater
    ├── preload/         # Sandboxed IPC and DOM bridges
    ├── renderer/        # Orb, Mini HUD, and Preferences interfaces
    └── shared/          # Localization, DOM matchers, URL policy, semver, shared types
```

---

## Security & Privacy

- **Local Session Isolation:** Authentication cookies and storage remain exclusively inside your OS user profile (`persist:chatgpt-dot`) and are never transmitted to any third-party service.
- **Zero Telemetry:** No analytics, crash trackers, or third-party beacons. Network traffic is restricted to `chatgpt.com` / OpenAI authentication endpoints and optional GitHub Release checks (`api.github.com`, toggleable in Preferences).
- **Hardened Electron Windows:** All windows run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. Microphone permissions are restricted strictly to trusted `chatgpt.com` / `openai.com` origins and the local orb voice meter during active calls.
- **Automated Secret & Path Auditing:** Every release pipeline runs `npm run privacy:scan` to verify that no credentials, tokens, private keys, or local machine paths are committed to the repository.

---

## Development

**Requirements:** Node.js `>= 20` and npm.

```bash
# Install dependencies
npm install

# Generate application and system tray icons
npm run generate:icons

# Run secret and personal-data scan
npm run privacy:scan

# Typecheck and compile bundles
npm run typecheck
npm run build

# Start in development mode
npm run dev
```

### Local Packaging

```bash
npm run dist:win           # Windows NSIS Installer + Portable (.exe)
npm run dist:win-portable  # Windows Portable (.exe, unsigned local build)
npm run dist:mac           # macOS .dmg + .zip (arm64 & x64)
npm run dist:linux         # Linux .AppImage + .deb (x64)
```

---

## Disclaimer

This is an independent, open-source desktop client and is not affiliated with, endorsed by, or sponsored by OpenAI. "ChatGPT" and "OpenAI" are trademarks of OpenAI, Inc.

## License

Copyright (c) 2026 [canyrtcn](https://github.com/canyrtcn). Released under the [MIT License](LICENSE).
