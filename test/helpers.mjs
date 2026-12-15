import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SKILL = path.join(ROOT, 'skills', 'athar');
export const script = (name) => path.join(SKILL, 'scripts', `${name}.mjs`);
export const read = (p) => fs.readFileSync(p, 'utf8');

/** Environment without proxies, so local test servers are reached directly. */
export function cleanEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toLowerCase().includes('proxy')));
  return { ...env, NO_PROXY: '*', ...extra };
}

/** Run a script synchronously (only for scripts that do not talk to a server in this process). */
export function runSync(name, args, opts = {}) {
  return spawnSync(process.execPath, [script(name), ...args], { encoding: 'utf8', env: cleanEnv(), ...opts });
}

/** Run a script without blocking the event loop (needed when this process serves its requests). */
export function runAsync(name, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script(name), ...args], { env: cleanEnv(), ...opts });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

export function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'athar-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Start an HTTP server on 127.0.0.1; resolves to its base URL. Closed after the test (or suite). */
export async function serve(t, handler) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));
  return `http://127.0.0.1:${server.address().port}`;
}

/** Python-ish CSV reader for the small files the tests write and read. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
