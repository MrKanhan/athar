#!/usr/bin/env node
// Athar renderer: <OUT>/report.json -> <OUT>/report.html using the report template. Node.js 18.3+, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { SOURCES, UA, closeAgents, decodeText, request } from './check.mjs';

export const VERSION = '1.1.0';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TEMPLATE = path.join(HERE, '..', 'assets', 'template.html');
const OBJECTS = ['subject', 'method'];
const LISTS = ['contacts', 'profiles', 'experience', 'education', 'variants', 'unchecked'];
const CONFIDENCE = ['high', 'medium', 'low'];
export const LANGS = { en: 'en', ar: 'ar', ckb: 'ckb', ku: 'ckb', kurdish: 'ckb', arabic: 'ar', english: 'en' };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_PHOTO = 2_000_000;
const LT = '\\' + 'u003c'; // JSON escape for '<': page text can never close the data <script>

export class ReportError extends Error {}

const typeName = (v) => (v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v === 'object' ? 'object' : typeof v);

export function loadReport(file) {
  const raw = fs.readFileSync(file);
  let text;
  try {
    text = decodeText(raw);
  } catch {
    throw new ReportError(`${file} is not UTF-8; save it as UTF-8 (e.g. with your file tool, not Set-Content)`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new ReportError(`invalid JSON in ${file}: ${e.message}`);
  }
}

/** Catch the shapes that would make the page render blank, with a message that names the field. */
export function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ReportError('report.json must be a JSON object');
  for (const k of OBJECTS) {
    if (k in data && typeName(data[k]) !== 'object') throw new ReportError(`'${k}' must be an object, got ${typeName(data[k])}`);
  }
  for (const k of LISTS) {
    if (!(k in data)) continue;
    if (!Array.isArray(data[k])) throw new ReportError(`'${k}' must be a list, got ${typeName(data[k])}`);
    data[k].forEach((item, i) => {
      if (typeName(item) !== 'object') throw new ReportError(`'${k}[${i}]' must be an object, got ${typeName(item)}`);
    });
  }
  (data.profiles || []).forEach((p, i) => {
    if (!CONFIDENCE.includes(String(p.confidence ?? '').toLowerCase())) {
      throw new ReportError(`'profiles[${i}].confidence' must be high, medium or low, got ${JSON.stringify(p.confidence ?? null)}`);
    }
  });
  if (data.lang != null) {
    const lang = LANGS[String(data.lang).toLowerCase()];
    if (!lang) throw new ReportError(`'lang' must be en, ar or ckb (Kurdish), got ${JSON.stringify(data.lang)}`);
    data.lang = lang;
  }
}

export function fmtDuration(seconds) {
  const s = Math.max(Math.floor(seconds), 0);
  return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m${String(s % 60).padStart(2, '0')}s`;
}

/** A file as text, tolerating UTF-16 (PowerShell '>' redirection) and stray bytes; null if missing. */
function readLoose(file) {
  let raw;
  try {
    raw = fs.readFileSync(file);
  } catch {
    return null;
  }
  try {
    return decodeText(raw);
  } catch {
    return raw.toString('utf8');
  }
}

export function bulkCheck(outDir, ran) {
  const text = readLoose(path.join(outDir, 'check.log')) || '';
  const took = [...text.matchAll(/^took (\S+)\s*$/gm)].map((m) => m[1]);
  if (took.length) return `done in ${took.at(-1)}${text.includes('PARTIAL:') ? ' (partial: stopped early)' : ''}`;
  return ran ? 'done' : 'not run';
}

/** RFC 4180 rows as objects keyed by the header line. */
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
  const [head = [], ...body] = rows;
  return body.filter((r) => r.length > 1 || r[0]).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Distinct sites and usernames in results.csv, and sites per list; null without a readable file. */
export function csvCounts(outDir) {
  const text = readLoose(path.join(outDir, 'results.csv'));
  if (text == null) return null;
  const rows = parseCsv(text);
  const perSource = {};
  for (const r of rows) (perSource[r.source || 'sherlock'] ||= new Set()).add(r.site);
  return {
    sites: new Set(rows.map((r) => r.site)).size,
    variants: new Set(rows.map((r) => r.username)).size,
    sources: Object.keys(SOURCES).filter((k) => perSource[k]).map((k) => `${SOURCES[k].label} ${perSource[k].size}`).join(' · '),
  };
}

const localDate = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Fill only the method fields the agent left empty. */
export function fillMethod(data, outDir, now = Date.now()) {
  const auto = { date: localDate(now) };
  const started = readLoose(path.join(outDir, '.work', 'started'));
  if (started != null && /^\s*\d+\s*$/.test(started)) {
    auto.duration = `${fmtDuration(now / 1000 - Number(started))} (including time waiting for the user)`;
  }
  const counts = csvCounts(outDir);
  auto.bulk_check = bulkCheck(outDir, counts != null);
  if (counts) {
    auto.sites = counts.sites;
    auto.variants = counts.variants;
    if (counts.sources) auto.sources = counts.sources;
  }
  data.method ||= {};
  for (const [k, v] of Object.entries(auto)) {
    if (data.method[k] == null || String(data.method[k]).trim() === '') data.method[k] = v;
  }
}

/**
 * Embed the photo: CDN links (LinkedIn, Instagram, ...) expire, and a remote image pings its site on every open.
 * With `proxy`, the download goes through it, like check.mjs's requests.
 */
export async function embedPhoto(data, proxy = null, warn = (m) => process.stderr.write(`${m}\n`)) {
  const subject = data.subject || {};
  const photo = subject.photo;
  if (!(typeof photo === 'string' && /^https?:\/\//i.test(photo))) return;
  try {
    const res = await request(photo, { headers: { 'User-Agent': UA }, proxy, timeout: 15, maxBytes: MAX_PHOTO + 1 });
    const kind = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (res.status >= 200 && res.status < 300 && IMAGE_TYPES.includes(kind) && res.body.length <= MAX_PHOTO) {
      Object.assign(subject, { photo: `data:${kind};base64,${res.body.toString('base64')}`, photo_source: photo });
    } else {
      warn(`warning: photo not embedded (HTTP ${res.status}, ${kind || 'no type'}, ${res.body.length} bytes); keeping the link`);
    }
  } catch (e) {
    warn(`warning: photo not embedded (${e.message}); keeping the link`);
  } finally {
    closeAgents(); // no idle keep-alive socket may hold the process open
  }
}

export function render(data, template) {
  if (template.split('__REPORT_DATA__').length !== 2) throw new ReportError('template must contain __REPORT_DATA__ exactly once');
  const blob = JSON.stringify(data).replace(/</g, LT); // no '<' at all: page text can't break out
  return template.replace('__REPORT_DATA__', () => blob); // a function: '$&' in the data must stay literal
}

const HELP = `usage: render_report.mjs [-h] [--template TEMPLATE] [--proxy PROXY] [--lang LANG] [--output FILE] [--version] out

Render <OUT>/report.json into <OUT>/report.html.

positional arguments:
  out                  output folder, e.g. osint/bill-gates

options:
  -h, --help           show this help message and exit
  --template TEMPLATE  report template (default: the skill's assets/template.html)
  --proxy PROXY        http(s) proxy for the photo download; use the same one as check.mjs
  --lang LANG          default language of the page when report.json has none: en, ar or ckb (Kurdish)
  --output FILE        write the page here instead of <OUT>/report.html
  --version            show program's version number and exit
`;

export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        template: { type: 'string', default: DEFAULT_TEMPLATE },
        proxy: { type: 'string' },
        lang: { type: 'string' },
        output: { type: 'string' },
        version: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
    args = { ...values, out: positionals[0] };
    if (!args.help && !args.version && positionals.length !== 1) throw new Error('expected one output folder');
    if (args.lang && !LANGS[args.lang.toLowerCase()]) throw new Error(`argument --lang: invalid choice: '${args.lang}' (choose from en, ar, ckb)`);
  } catch (e) {
    process.stderr.write(`${HELP.split('\n\n')[0]}\nrender_report.mjs: error: ${e.message}\n`);
    return 2;
  }
  if (args.help) { process.stdout.write(HELP); return 0; }
  if (args.version) { process.stdout.write(`render_report.mjs ${VERSION}\n`); return 0; }
  let dest;
  try {
    const data = loadReport(path.join(args.out, 'report.json'));
    if (args.lang && data && typeof data === 'object' && data.lang == null) data.lang = args.lang;
    validate(data);
    fillMethod(data, args.out);
    await embedPhoto(data, args.proxy);
    const template = decodeText(fs.readFileSync(args.template));
    dest = args.output || path.join(args.out, 'report.html');
    fs.mkdirSync(path.dirname(path.resolve(dest)), { recursive: true });
    fs.writeFileSync(dest, render(data, template), 'utf8');
  } catch (e) {
    if (!(e instanceof ReportError) && !e.code) throw e;
    process.stderr.write(`error: ${e.message}\n`);
    return 1;
  }
  process.stdout.write(`${path.resolve(dest)}\n`);
  return 0;
}

function isMain() {
  try {
    return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  main().then((code) => {
    process.exitCode = code;
    setTimeout(() => process.exit(code), 3000).unref();
  }, (e) => {
    process.stderr.write(`render_report.mjs: error: ${e.stack || e}\n`);
    process.exit(1);
  });
}
