import assert from 'node:assert/strict';
import test from 'node:test';
import { chromeExecutable, ollamaExecutable, ollamaRequested, requiredChildren, restartExceeded } from './runtime-policy.mjs';

const exists = (path) => path === '/usr/bin/google-chrome-stable' || path === '/opt/chrome';

test('chrome discovery prefers a configured binary, then a marker, then the stable path', () => {
  assert.equal(chromeExecutable({ configured: '/opt/chrome', marker: '/missing', stable: '/usr/bin/google-chrome-stable', bundled: '/bundled', exists }), '/opt/chrome');
  assert.equal(chromeExecutable({ configured: '/missing', marker: '/opt/chrome', stable: '/usr/bin/google-chrome-stable', bundled: '/bundled', exists }), '/opt/chrome');
  assert.equal(chromeExecutable({ configured: '', marker: '', stable: '/usr/bin/google-chrome-stable', bundled: '/bundled', exists }), '/usr/bin/google-chrome-stable');
  assert.equal(chromeExecutable({ configured: '', marker: '', stable: '/absent', bundled: '/bundled', exists }), '/bundled');
});

test('ollama stays off unless the operator sets the flag, and a missing binary is not invented', () => {
  assert.equal(ollamaRequested({}), false);
  assert.equal(ollamaRequested({ OUTREACH_OLLAMA: '0' }), false);
  assert.equal(ollamaRequested({ OUTREACH_OLLAMA: '1' }), true);
  assert.equal(ollamaExecutable({ configured: '', marker: '', homeBin: '/absent', systemBin: '/also-absent', exists }), null);
});

test('a noncritical child can give up without taking the API down, and readiness ignores it', () => {
  assert.equal(restartExceeded(6, true), true);
  assert.equal(restartExceeded(6, false), false);
  const children = [{ name: 'serve', critical: true }, { name: 'ollama', critical: false }];
  assert.deepEqual(requiredChildren(children).map((child) => child.name), ['serve']);
});
