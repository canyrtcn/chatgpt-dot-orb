import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'release',
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.ico',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.icns',
  '.exe',
  '.dmg',
  '.appimage',
  '.deb',
  '.zip',
  '.7z',
  '.woff',
  '.woff2',
]);

const FORBIDDEN_FILENAMES = [
  /^\.env(\..+)?$/i,
  /^settings\.json$/i,
  /^cookies(\.|$)/i,
  /\.(pem|key|p12|pfx|keystore|jks)$/i,
];

const SECRET_PATTERNS = [
  { name: 'OpenAI API Key', re: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: 'GitHub Token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'GitHub Fine-Grained PAT', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'Google API Key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: 'AWS Access Key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Slack Token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { name: 'Private Key Block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'Bearer Token', re: /\bBearer\s+[A-Za-z0-9._-]{24,}\b/g },
  { name: 'JWT Token', re: /\beyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: 'Windows User Path', re: /[A-Za-z]:\\Users\\[^\\\s"'`]+/gi },
  { name: 'Windows User Path (slash)', re: /[A-Za-z]:\/Users\/[^/\s"'`]+/gi },
  { name: 'macOS User Path', re: /\/Users\/[A-Za-z0-9._-]+\//g },
  { name: 'Linux Home Path', re: /\/home\/[A-Za-z0-9._-]+\//g },
  { name: 'Windows AppData Path', re: /AppData[\\/](?:Roaming|Local)[\\/]/gi },
  {
    name: 'Personal Email Address',
    re: /\b[A-Za-z0-9._%+-]+@(?!example\.com\b|users\.noreply\.github\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
];

// Dynamically check against the local machine's OS username (when not running as generic CI "runner")
const localUser = (() => {
  try {
    const u = os.userInfo().username;
    if (u && u.length >= 4 && !/^(runner|root|admin|user|ubuntu|vscode|codespace)$/i.test(u)) {
      return u;
    }
  } catch {
    // Ignore
  }
  return null;
})();

const findings = [];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(root, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(fullPath);
      continue;
    }

    for (const forbidden of FORBIDDEN_FILENAMES) {
      if (forbidden.test(entry.name)) {
        findings.push({
          file: relPath,
          line: 0,
          rule: 'Forbidden credential/session file',
          sample: entry.name,
        });
      }
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) continue;

    // Skip this scanner script's own regex literal definitions
    if (relPath === 'scripts/privacy-scan.mjs') continue;

    let content;
    try {
      content = fs.readFileSync(fullPath, 'utf8');
    } catch {
      continue;
    }

    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      for (const { name, re } of SECRET_PATTERNS) {
        // Lockfile deprecation metadata contains public package maintainer emails (e.g. npm glob)
        if (relPath === 'package-lock.json' && name === 'Personal Email Address') {
          continue;
        }
        re.lastIndex = 0;
        const match = re.exec(line);
        if (match) {
          findings.push({
            file: relPath,
            line: i + 1,
            rule: name,
            sample: match[0].slice(0, 40),
          });
        }
      }

      if (localUser) {
        const escaped = localUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const userRe = new RegExp(`\\b${escaped}\\b`, 'i');
        if (userRe.test(line)) {
          findings.push({
            file: relPath,
            line: i + 1,
            rule: 'Local OS Username Reference',
            sample: '[redacted local username]',
          });
        }
      }
    }
  }
}

walk(root);

if (findings.length > 0) {
  console.error(`\n[PRIVACY SCAN FAILED] Found ${findings.length} potential leak(s):\n`);
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} [${f.rule}] -> ${f.sample}`);
  }
  process.exit(1);
}

console.log('[PRIVACY SCAN PASSED] Zero secrets, tokens, emails, session files, or local paths detected.');
