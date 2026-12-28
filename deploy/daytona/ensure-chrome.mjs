#!/usr/bin/env node
/**
 * Ensure a Chrome binary for the Daytona outreach supervisor.
 *
 * Default: Playwright Chromium.
 * --stable: Google Chrome Stable (preferred for human LinkedIn login).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const withDeps = args.has('--with-deps');
const stable = args.has('--stable');
const help = args.has('--help') || args.has('-h');

if (help) {
  process.stdout.write('Usage: node deploy/daytona/ensure-chrome.mjs [--stable] [--force] [--with-deps]\n');
  process.exit(0);
}

function versionOf(executable) {
  const result = spawnSync(executable, ['--version'], { encoding: 'utf8', timeout: 15_000 });
  if (result.status !== 0) return null;
  return String(result.stdout || result.stderr || '').trim() || null;
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    encoding: 'utf8',
    stdio: 'inherit',
    timeout: options.timeout ?? 10 * 60_000,
    ...options,
  });
  if (result.status !== 0) throw new Error(`${command} ${commandArgs.join(' ')} failed`);
}

function installPlaywrightChromium() {
  run('npx', ['--no-install', 'playwright', 'install', ...(withDeps ? ['--with-deps'] : []), 'chromium'], {
    cwd: '/opt/outreach',
    env: {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || '/ms-playwright',
    },
  });
}

function installGoogleChromeStable() {
  if (process.platform !== 'linux') throw new Error('Google Chrome Stable install is Linux-only');
  mkdirSync('/usr/share/keyrings', { recursive: true });
  run('bash', ['-lc', [
    'set -euo pipefail',
    'export DEBIAN_FRONTEND=noninteractive',
    'apt-get update',
    'apt-get install -y --no-install-recommends wget gnupg ca-certificates',
    'wget -qO- https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg',
    'echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list',
    'apt-get update',
    'apt-get install -y --no-install-recommends google-chrome-stable',
  ].join(' && ')]);
}

const stablePath = '/usr/bin/google-chrome-stable';

if (stable) {
  let existed = existsSync(stablePath);
  let version = existed ? versionOf(stablePath) : null;
  if (force || !existed || !version) {
    installGoogleChromeStable();
    existed = existsSync(stablePath);
    version = existed ? versionOf(stablePath) : null;
  }
  const marker = '/data/outreach/chrome-executable.json';
  if (existed && version) {
    mkdirSync('/data/outreach', { recursive: true, mode: 0o700 });
    writeFileSync(marker, `${JSON.stringify({ executable: stablePath, kind: 'google-chrome-stable', version, updatedAt: new Date().toISOString() })}\n`, { mode: 0o600 });
  }
  process.stdout.write(JSON.stringify({ ok: Boolean(existed && version), kind: 'google-chrome-stable', executable: stablePath, version }) + '\n');
  if (!existed || !version) process.exitCode = 1;
  process.exit();
}

const { chromium } = require('playwright');
let executable = chromium.executablePath();
let version = existsSync(executable) ? versionOf(executable) : null;
if (force || !existsSync(executable) || !version) {
  installPlaywrightChromium();
  executable = chromium.executablePath();
  version = existsSync(executable) ? versionOf(executable) : null;
}
process.stdout.write(JSON.stringify({ ok: Boolean(existsSync(executable) && version), kind: 'playwright-chromium', executable, version }) + '\n');
if (!existsSync(executable) || !version) process.exitCode = 1;
