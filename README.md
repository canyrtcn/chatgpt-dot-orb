<div align="center">

# ChatGPT Dot Orb

**A lightweight, tray-only, always-on-top floating desktop orb for instant one-click voice calls with [ChatGPT Dot](https://chatgpt.com/dots).**

[![Release](https://img.shields.io/github/v/release/canyrtcn/chatgpt-dot-orb?style=flat-square&color=6366f1)](https://github.com/canyrtcn/chatgpt-dot-orb/releases)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-22d3ee?style=flat-square)](#installation)
[![Languages](https://img.shields.io/badge/languages-EN%20%7C%20TR%20%7C%20%E4%B8%AD%E6%96%87%20%7C%20ES%20%7C%20FR-34d399?style=flat-square)](#multi-language-support)
[![License: MIT](https://img.shields.io/badge/license-MIT-a855f7?style=flat-square)](LICENSE)

<br />

![ChatGPT Dot Orb Showcase](docs/images/hero-orb-hud.png)

</div>

---

## Why ChatGPT Dot Orb?

Keeping a full browser tab or heavyweight desktop client open just to start a quick voice conversation with **ChatGPT Dot** adds clutter and friction. **ChatGPT Dot Orb** lives quietly in your system tray as a sleek, frameless, always-on-top luminous orb on your desktop:

- **One click (or global shortcut `Ctrl/Cmd + Shift + D`)** starts a real voice call with your personal ChatGPT Dot—preserving your memory, cloud tools, and connected integrations.
- **Zero taskbar clutter:** Runs exclusively in the system tray (and hidden from the macOS Dock), keeping your taskbar clean.
- **Voice-reactive presence:** While in a call, the orb smoothly pulses with your microphone volume and radiates acoustic rings when Dot speaks, while a compact glassmorphic **Mini HUD** gives you a live timer, mute toggle, chat popover, and one-click hang-up.

---

## Key Features

- **Frameless Floating Orb:** Transparent, borderless, GPU-efficient luminous sphere with precision anti-aliased vector rings (`IDLE`, `CONNECTING`, `IN_CALL`, `MUTED`, `AUTH_REQUIRED`).
- **Voice-Reactive Scaling:** Gently breathes and expands in sync with your speech during active calls (microphone meter runs only while unmuted in a call—zero idle mic, CPU, or RAM overhead).
- **Contextual Mini HUD:** Lazily created only during calls and automatically docked to the left or right of the orb depending on screen edge; destroyed when idle to keep RAM low.
- **Smart Drag vs. Click:** Custom `5px` threshold separates dragging from clicking cleanly across multi-monitor setups and high-DPI displays, remembering your last position.
- **Custom Animated Icons:** Replace the built-in orb with your own `.gif`, `.webp`, `.png`, or `.svg` via the Tray menu or Settings.
- **Remote Hang-Up Detection:** Combines WebRTC (`RTCPeerConnection`), remote audio track, local microphone track, and DOM state observers so when Dot ends a call on its own, the HUD and orb automatically return to `IDLE`.
- **Resilient Fallback & Live Diagnostics:** If OpenAI changes its web UI and a call button cannot be clicked automatically, the Dot window opens smoothly next to the orb; optional custom CSS selector overrides and a live DOM scanner are built into Settings.
- **Tray-Only Design:** Hidden from the Windows taskbar and macOS Dock; full control lives in the system tray and orb right-click menu.
- **Built-in GitHub Updates:** Automatically checks GitHub Releases for new versions (with native installer updates on Windows NSIS / Linux AppImage and direct release downloads for Windows Portable & macOS).

---

## Multi-Language Support

Switch languages anytime from the **System Tray → Language** menu or inside **Settings** (saved persistently; defaults to **English**):

| Language | Native Name | Code |
| :--- | :--- | :--- |
| **English** *(Default)* | English | `en` |
| **Turkish** | Türkçe | `tr` |
| **Chinese (Simplified)** | 中文 (简体) | `zh` |
| **Spanish** | Español | `es` |
| **French** | Français | `fr` |

---

## Settings Preview

<div align="center">
  <img src="docs/images/settings-preview.png" alt="ChatGPT Dot Orb Settings" width="460" />
</div>

---

## Installation

Download the latest build for your operating system from the [**Releases**](https://github.com/canyrtcn/chatgpt-dot-orb/releases) page:

| Platform | Download Format | Notes |
| :--- | :--- | :--- |
| **Windows** | `ChatGPT Dot Orb Setup *.exe` *(Installer)* or `ChatGPT Dot Orb *.exe` *(Portable)* | Supports automatic in-app updates via NSIS installer |
| **macOS** | `ChatGPT Dot Orb-*-arm64.dmg` *(Apple Silicon)* or `*-x64.dmg` *(Intel)* | Grant Microphone permission in *System Settings → Privacy & Security* |
| **Linux** | `ChatGPT Dot Orb-*.AppImage` or `*.deb` | `chmod +x *.AppImage` to run; supports AppImage auto-updates |

### First Launch
1. Launch **ChatGPT Dot Orb** — the floating orb appears in the bottom-right corner and its icon sits in your system tray.
2. Click the orb once to sign in to your OpenAI / ChatGPT account inside the embedded desktop window.
3. After signing in, the window hides automatically. From then on, a single click (or `Ctrl+Shift+D` / `Cmd+Shift+D`) starts or ends a voice call with Dot.

---

## Privacy & Security

- **Local-only session storage:** Your OpenAI login session stays strictly inside your OS user profile (`persist:chatgpt-dot` Chromium partition) on your own machine—never transmitted to any third-party server.
- **No telemetry or analytics:** ChatGPT Dot Orb makes zero tracking requests. The only network connections are to `chatgpt.com` / OpenAI auth endpoints (for Dot itself) and `api.github.com` (optional release update checks, toggleable in Settings).
- **Sandboxed Electron architecture:** All renderer and preload windows run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. Microphone permissions are auto-granted strictly to trusted `chatgpt.com` / `openai.com` origins and the local orb audio-level meter during active calls.
- **Automated leak protection:** Every build and CI run executes `npm run privacy:scan` to guarantee zero API keys, tokens, credentials, session files, or local file paths can enter the repository.

---

## Architecture Overview

```text
+-------------------------------------------------------------------+
|                     MAIN PROCESS (Electron)                       |
|  - Tray-only controller & 5-language i18n                         |
|  - State machine (IDLE | CONNECTING | IN_CALL | AUTH_REQUIRED)    |
|  - Global shortcut, persistent settings, GitHub auto-updater      |
+-----------+---------------------------+---------------------------+
            | IPC                       | IPC (Lazy during call)    | Isolated Preload + WebRTC Hook
            v                           v                           v
+-----------------------+   +-----------------------+   +-------------------------------+
| FLOATING ORB WINDOW   |   | MINI HUD WINDOW       |   | DOT ENGINE WINDOW (Hidden)    |
| - Fixed 116x116       |   | - Fixed 262x80        |   | - https://chatgpt.com/dots    |
| - Transparent/Always  |   | - Auto-dock L/R       |   | - Persistent session partition|
| - Drag vs Click (5px) |   | - Timer, Mute, Chat,  |   | - backgroundThrottling: false |
| - Voice-reactive orb  |   |   End Call            |   | - DOM & WebRTC hang-up detect |
+-----------------------+   +-----------------------+   +-------------------------------+
```

---

## Development

**Prerequisites:** Node.js `>= 20` and npm.

```bash
# Install dependencies
npm install

# Generate app & tray icons
npm run generate:icons

# Run privacy & secret leak scan
npm run privacy:scan

# Typecheck, compile, and run unit tests
npm run typecheck
npm run build
npm test

# Launch in development mode
npm run dev

# Run automated desktop smoke test
npx electron . --smoke-test
```

### Packaging Locally

```bash
npm run dist:win           # Windows NSIS installer + Portable .exe
npm run dist:win-portable  # Windows Portable .exe (unsigned local build)
npm run dist:mac           # macOS .dmg + .zip (arm64 & x64)
npm run dist:linux         # Linux .AppImage + .deb
```

---

## Disclaimer

This is an independent, community-built open-source desktop wrapper and is not affiliated with, endorsed by, or sponsored by OpenAI. "ChatGPT" and "OpenAI" are trademarks of OpenAI, Inc.

## License

Released under the [MIT License](LICENSE).
