#!/usr/bin/env node
/**
 * Same-sandbox filesystem upgrade for a live Carl-Allen runtime.
 * Preserves SQLite + Chrome profiles. Allows non-zero provider accounts.
 *
 * Usage (inside sandbox):
 *   node deploy/daytona/upgrade-filesystem.mjs <40-char-revision> <staged-source-dir>
 */
import { readdirSync, readFileSync, existsSync, lstatSync, mkdirSync, chmodSync, copyFileSync, writeFileSync, rmSync, statfsSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { runtimeOwner, readPrivateJson } from './runtime-files.mjs';

const expected = process.argv[2];
const staged = process.argv[3];
if (!/^[a-f0-9]{40}$/.test(expected ?? '') || !staged) throw new Error('Exact revision and staged source directory required');
const home = '/data/outreach';
const active = '/opt/outreach';
const sandboxId = process.env.DAYTONA_SANDBOX_ID || '1cfb0ef9-bf7f-42c7-9a03-c02f6c270f82';
const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${expected.slice(0, 12)}`;
const backup = `${home}/upgrades/${runId}`;
const prior = `/opt/carl-allen-before-${runId}`;
const dbPath = `${home}/outreach.db`;
const report = `${backup}/activation.json`;

if (readFileSync(`${staged}/.source-revision`, 'utf8').trim() !== expected) throw new Error('Staged source mismatch');
for (const path of [active, staged, home, dbPath]) if (lstatSync(path).isSymbolicLink()) throw new Error('Runtime path is a symlink');

const argsFor = (pid) => { try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean); } catch { return []; } };
const procStat = (pid) => { try { const m = readFileSync(`/proc/${pid}/stat`, 'utf8').match(/^\d+ \(.*\) (\S) (\d+) /); return m ? { state: m[1], parent: Number(m[2]) } : null; } catch { return null; } };
const alive = (pid) => { const s = procStat(pid); return Boolean(s && s.state !== 'Z'); };
const processes = () => readdirSync('/proc').filter((p) => /^\d+$/.test(p)).map(Number);
const isManagedChild = (args) => {
  if (!args.length) return false;
  // Never touch Daytona agent / toolbox processes.
  if (args.some((a) => a.includes('daytona') && !a.includes('/opt/outreach') && !a.includes('deploy/daytona'))) return false;
  return args.some((a) => a.includes('/opt/outreach/packages/outreach-cli/') || a.includes('/opt/outreach/deploy/daytona/supervisor.mjs') || a.includes('/opt/outreach/deploy/daytona/bootstrap.mjs') || a === 'Xvfb' || a.includes('x11vnc') || a.includes('websockify') || a === 'fluxbox' || a.endsWith('/ollama') || (a.includes('google-chrome') && args.some((x) => x.includes('/data/chrome-profiles'))));
};

const snapshot = () => {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return {
      migrations: db.prepare('SELECT id FROM schema_migrations ORDER BY id').all().map((r) => r.id),
      accounts: db.prepare('SELECT COUNT(*) n FROM provider_accounts').get().n,
      actions: db.prepare('SELECT COUNT(*) n FROM scheduled_actions').get().n,
      integrity: db.prepare('PRAGMA integrity_check').get().integrity_check,
      foreignKeyErrors: db.prepare('PRAGMA foreign_key_check').all().length,
    };
  } finally { db.close(); }
};

const before = snapshot();
if (before.integrity !== 'ok' || before.foreignKeyErrors) throw new Error('Database is not healthy enough to upgrade');
mkdirSync(backup, { recursive: true, mode: 0o700 });
chmodSync(backup, 0o700);
const state = { sandboxId, source: expected, before, backup, prior, startedAt: Date.now(), activated: false, rollback: false, method: 'same-sandbox-filesystem' };
const save = () => { writeFileSync(report, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 }); chmodSync(report, 0o600); };
save();

let paused = false;
let switched = false;
let backupReady = false;
const clearSource = () => {
  if (realpathSync(active) !== '/opt/outreach' || lstatSync(active).isSymbolicLink()) throw new Error('Unexpected active source path');
  for (const name of readdirSync(active)) rmSync(`${active}/${name}`, { recursive: true, force: true });
};
const copySource = (from, to) => execFileSync('cp', ['-a', `${from}/.`, `${to}/`], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });
const sizes = execFileSync('du', ['-sb', active, staged], { encoding: 'utf8', timeout: 20_000 }).trim().split('\n').map((line) => Number(line.split(/\s+/)[0]));
const disk = statfsSync(active);
if (disk.bavail * disk.bsize < sizes.reduce((sum, n) => sum + n, 0) + 128 * 1024 * 1024) throw new Error('Insufficient headroom for rollback-protected source copy');

const ready = async () => {
  try {
    const r = await fetch('http://127.0.0.1:8788/ready', { signal: AbortSignal.timeout(2000) });
    return r.ok && (await r.json()).ready;
  } catch { return false; }
};

const stopTree = async () => {
  const owner = runtimeOwner(home);
  const targets = new Set();
  if (owner?.pid) {
    try { process.kill(owner.pid, 'SIGTERM'); } catch { /* already gone */ }
    for (let i = 0; i < 220 && alive(owner.pid); i++) await delay(100);
  }
  for (const pid of processes()) {
    const args = argsFor(pid);
    if (isManagedChild(args)) targets.add(pid);
  }
  for (const pid of targets) {
    try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
  }
  for (let i = 0; i < 220; i++) {
    if (![...targets].some(alive)) break;
    await delay(100);
  }
  // Prefer leaving detached Chrome alive over SIGKILL storms that disrupt the sandbox toolbox.
  const leftovers = [...targets].filter(alive);
  if (leftovers.length) {
    state.leftoverPids = leftovers;
    save();
  }
  await delay(500);
};

const boot = () => {
  const settings = readPrivateJson(`${home}/runtime.env.json`, {});
  execFileSync(process.execPath, ['deploy/daytona/bootstrap.mjs'], {
    cwd: active,
    env: { ...process.env, DAYTONA_SANDBOX_ID: sandboxId, OUTREACH_WORKSPACE: settings.OUTREACH_WORKSPACE ?? 'default' },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30_000,
  });
};

const launcherPids = processes().filter((pid) => argsFor(pid).some((a) => a === 'deploy/daytona/launcher.mjs' || a === `${active}/deploy/daytona/launcher.mjs`));
const launcher = launcherPids[0];

try {
  if (launcher) {
    process.kill(launcher, 'SIGSTOP');
    paused = true;
    if (procStat(launcher)?.state !== 'T') await delay(100);
    if (procStat(launcher)?.state !== 'T') throw new Error('Launcher pause was not confirmed');
  }
  await stopTree();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    db.exec(`VACUUM INTO '${backup}/outreach-before.db'`);
  } finally { db.close(); }
  const check = new DatabaseSync(`${backup}/outreach-before.db`, { readOnly: true });
  try {
    if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || check.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Rollback database integrity failed');
  } finally { check.close(); }
  chmodSync(`${backup}/outreach-before.db`, 0o600);
  for (const name of ['runtime.env.json', 'console-token.json', 'social-bindings.json', 'chrome-executable.json', 'ollama-executable.json']) {
    if (existsSync(`${home}/${name}`)) { copyFileSync(`${home}/${name}`, `${backup}/${name}`); chmodSync(`${backup}/${name}`, 0o600); }
  }
  const settings = readPrivateJson(`${home}/runtime.env.json`, {});
  if (settings.OUTREACH_DB && settings.OUTREACH_DB !== dbPath) throw new Error('Custom database path requires a separate upgrade review');
  if (settings.OUTREACH_CHROME_PROFILE_DIR && settings.OUTREACH_CHROME_PROFILE_DIR !== '/data/chrome-profiles') throw new Error('Custom profile path requires a separate upgrade review');
  if (existsSync('/data/chrome-profiles')) {
    execFileSync('tar', ['-czf', `${backup}/quiesced-profiles.tar.gz`, '-C', '/data', 'chrome-profiles'], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 });
    chmodSync(`${backup}/quiesced-profiles.tar.gz`, 0o600);
  }
  state.databaseSha256 = createHash('sha256').update(readFileSync(`${backup}/outreach-before.db`)).digest('hex');
  backupReady = true; state.backupReady = true; save();
  mkdirSync(prior, { mode: 0o700 }); copySource(active, prior); chmodSync(prior, 0o700); state.sourceBackupReady = true; save();
  switched = true; clearSource(); copySource(staged, active);
  for (const file of ['.source-revision', 'packages/outreach-cli/dist/bin.js', 'packages/outreach-core/dist/index.js', 'packages/outreach-server/dist/index.js', 'packages/outreach-store-sqlite/dist/index.js', 'dist/publishing-studio.html', 'deploy/daytona/supervisor.mjs']) {
    if (createHash('sha256').update(readFileSync(`${active}/${file}`)).digest('hex') !== createHash('sha256').update(readFileSync(`${staged}/${file}`)).digest('hex')) throw new Error(`Copied runtime source differs from qualification for ${file}`);
  }
  boot();
  for (let i = 0; i < 180 && !await ready(); i++) await delay(500);
  if (!await ready()) throw new Error('New supervisor did not become ready');
  const after = snapshot();
  if (after.accounts !== before.accounts || after.actions !== before.actions || after.integrity !== 'ok' || after.foreignKeyErrors || after.migrations.length < before.migrations.length) {
    throw new Error('Post-upgrade database qualification failed');
  }
  const token = readPrivateJson(`${home}/console-token.json`, {}).token;
  for (const path of ['/v1/me', '/v1/publishing/drafts', '/v1/work-packages', '/v1/reply-playbooks']) {
    const response = await fetch(`http://127.0.0.1:8787${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`New API smoke failed for ${path}`);
  }
  state.after = after; state.activated = true; state.completedAt = Date.now(); state.ownerPid = runtimeOwner(home)?.pid; save();
} catch (error) {
  state.error = error instanceof Error ? error.message : 'Upgrade failed'; save();
  if (switched && backupReady) {
    try {
      await stopTree();
      clearSource(); copySource(prior, active);
      copyFileSync(dbPath, `${backup}/failed-upgrade.db`); chmodSync(`${backup}/failed-upgrade.db`, 0o600);
      for (const suffix of ['-wal', '-shm']) rmSync(dbPath + suffix, { force: true });
      copyFileSync(`${backup}/outreach-before.db`, dbPath); chmodSync(dbPath, 0o600);
      boot(); state.rollback = true; save();
    } catch (rollbackError) {
      state.rollbackError = rollbackError instanceof Error ? rollbackError.message : 'Rollback failed'; save();
    }
  }
  throw error;
} finally {
  if (paused && launcher && !state.rollbackError) {
    try { process.kill(launcher, 'SIGCONT'); state.launcherResumed = true; save(); } catch { /* ignore */ }
  }
}

console.log(JSON.stringify({
  source: state.source,
  activated: state.activated,
  backup: state.backup,
  prior: state.prior,
  databaseSha256: state.databaseSha256,
  before: state.before,
  after: state.after,
  method: 'same-sandbox-filesystem',
  ready: await ready(),
}));
