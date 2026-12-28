#!/usr/bin/env node
/**
 * Install and health-check a CPU Ollama runtime under /data/outreach/ollama.
 *
 * Usage:
 *   node deploy/daytona/ensure-ollama.mjs
 *   node deploy/daytona/ensure-ollama.mjs --pull qwen2.5:1.5b
 *   node deploy/daytona/ensure-ollama.mjs --force
 */
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const help = args.has('--help') || args.has('-h');
const pullIndex = process.argv.indexOf('--pull');
const model = pullIndex >= 0 ? (process.argv[pullIndex + 1] || 'qwen2.5:1.5b') : (process.env.OUTREACH_OLLAMA_MODEL || 'qwen2.5:1.5b');
const home = process.env.OUTREACH_HOME || '/data/outreach';
const root = process.env.OUTREACH_OLLAMA_HOME || `${home}/ollama`;
const binDir = `${root}/bin`;
const modelsDir = `${root}/models`;
const binary = `${binDir}/ollama`;

if (help) {
  process.stdout.write('Usage: node deploy/daytona/ensure-ollama.mjs [--pull MODEL] [--force]\n');
  process.exit(0);
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    encoding: 'utf8',
    stdio: options.stdio ?? 'inherit',
    timeout: options.timeout ?? 20 * 60_000,
    env: options.env ?? process.env,
  });
  if (result.status !== 0) throw new Error(`${command} ${commandArgs.join(' ')} failed`);
  return result;
}

mkdirSync(binDir, { recursive: true, mode: 0o700 });
mkdirSync(modelsDir, { recursive: true, mode: 0o700 });
chmodSync(root, 0o700);

if (force || !existsSync(binary)) {
  if (process.platform !== 'linux') throw new Error('Ollama install is Linux-only on this runtime');
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  const url = `https://github.com/ollama/ollama/releases/download/v0.12.6/ollama-linux-${arch}.tgz`;
  const archive = '/tmp/ollama-linux.tgz';
  run('bash', ['-lc', [
    'set -euo pipefail',
    'export DEBIAN_FRONTEND=noninteractive',
    'command -v curl >/dev/null || (apt-get update && apt-get install -y --no-install-recommends curl ca-certificates)',
    `curl -fsSL ${JSON.stringify(url)} -o ${JSON.stringify(archive)}`,
    `tar -xzf ${JSON.stringify(archive)} -C ${JSON.stringify(root)}`,
    `if [ -x ${JSON.stringify(root)}/bin/ollama ]; then true; elif [ -x ${JSON.stringify(root)}/ollama ]; then mkdir -p ${JSON.stringify(binDir)} && mv ${JSON.stringify(root)}/ollama ${JSON.stringify(binary)}; else find ${JSON.stringify(root)} -type f -name ollama -executable | head -1 | while read -r found; do mkdir -p ${JSON.stringify(binDir)}; cp "$found" ${JSON.stringify(binary)}; done; fi`,
    `test -x ${JSON.stringify(binary)}`,
  ].join(' && ')], { timeout: 10 * 60_000 });
  chmodSync(binary, 0o755);
}

const env = {
  ...process.env,
  OLLAMA_MODELS: modelsDir,
  OLLAMA_HOST: process.env.OLLAMA_HOST || '127.0.0.1:11434',
  HOME: home,
};

async function withTemporaryServe(work) {
  const host = env.OLLAMA_HOST || '127.0.0.1:11434';
  const tags = host.includes('://') ? `${host.replace(/\/$/, '')}/api/tags` : `http://${host}/api/tags`;
  let already = false;
  try {
    const response = await fetch(tags, { signal: AbortSignal.timeout(1500) });
    already = response.ok;
  } catch { already = false; }
  let child = null;
  if (!already) {
    child = spawn(binary, ['serve'], { env, stdio: 'ignore', detached: true });
    child.unref();
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(tags, { signal: AbortSignal.timeout(1500) });
        if (response.ok) break;
      } catch { /* wait */ }
      await delay(250);
    }
  }
  try { return await work(); }
  finally {
    if (child?.pid) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch {
        try { process.kill(child.pid, 'SIGTERM'); } catch { /* ignore */ }
      }
    }
  }
}

if (args.has('--pull') || process.env.OUTREACH_OLLAMA_AUTOPULL === '1') {
  await withTemporaryServe(async () => {
    run(binary, ['pull', model], { env, timeout: 30 * 60_000 });
  });
}

const version = spawnSync(binary, ['--version'], { encoding: 'utf8', env, timeout: 15_000 });
const marker = `${home}/ollama-executable.json`;
writeFileSync(marker, `${JSON.stringify({
  executable: binary,
  models: modelsDir,
  model,
  version: String(version.stdout || version.stderr || '').trim() || null,
  updatedAt: new Date().toISOString(),
})}\n`, { mode: 0o600 });

const link = '/usr/local/bin/ollama';
try {
  if (!existsSync(link)) {
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(binary, link);
  }
} catch {
  /* optional PATH convenience */
}

process.stdout.write(JSON.stringify({
  ok: existsSync(binary),
  executable: binary,
  models: modelsDir,
  model,
  version: String(version.stdout || version.stderr || '').trim() || null,
}) + '\n');
if (!existsSync(binary)) process.exitCode = 1;
