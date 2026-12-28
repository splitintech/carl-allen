#!/usr/bin/env node
/**
 * Print Mac-side OpenAI-compatible env for the colocated sandbox Ollama preview.
 * Reads OUTREACH_CONNECTION_FILE (or ~/.config/outreach/daytona-connection.json).
 * Does not print preview tokens unless --show-token is passed.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const showToken = process.argv.includes('--show-token');
const path = process.env.OUTREACH_CONNECTION_FILE
  || resolve(homedir(), '.config/outreach/daytona-connection.json');
const conn = JSON.parse(readFileSync(path, 'utf8'));
const base = conn.openaiBaseUrl || (conn.ollamaUrl ? `${String(conn.ollamaUrl).replace(/\/$/, '')}/v1` : null);
const model = conn.ollamaModel || 'qwen2.5:1.5b';
if (!base) {
  process.stderr.write('Connection file has no ollamaUrl/openaiBaseUrl yet; run manage.py --cli-auth refresh after Ollama is up.\n');
  process.exitCode = 1;
  process.exit();
}
const lines = [
  `export OPENAI_BASE_URL=${JSON.stringify(base)}`,
  `export OPENAI_API_KEY=${JSON.stringify(showToken && conn.ollamaPreviewToken ? conn.ollamaPreviewToken : 'daytona-preview')}`,
  `export OPENAI_MODEL=${JSON.stringify(model)}`,
  '# Wire any OpenAI-compatible client (not host Electron Ollama) to OPENAI_BASE_URL.',
];
process.stdout.write(`${lines.join('\n')}\n`);
