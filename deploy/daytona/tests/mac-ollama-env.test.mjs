import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../mac-ollama-env.mjs', import.meta.url));

test('mac-ollama-env prints OpenAI-compatible exports without leaking tokens by default', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ollama-env-'));
  const path = join(dir, 'connection.json');
  writeFileSync(path, JSON.stringify({
    ollamaUrl: 'https://11434-example.daytonaproxy01.net',
    ollamaPreviewToken: 'secret-token',
    ollamaModel: 'qwen2.5:1.5b',
    openaiBaseUrl: 'https://11434-example.daytonaproxy01.net/v1',
  }));
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: { ...process.env, OUTREACH_CONNECTION_FILE: path },
  });
  rmSync(dir, { recursive: true, force: true });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /OPENAI_BASE_URL=.*\/v1/);
  assert.match(result.stdout, /OPENAI_MODEL=.*qwen2\.5:1\.5b/);
  assert.match(result.stdout, /OPENAI_API_KEY=.*daytona-preview/);
  assert.doesNotMatch(result.stdout, /secret-token/);
});
