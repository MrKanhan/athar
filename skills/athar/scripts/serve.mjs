#!/usr/bin/env node
// Athar live search: a page on your own computer that runs the full check (the Sherlock, WhatsMyName and Maigret
// lists, with calibration) and shows each result as it arrives. Node.js 18.3+, no dependencies.
// Usage: node serve.mjs [--port 7117] [--no-open] [--source LISTS] [--top N] [--nsfw] [--data FILE] [--proxy URL]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { closeAgents, DEFAULT_TOP, loadSites, parseSources, runCheck, VERSION } from './check.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, '..', 'assets');
export const DEFAULT_PORT = 7117;
const MAX_USERS = 30;
const MAX_BODY = 64 * 1024;
const USERNAME = /^[^\s\p{C}/?#\\]{1,100}$/u; // no spaces, control characters or URL-breaking characters

const FILES = {
  '/': ['search.html', 'text/html; charset=utf-8'],
  '/search.html': ['search.html', 'text/html; charset=utf-8'],
  '/search.js': ['search.js', 'text/javascript; charset=utf-8'],
};
const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    + "img-src 'self' https: data:; connect-src 'self' https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** The search a page asked for, checked: usernames (deduplicated, without a leading @), lists, Maigret depth, adult sites. */
export function parseSearch(body) {
  let q;
  try {
    q = JSON.parse(body);
  } catch {
    throw new RequestError('the request body is not JSON');
  }
  if (!q || typeof q !== 'object' || !Array.isArray(q.usernames)) throw new RequestError('usernames must be a list');
  const users = [...new Set(q.usernames.map((u) => (typeof u === 'string' ? u.trim().replace(/^@+/, '') : '')).filter(Boolean))];
  if (!users.length) throw new RequestError('no usernames given');
  if (users.length > MAX_USERS) throw new RequestError(`at most ${MAX_USERS} usernames per search`);
  const bad = users.find((u) => !USERNAME.test(u));
  if (bad !== undefined) throw new RequestError(`not a username: ${bad.slice(0, 40)}`);
  let source = null;
  if (q.source != null && q.source !== '') {
    if (typeof q.source !== 'string') throw new RequestError('source must be text');
    try {
      parseSources(q.source);
    } catch (e) {
      throw new RequestError(e.message);
    }
    source = q.source;
  }
  let top = null; // the server's default
  if (q.top != null && q.top !== '') {
    top = Number(q.top);
    if (!Number.isInteger(top) || top < 0 || top > 100000) throw new RequestError('top must be a whole number, 0 or more');
  }
  if (q.nsfw != null && typeof q.nsfw !== 'boolean') throw new RequestError('nsfw must be true or false');
  return { users, source, top, nsfw: q.nsfw ?? null };
}

/** Requests must name this server (a DNS-rebinding page would not) and come from its own page. */
export function allowedRequest(req, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  const host = String(req.headers.host || '').toLowerCase();
  if (!hosts.includes(host)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return req.method === 'GET';
  return origin === `http://${host}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new RequestError('request too large', 413));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * The search server. `options` are check options for every run: data (local list files), proxy, workers, timeout,
 * and the default source and top. Resolves to { server, url, close }.
 */
export async function startServer({ port = DEFAULT_PORT, host = '127.0.0.1', tries = 20, log = () => {}, ...options } = {}) {
  const lists = new Map(); // loaded site lists, by source and depth
  let active = null; // the AbortController of the running search; a new search stops it

  /**
   * The sites for a search. With adult sites, every one in all the lists is added to the chosen lists and depth,
   * so a quick search with adult sites still covers all of them.
   */
  async function sitesFor(source, top, nsfw, warn) {
    const key = `${source || options.source || '*'}|${top}|${nsfw ? 'adult' : 'safe'}`;
    if (!lists.has(key)) {
      const base = { data: options.data || [], proxy: options.proxy || null, top };
      const promise = (async () => {
        const sites = await loadSites({ ...base, source: source || options.source }, warn);
        if (!nsfw) return sites;
        const every = await loadSites({ ...base, nsfw: true }, warn); // all lists (or every --data file), already merged
        for (const [name, info] of Object.entries(every)) if (info.isNSFW && !(name in sites)) sites[name] = info;
        return sites;
      })();
      lists.set(key, promise);
      promise.catch(() => lists.delete(key));
    }
    return lists.get(key);
  }

  async function search(req, res) {
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) throw new RequestError('send JSON', 415);
    const { users, source, top, nsfw } = parseSearch(await readBody(req));
    active?.abort();
    const stop = new AbortController();
    active = stop;
    let finished = false;
    res.on('close', () => { if (!finished) stop.abort(); });
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
    const send = (event) => { if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`); };
    const warnings = [];
    send({ type: 'loading', version: VERSION });
    try {
      const sites = await sitesFor(source, top ?? options.top ?? DEFAULT_TOP, nsfw ?? Boolean(options.nsfw), (w) => warnings.push(w));
      for (const w of warnings) send({ type: 'warning', message: w });
      if (stop.signal.aborted) return;
      log(`search: ${users.length} usernames x ${Object.keys(sites).length} sites`);
      const started = Date.now();
      const result = await runCheck(users, sites, {
        workers: options.workers ?? 20, timeout: options.timeout ?? 20, proxy: options.proxy || null, stop: stop.signal, interval: 1000,
        onStart: (s) => send({ type: 'start', ...s }),
        onHit: (r) => send({ type: 'hit', username: r.username, site: r.site, url: r.url, source: r.source, adult: Boolean(sites[r.site]?.isNSFW) }),
        onProgress: (p) => send({ type: 'progress', ...p }),
      });
      const counts = {};
      for (const r of result.rows) counts[r.status] = (counts[r.status] || 0) + 1;
      const rows = result.rows.map((r) => ({
        username: r.username, site: r.site, url: r.url, status: r.status, http: r.http, context: r.context, source: r.source, adult: Boolean(sites[r.site]?.isNSFW),
      }));
      send({ type: 'done', rows, counts, interrupted: result.interrupted, unverified: result.unverified, total: result.total, took: Math.round((Date.now() - started) / 1000) });
    } catch (e) {
      send({ type: 'error', message: e.message });
    } finally {
      finished = true;
      if (active === stop) active = null;
      res.end();
    }
  }

  const server = http.createServer(async (req, res) => {
    const actualPort = server.address().port;
    try {
      if (!allowedRequest(req, actualPort)) throw new RequestError('forbidden', 403);
      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && FILES[pathname]) {
        const [file, type] = FILES[pathname];
        const data = fs.readFileSync(path.join(ASSETS, file));
        res.writeHead(200, { ...HEADERS, 'Content-Type': type, 'Content-Length': data.length });
        return res.end(data);
      }
      if (req.method === 'GET' && pathname === '/api/info') {
        res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ app: 'athar', version: VERSION, source: options.source || 'all', top: options.top ?? DEFAULT_TOP, nsfw: Boolean(options.nsfw) }));
      }
      if (req.method === 'POST' && pathname === '/api/search') return await search(req, res);
      throw new RequestError('not found', 404);
    } catch (e) {
      const status = e instanceof RequestError ? e.status : 500;
      if (!res.headersSent) {
        res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.message }));
      } else res.end();
    }
  });

  let listening = port;
  for (let i = 0; ; i++) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(listening, host, () => { server.off('error', reject); resolve(); });
      });
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE' || port === 0 || i + 1 >= tries) throw e;
      listening++;
    }
  }
  const url = `http://${host === '::1' ? '[::1]' : host}:${server.address().port}/`;
  const close = () => new Promise((resolve) => {
    active?.abort();
    server.closeAllConnections?.();
    server.close(() => { closeAgents(); resolve(); });
  });
  return { server, url, close };
}

/** Open `url` in the default browser; quietly does nothing where that is not possible. */
export function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch { /* no browser here: the URL is printed */ }
}

const HELP = `usage: serve.mjs [-h] [--port PORT] [--no-open] [--source LISTS] [--top N] [--nsfw] [--data DATA] [--proxy PROXY]
                 [--workers WORKERS] [--timeout TIMEOUT] [--version]

Athar live search: open a page on this computer, type a name, and watch the full check
(Sherlock, WhatsMyName and Maigret lists, with calibration) find accounts as it runs.

options:
  -h, --help           show this help message and exit
  --port PORT          port on 127.0.0.1 (default: ${DEFAULT_PORT}; the next free one if taken)
  --no-open            do not open the page in a browser
  --source LISTS       default lists: sherlock, whatsmyname (wmn), maigret, all (default: all)
  --top N              default Maigret sites, most popular first; 0 = all ~27,000 (default: ${DEFAULT_TOP})
  --nsfw               tick "Include adult sites" on the page: every adult site in all three lists
  --data DATA          local site list instead of downloading (repeatable)
  --proxy PROXY        http(s) proxy URL for every check
  --workers WORKERS    parallel requests (default: 20)
  --timeout TIMEOUT    seconds per request (default: 20)
  --version            show program's version number and exit
`;

export function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' }, port: { type: 'string' }, 'no-open': { type: 'boolean' },
      source: { type: 'string' }, top: { type: 'string' }, nsfw: { type: 'boolean' }, data: { type: 'string', multiple: true }, proxy: { type: 'string' },
      workers: { type: 'string' }, timeout: { type: 'string' },
    },
  });
  const num = (name, v, min) => {
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min) throw new RequestError(`argument --${name}: invalid value: '${v}'`);
    return n;
  };
  if (values.source) parseSources(values.source);
  return {
    help: values.help, version: values.version, open: !values['no-open'],
    port: num('port', values.port, 0) ?? DEFAULT_PORT, source: values.source, top: num('top', values.top, 0), nsfw: Boolean(values.nsfw),
    data: values.data || [], proxy: values.proxy, workers: num('workers', values.workers, 1), timeout: num('timeout', values.timeout, 1),
  };
}

export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseCli(argv);
  } catch (e) {
    process.stderr.write(`${HELP.split('\n\n')[0]}\nserve.mjs: error: ${e.message}\n`);
    return 2;
  }
  if (args.help) { process.stdout.write(HELP); return 0; }
  if (args.version) { process.stdout.write(`serve.mjs ${VERSION}\n`); return 0; }
  const { url, close } = await startServer({ ...args, log: (s) => process.stdout.write(`${s}\n`) });
  process.stdout.write(`Athar live search ${VERSION} is running at ${url}\nOpen it in your browser. Press Ctrl-C to stop.\n`);
  if (args.open) openBrowser(url);
  await new Promise((resolve) => {
    const stop = () => resolve();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    process.once('disconnect', stop); // the parent of relaunch() is gone
  });
  await close();
  return 0;
}

function isMain() {
  try {
    return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function run() {
  main().then((code) => {
    process.exitCode = code;
    setTimeout(() => process.exit(code), 3000).unref();
  }, (e) => {
    process.stderr.write(`serve.mjs: error: ${e.code === 'EADDRINUSE' ? 'no free port; pass another with --port' : e.stack || e}\n`);
    process.exit(1);
  });
}

// As in check.mjs: run in a child with a bigger DNS thread pool, so dead domains in the lists do not stall the rest.
function relaunch() {
  const child = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'], env: { ...process.env, UV_THREADPOOL_SIZE: '64' }, windowsHide: true,
  });
  const forward = (sig) => {
    if (process.platform !== 'win32' && child.exitCode === null && child.signalCode === null) child.kill(sig);
  };
  process.on('SIGINT', forward);
  process.on('SIGTERM', forward);
  child.on('error', () => {
    process.off('SIGINT', forward);
    process.off('SIGTERM', forward);
    run();
  });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 128 + (os.constants.signals[signal] || 0) : 1)));
}

if (isMain()) {
  if (process.env.UV_THREADPOOL_SIZE) {
    process.channel?.unref();
    run();
  } else relaunch();
}
