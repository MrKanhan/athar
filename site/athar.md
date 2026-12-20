# Athar: find a person's accounts (standalone guide)

This guide lets an AI agent run Athar without installing anything first. Athar (Arabic أثر, "trace") starts from a free-form brief such as "Bill Gates, the Microsoft co-founder; he uses `thisisbillgates`, maybe `billgates` elsewhere". It checks the names on 1,000+ websites, verifies which accounts really belong to the person, and writes a self-contained HTML report in English, Arabic or Kurdish. It reads the [Sherlock](https://github.com/sherlock-project/sherlock), [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) and [Maigret](https://github.com/soxoj/maigret) site lists as data. The checker needs only Node.js 18.3 or newer, with no npm packages. Project: https://github.com/MrKanhan/athar

Snippets are bash. On Windows, use Git Bash or WSL if available; otherwise translate them to PowerShell, writing the heredoc files with your file tool.

Phases: **brief → variants → bulk check → browser checks → identity verification → report**. Steps 1, 2 and 4 are gates: present your result, then **stop and wait for the user's answer**.

Outputs, in `"$OUT"` = `osint/<subject>` under the current directory:

- `results.csv`: every request, with the variant, site, URL, status and source list
- `check.log`: progress and findings
- `report.json`: your findings (shape in step 6)
- `report.html`: one self-contained page with every field copyable, a language switch, and JSON/CSV export

## 1. Brief (gate)

1. Sort the user's description into **names** (native script plus any spellings given), **known usernames**, **platforms where the person was already seen**, and **other context** (city, job, age, school, photo).
2. If the brief is thin, do a quick draft search: web-search the name and each known username, open the profiles the user mentioned, and collect extra handles, links and facts.
3. Write back a short understanding that separates what the user said from what you assume or found (with sources). Ask the questions that matter **one at a time**, for example "Is the Bill Gates in Seattle, the Microsoft co-founder, the right one?", and stop. Continue only once the user confirms the brief.

Set the output folder (a short ASCII slug of the subject), record the start time, and check for Node.js:

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"; mkdir -p "$WORK"
[ -f "$WORK/started" ] || date +%s > "$WORK/started"   # for the total duration in the report
node -e 'const [a,b]=process.versions.node.split(`.`).map(Number);process.exit(a>18||(a===18&&b>=3)?0:1)' 2>/dev/null \
  && node --version || echo "No Node.js 18.3+ found ($(node --version 2>/dev/null || echo not installed))"
```

**Shell variables do not survive between tool calls.** Every later snippet therefore starts by setting them again. Keep that first line, and run every snippet from the same directory, because the paths are relative to it.

If Node.js is missing or too old, never install it on your own. Offer the user two options:

- **Install it** (with their approval). Windows: `winget install -e --id OpenJS.NodeJS.LTS`, then open a new shell. macOS: `brew install node`. Debian 12 / Ubuntu 24.04: `sudo apt-get install -y nodejs`. Older Linux: [nvm](https://github.com/nvm-sh/nvm), then `nvm install --lts`.
- **Continue without Node.js.** Skip step 3, find accounts through web search and the browser checks in step 4, and build the report by hand as described at the end of step 6. The report then says the bulk check was not run.

## 2. Variants (gate)

Build candidates by reasoning about how this person would pick a handle. Don't brute-force.

| Source | How to vary it |
|---|---|
| Known username | as-is, then: separators `_` `.` `-` or none between word parts; common affixes (`real`, `the`, `official`, `its`, `iam`, `thisis`, a `_` prefix or suffix, `1`); a year only if one is known (birth, graduation) |
| Full name | first+last, last+first, initial+last, first+initial, first+father's name (common in Arabic and Kurdish naming), each with `_` `.` `-` or none; nicknames and formal forms (William → bill, will, billy; Muhammad → mo, moh; Abdullah → abdul) |
| Non-Latin names | every plausible romanisation a native speaker would type, plus the English form of the name; people often romanise their own name differently on each site |

Romanisation hints:

- **Arabic**: ث th/s/t · ج j/g · ح h/7 · خ kh/x/5 · ذ dh/z/d · ش sh/ch · ع a/e/3 or dropped · غ gh/g · ق q/k/g/8 · و w/o/u/ou/oo · ي y/i/ee · final ة a/ah/eh · ال al/el or dropped. محمد → mohammed, muhammad, mohamed, mohammad, mhmd; حسين → hussein, hussain, hossein. Arabizi digits (`3li`, `7assan`) only for young people or chat-style handles.
- **Kurdish** (Sorani script / Kurmanji Latin): چ ç → ch/c · ش ş → sh/s · ژ → zh/j · خ x → kh/x · ێ ê → e/ee/ey · وو û → u/oo · ە → a/e · ڕ → r/rr · ڵ → l/ll · ڤ → v/f/w. Sorani skips the short *i*, so try both: `dlshad`/`dilshad`, `shwan`/`shiwan`. ڕێبوار → rebwar; هەڤاڵ → haval, heval; ژیار → zhyar, jiyar.
- **Greek**: β v/b · η i/h/e · ω o/w · υ y/i · ου ou/u · χ ch/h/x · θ th · φ f/ph · ψ ps · ξ x/ks · γγ ng/gg · μπ b/mp · ντ d/nt. Γιώργος → giorgos, george.

Rank by likelihood with known handles first, and present the top ~12 for approval. Each variant costs about 1,100 requests (around 1.5 minutes), so prune hard. Save the approved list, one per line, without a leading `@`:

```bash
OUT="osint/bill-gates"
printf '%s\n' thisisbillgates billgates bill.gates bill_gates williamgates bgates > "$OUT/usernames.txt"
```

## 3. Bulk check

Needs Node.js; skip it if the user chose to continue without.

Each file this guide writes is followed by a check line. It proves the file is exactly the code this guide shipped with (SHA-256). If it prints `error: ... was not written verbatim`, write that file again exactly as shown and rerun the snippet.

Write the checker once:

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
cat > "$WORK/check.mjs" <<'EOF'
#!/usr/bin/env node
// Athar checker: test usernames against the Sherlock, WhatsMyName and Maigret site lists.
// Node.js 18.3+, no dependencies.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const VERSION = '1.4.0';
export const MANIFEST = 'https://data.sherlockproject.xyz';
export const FALLBACK = 'https://raw.githubusercontent.com/sherlock-project/sherlock/master/sherlock_project/resources/data.json';
export const EXCLUSIONS = 'https://raw.githubusercontent.com/sherlock-project/sherlock/refs/heads/exclusions/false_positive_exclusions.txt';
export const WMN = 'https://raw.githubusercontent.com/WebBreacher/WhatsMyName/main/wmn-data.json';
export const MAIGRET = 'https://raw.githubusercontent.com/soxoj/maigret/main/maigret/resources/data.json';
/** Site lists, in priority order: a site listed by several is checked once, with the first list's rules. */
export const SOURCES = {
  sherlock: { label: 'Sherlock', urls: [MANIFEST, FALLBACK] },
  whatsmyname: { label: 'WhatsMyName', urls: [WMN] },
  maigret: { label: 'Maigret', urls: [MAIGRET] },
};
export const SOURCE_ALIASES = { wmn: 'whatsmyname', all: '*' };
export const DEFAULT_TOP = 500; // Maigret lists ~28,000 sites, mostly small forums: take the most popular N
const CACHE_TTL = 12 * 3600 * 1000;
export const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:129.0) Gecko/20100101 Firefox/129.0';
export const WAF = [ // bot-challenge fingerprints: a hit means "blocked", not "exists"
  '.loading-spinner{visibility:hidden}body.no-js .challenge-running{display:none}', // Cloudflare
  '<span id="challenge-error-text">', // Cloudflare
  'AwsWafIntegration.forceRefreshToken', // AWS CloudFront
  '{return l.onPageView}}),Object.defineProperty(r,"perimeterxIdentifiers",{enumerable:', // PerimeterX
];
export const FIELDS = ['username', 'site', 'url', 'status', 'http', 'ms', 'context', 'source'];
const HOST_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/; // valid as a subdomain
const SEPARATOR = '[^\\p{L}\\p{N}]+'; // anything but letters/digits, in any script
const SEP_ALL = new RegExp(SEPARATOR, 'gu');
const SEP_SPLIT = new RegExp(`(${SEPARATOR})`, 'u');
const SEP_FULL = new RegExp(`^(?:${SEPARATOR})$`, 'u');
const MAX_BODY = 2_000_000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

// ---------------------------------------------------------------------------------------------- HTTP

const agents = {
  'http:': new http.Agent({ keepAlive: true }),
  'https:': new https.Agent({ keepAlive: true }),
};

/** Close idle keep-alive sockets so the process can exit on its own. */
export function closeAgents() {
  for (const agent of Object.values(agents)) agent.destroy();
}

function noProxy(host) {
  const list = (process.env.NO_PROXY || process.env.no_proxy || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  host = host.toLowerCase();
  return list.some((p) => p === '*' || host === p.replace(/^\./, '') || host.endsWith(p.startsWith('.') ? p : `.${p}`));
}

/** The proxy for `url`: the explicit one, else HTTP(S)_PROXY from the environment (like urllib), unless NO_PROXY matches. */
export function proxyFor(url, explicit) {
  const withScheme = (p) => (p && !/^[a-z][a-z0-9+.-]*:\/\//i.test(p) ? `http://${p}` : p); // 'host:port' like urllib
  if (explicit) return withScheme(explicit);
  const u = new URL(url);
  const env = u.protocol === 'https:'
    ? process.env.HTTPS_PROXY || process.env.https_proxy
    : process.env.HTTP_PROXY || process.env.http_proxy;
  return env && !noProxy(u.hostname) ? withScheme(env) : null;
}

function proxyAuth(p) {
  if (!p.username) return {};
  const creds = `${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`;
  return { 'Proxy-Authorization': `Basic ${Buffer.from(creds).toString('base64')}` };
}

function tunnel(p, u, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    const target = `${u.hostname}:${u.port || 443}`; // IPv6 keeps its brackets
    const mod = p.protocol === 'https:' ? https : http;
    const req = mod.request({
      host: p.hostname, port: p.port || (p.protocol === 'https:' ? 443 : 80), method: 'CONNECT', path: target,
      headers: { Host: target, ...proxyAuth(p) }, agent: false, signal,
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('proxy CONNECT timed out')));
    req.on('connect', (res, socket) => {
      if (res.statusCode === 200) return resolve(socket);
      socket.destroy();
      reject(new Error(`proxy CONNECT failed: HTTP ${res.statusCode}`));
    });
    req.on('error', reject);
    req.end();
  });
}

function decompress(res) {
  const enc = String(res.headers['content-encoding'] || '').trim().toLowerCase();
  const make = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress }[enc];
  if (!make) return res;
  const stream = make({ finishFlush: zlib.constants.Z_SYNC_FLUSH });
  res.pipe(stream);
  res.on('error', (e) => stream.destroy(e));
  return stream;
}

async function once(url, { method, headers, body, proxy, timeout, maxBytes, signal }) {
  const u = new URL(url);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`unsupported URL scheme ${u.protocol}`);
  const timeoutMs = timeout * 1000;
  const hdrs = {};
  const set = (k, v) => {
    for (const key of Object.keys(hdrs)) if (key.toLowerCase() === k.toLowerCase()) delete hdrs[key];
    hdrs[k] = v;
  };
  set('Accept-Encoding', 'identity');
  for (const [k, v] of Object.entries(headers || {})) set(k, String(v));
  if (body != null) set('Content-Length', String(Buffer.byteLength(body)));
  const via = proxy ? new URL(proxy) : null;
  let opts;
  if (via && u.protocol === 'http:') { // plain HTTP through a proxy: absolute URL in the request line
    opts = { host: via.hostname, port: via.port || 80, path: u.href, agent: false, headers: { ...hdrs, Host: u.host, ...proxyAuth(via) } };
  } else if (via) { // HTTPS through a proxy: CONNECT tunnel, then TLS over it
    const socket = await tunnel(via, u, timeoutMs, signal);
    const servername = net.isIP(u.hostname.replace(/^\[|\]$/g, '')) ? undefined : u.hostname;
    opts = { host: u.hostname, port: u.port || 443, path: u.pathname + u.search, headers: hdrs,
      createConnection: () => tls.connect({ socket, servername, ALPNProtocols: ['http/1.1'] }) };
  } else {
    opts = { host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || undefined, path: u.pathname + u.search, headers: hdrs, agent: agents[u.protocol] };
  }
  const mod = u.protocol === 'https:' && !(via && u.protocol === 'http:') ? https : http;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, v) => { if (!settled) { settled = true; clearTimeout(deadline); fn(v); } };
    const req = mod.request({ ...opts, method, signal });
    // Inactivity timeout like urllib's, plus a hard cap so a server that drips bytes cannot hold a worker forever.
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out after ${timeout}s`)));
    const deadline = setTimeout(() => req.destroy(new Error(`timed out after ${timeout * 2}s`)), timeoutMs * 2);
    req.on('error', (e) => finish(reject, e));
    req.on('response', (res) => {
      const out = { status: res.statusCode, headers: res.headers, url: u.href, body: Buffer.alloc(0) };
      if (method === 'HEAD' || res.statusCode === 204 || res.statusCode === 304) {
        res.resume();
        res.on('end', () => finish(resolve, out));
        res.on('error', () => finish(resolve, out));
        return;
      }
      const stream = decompress(res);
      const chunks = [];
      let size = 0;
      stream.on('data', (c) => {
        chunks.push(c);
        size += c.length;
        if (size >= maxBytes) { // enough to decide: stop reading
          out.body = Buffer.concat(chunks).subarray(0, maxBytes);
          finish(resolve, out);
          res.destroy();
          if (stream !== res) stream.destroy();
        }
      });
      stream.on('end', () => { out.body = Buffer.concat(chunks); finish(resolve, out); });
      stream.on('error', (e) => { // a broken or truncated body still tells us something; keep what arrived
        if (chunks.length) { out.body = Buffer.concat(chunks); finish(resolve, out); } else finish(reject, e);
      });
      res.on('aborted', () => { out.body = Buffer.concat(chunks); finish(resolve, out); });
    });
    req.end(body ?? undefined);
  });
}

/**
 * One HTTP request. Never throws for HTTP error codes: the status is the answer.
 * followRedirects follows 301/302/303/307/308 like urllib (GET/HEAD; POST only on 301-303, as GET); otherwise
 * the 3xx response itself is returned.
 */
export async function request(url, {
  method = 'GET', headers = {}, body = null, proxy = null, timeout = 20, followRedirects = true,
  maxBytes = MAX_BODY, signal,
} = {}) {
  let m = method.toUpperCase();
  let b = body;
  let h = { ...headers };
  for (let hops = 0; ; hops++) {
    const res = await once(url, { method: m, headers: h, body: b, proxy: proxyFor(url, proxy), timeout, maxBytes, signal });
    const loc = res.headers.location;
    if (!followRedirects || !REDIRECTS.has(res.status) || !loc || hops >= 10) return res;
    const keepsMethod = m === 'GET' || m === 'HEAD';
    if (!(keepsMethod || (m === 'POST' && res.status <= 303))) return res;
    const next = new URL(loc.replace(/ /g, '%20'), url);
    if (next.protocol !== 'http:' && next.protocol !== 'https:') return res;
    url = next.href;
    m = m === 'HEAD' ? 'HEAD' : 'GET';
    b = null;
    h = Object.fromEntries(Object.entries(h).filter(([k]) => !['content-length', 'content-type'].includes(k.toLowerCase())));
  }
}

/** GET a text resource; throws on network errors and non-2xx answers. */
export async function fetchText(url, proxy, timeout = 30) {
  const res = await request(url, { headers: { 'User-Agent': UA }, proxy, timeout, maxBytes: Infinity });
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP Error ${res.status}`);
  return decodeText(res.body);
}

// --------------------------------------------------------------------------------------------- Text

/** UTF-8 (with or without BOM) or UTF-16 with BOM (PowerShell 5.1 '>' / Out-File). Throws on anything else. */
export function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  return new TextDecoder('utf-8', { fatal: true }).decode(buf); // strips a BOM
}

/** Python's str.splitlines(). */
export function splitLines(text) {
  const lines = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** urllib.parse.quote(s, safe=''): everything but A-Z a-z 0-9 _ . - ~ is percent-encoded. */
export function quote(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function fill(obj, user) {
  if (typeof obj === 'string') return obj.split('{}').join(user); // not replace(): '$&' in a name must stay literal
  if (Array.isArray(obj)) return obj.map((v) => fill(v, user));
  if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fill(v, user)]));
  return obj;
}

const regexCache = new Map();
/** Compile a Python-flavoured regexCheck: (?P<n>...), (?i), \A, \Z, and Unicode-aware \w like Python's. Throws if invalid. */
export function pyRegex(src) {
  if (regexCache.has(src)) return regexCache.get(src);
  let flags = '';
  let s = src.replace(/^\(\?([aiLmsux]+)\)/, (_, f) => { if (f.includes('i')) flags += 'i'; if (f.includes('s')) flags += 's'; if (f.includes('m')) flags += 'm'; return ''; });
  let out = '';
  let inClass = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      const n = s[i + 1];
      i++;
      if (n === 'w') out += inClass ? 'A-Za-z0-9_\\u00AA-\\uFFFF' : '[A-Za-z0-9_\\u00AA-\\uFFFF]';
      else if (n === 'W' && !inClass) out += '[^A-Za-z0-9_\\u00AA-\\uFFFF]';
      else if (n === 'A' && !inClass) out += '^';
      else if (n === 'Z' && !inClass) out += '$';
      else out += c + n;
      continue;
    }
    if (c === '[' && !inClass) { inClass = true; out += c; if (s[i + 1] === '^') { out += '^'; i++; } if (s[i + 1] === ']') { out += '\\]'; i++; } continue; }
    if (c === ']' && inClass) inClass = false;
    if (!inClass && s.startsWith('(?P<', i)) { out += '(?<'; i += 3; continue; }
    if (!inClass && s.startsWith('(?P=', i)) { const end = s.indexOf(')', i); out += `\\k<${s.slice(i + 4, end)}>`; i = end; continue; }
    out += c;
  }
  const rx = new RegExp(out, flags);
  regexCache.set(src, rx);
  return rx;
}

function netloc(template) {
  const m = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]*)/.exec(template);
  return m ? m[1] : '';
}

/**
 * False if the site cannot have this username: its regexCheck fails, or the name goes into the hostname
 * ({}.example.com) and is not a valid subdomain label (e.g. contains '.' or '_'). Throws on a malformed entry.
 */
export function allowed(info, user) {
  const rx = info.regexCheck;
  if (rx && !pyRegex(rx).test(user)) return false;
  const templates = [info.url, info.urlProbe || info.url];
  if (templates.some((t) => netloc(String(t)).includes('{}')) && !HOST_LABEL.test(user)) return false;
  return true;
}

// -------------------------------------------------------------------------------------------- Probe

/** Never throws: a malformed site entry in the live list must not stop the whole run. */
export async function probe(site, info, user, args, signal) {
  const row = { username: user, site, url: '', status: '', http: '', ms: '', context: '', source: info.source || '' };
  try {
    return await check(info, user, args, row, signal);
  } catch (e) {
    return Object.assign(row, { status: 'UNKNOWN', context: `site entry error: ${e.name}: ${e.message}`.slice(0, 200) });
  }
}

const asList = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const isRedirect = (c) => REDIRECTS.has(Number(c));

/** WhatsMyName's strip_bad_char: characters a site drops from usernames. */
function strip(user, chars) {
  return chars ? [...user].filter((c) => !chars.includes(c)).join('') : user;
}

/**
 * Site entries use Sherlock's fields (url, urlProbe, errorType, errorMsg, errorCode, regexCheck, headers,
 * request_method, request_payload) plus optional ones the other lists need:
 * presenceStrs (a profile page must contain one), claimCode (a profile answers exactly this status),
 * noRedirect, errorPages ({text: reason}: a page that is an error, not an answer), stripChars, source.
 */
export async function check(info, user, args, row, signal) {
  const u = strip(user, info.stripChars);
  const quoted = quote(u); // non-ASCII names (josé, γιώργος) must be percent-encoded
  row.url = fill(info.url, quoted);
  if (!allowed(info, u)) {
    row.status = 'ILLEGAL'; // site cannot have this username: not requested
    return row;
  }
  const types = asList(info.errorType);
  const method = info.request_method || (types.length === 1 && types[0] === 'status_code' ? 'HEAD' : 'GET');
  const headers = { 'User-Agent': UA, ...(info.headers || {}) };
  let body = null;
  if (typeof info.request_payload === 'string') { // sent as written; JSON-escape the name inside JSON text
    body = fill(info.request_payload, /^\s*[[{]/.test(info.request_payload) ? JSON.stringify(u).slice(1, -1) : u);
  } else if (info.request_payload != null) {
    body = JSON.stringify(fill(info.request_payload, u));
    headers['Content-Type'] = 'application/json';
  }
  const start = performance.now();
  let res;
  try {
    res = await request(fill(info.urlProbe || info.url, quoted), {
      method, headers, body, proxy: args.proxy, timeout: args.timeout ?? 20,
      followRedirects: !types.includes('response_url') && !info.noRedirect, signal,
    });
  } catch (e) {
    return Object.assign(row, { status: 'UNKNOWN', context: `${e.code || e.name}: ${e.message}`.slice(0, 200) });
  }
  const code = res.status;
  Object.assign(row, { http: code, ms: Math.round(performance.now() - start) });
  const text = res.body.toString('utf8');
  const codes = asList(info.errorCode);
  // Blocked or broken answers say nothing about the profile (HEAD bodies are empty, so check codes too).
  if (!codes.includes(code) && (code === 403 || code === 429 || code >= 500)) {
    return Object.assign(row, { status: 'WAF', context: `blocked or failing: HTTP ${code}` });
  }
  if (WAF.some((w) => text.includes(w))) return Object.assign(row, { status: 'WAF', context: 'bot challenge page' });
  for (const [needle, why] of Object.entries(info.errorPages || {})) {
    if (needle && text.includes(needle)) return Object.assign(row, { status: 'WAF', context: `site error: ${why}`.slice(0, 200) });
  }
  if (!types.length || !types.every((t) => ['message', 'status_code', 'response_url'].includes(t))) {
    return Object.assign(row, { status: 'UNKNOWN', context: `unknown errorType ${JSON.stringify(types)}` });
  }
  const ok2xx = code >= 200 && code < 300;
  const okCode = info.claimCode != null ? code === Number(info.claimCode) : ok2xx;
  const presence = asList(info.presenceStrs);
  const present = !presence.length || presence.some((p) => text.includes(p));
  let status = null;
  if (types.includes('message')) { // only a normal page can be a profile; an error text in it means "no such user"
    const msgs = asList(info.errorMsg);
    status = okCode && present && !msgs.some((m) => text.includes(m)) ? 'CLAIMED' : 'AVAILABLE';
  }
  if (types.includes('status_code') && status !== 'AVAILABLE') status = codes.includes(code) || !okCode ? 'AVAILABLE' : 'CLAIMED';
  if (types.includes('response_url') && status !== 'AVAILABLE') status = ok2xx && present ? 'CLAIMED' : 'AVAILABLE'; // redirects are off
  row.status = status;
  return row;
}

// ------------------------------------------------------------------------------------------ Sources

const swap = (obj, from, to) => (typeof obj === 'string' ? obj.split(from).join(to)
  : Array.isArray(obj) ? obj.map((v) => swap(v, from, to))
    : obj && typeof obj === 'object' ? Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, swap(v, from, to)])) : obj);

/** Which list a parsed JSON file is: WhatsMyName has a "sites" array, Maigret "sites" + "engines" objects. */
export function detectFormat(json) {
  if (Array.isArray(json?.sites)) return 'whatsmyname';
  if (json?.sites && typeof json.sites === 'object' && json.engines) return 'maigret';
  return 'sherlock';
}

export function fromSherlock(json, excluded = new Set()) {
  const out = {};
  for (const [name, info] of Object.entries(json)) {
    if (name === '$schema' || excluded.has(name)) continue;
    if (!info || typeof info !== 'object' || Array.isArray(info) || !('url' in info) || !('errorType' in info)) continue;
    out[name] = { ...info, source: 'sherlock' };
  }
  return out;
}

const SEARCH_PARAM = /^(q|query|search|s|term|keywords?|text)$/i;
const ACCOUNT_WORDS = /member|user|author|account|profile|people/i;

/**
 * True when a profile URL template is a general search page: the username goes into a search query that is not a
 * member or user search (archive.org's search.php?query={}, Zenodo's search?q={}). A hit there means "the name
 * appears somewhere", not "this account exists", so such entries are left out unless --site asks for them.
 * Forum checks such as search.php?author={} or member searches are account checks and are kept.
 */
export function isSearchUrl(template) {
  let url;
  try {
    url = new URL(String(template).split('{}').join('athar'));
  } catch {
    return false;
  }
  if (ACCOUNT_WORDS.test(url.pathname + url.search)) return false;
  for (const [name, value] of url.searchParams) {
    if (value.includes('athar') && SEARCH_PARAM.test(name)) return true;
  }
  return false;
}

/** WhatsMyName: a profile answers e_code AND contains e_string; m_code is the "missing" answer. */
export function fromWhatsMyName(json, { keepSearch = false } = {}) {
  const out = {};
  for (const s of json.sites || []) {
    if (!s || typeof s !== 'object' || !s.name || !s.uri_check || s.valid === false) continue;
    if (!keepSearch && isSearchUrl(swap(s.uri_pretty || s.uri_check, '{account}', '{}'))) continue;
    const info = {
      url: swap(s.uri_pretty || s.uri_check, '{account}', '{}'),
      urlProbe: swap(s.uri_check, '{account}', '{}'),
      errorType: 'message',
      presenceStrs: asList(s.e_string),
      claimCode: s.e_code,
      errorCode: asList(s.m_code),
      isNSFW: /nsfw/i.test(String(s.cat || '')),
      source: 'whatsmyname',
    };
    if (s.post_body) Object.assign(info, { request_method: 'POST', request_payload: swap(s.post_body, '{account}', '{}') });
    if (s.headers) info.headers = s.headers;
    if (s.strip_bad_char) info.stripChars = s.strip_bad_char;
    if (isRedirect(s.e_code) || isRedirect(s.m_code)) info.noRedirect = true;
    out[s.name] = info;
  }
  return out;
}

const ADULT = new Set(['porn', 'erotic', 'webcam']);
const isAdult = (s) => (s.tags || []).some((t) => ADULT.has(t));

/** A Maigret URL template with {urlMain}, {urlSubpath} and {username} filled in ({} for the username). */
function mtpl(s, t) {
  const main = String(s.urlMain || '').replace(/\/+$/, '');
  return String(t).split('{urlMain}').join(main).split('{urlSubpath}').join(s.urlSubpath || '').split('{username}').join('{}');
}

/**
 * Maigret: engine templates are merged in, only username sites over http(s) that need no token are kept,
 * ranked by popularity (alexaRank); `top` > 0 keeps the first `top`. With `nsfw`, every adult site is kept too,
 * however far down the ranking, so that adult sites are searched in full rather than only the most popular few.
 */
export function fromMaigret(json, top = DEFAULT_TOP, { keepSearch = false, nsfw = false } = {}) {
  const engines = json.engines || {};
  const list = [];
  for (const [name, raw] of Object.entries(json.sites || {})) {
    if (!raw || typeof raw !== 'object') continue;
    const s = { ...(engines[raw.engine]?.site || {}), ...raw };
    if (s.disabled || s.activation || (s.type && s.type !== 'username') || (s.protocol && !/^https?$/.test(s.protocol))) continue;
    if (!s.url || !['message', 'status_code', 'response_url'].includes(s.checkType)) continue;
    if (!keepSearch && isSearchUrl(mtpl(s, s.url))) continue;
    list.push([name, s]);
  }
  const rank = (s) => (Number(s.alexaRank) > 0 ? Number(s.alexaRank) : Infinity);
  list.sort((a, b) => rank(a[1]) - rank(b[1]));
  const out = {};
  const kept = top > 0 ? [...list.slice(0, top), ...(nsfw ? list.slice(top).filter(([, s]) => isAdult(s)) : [])] : list;
  for (const [name, s] of kept) {
    const tpl = (t) => mtpl(s, t);
    const info = {
      url: tpl(s.url),
      urlMain: s.urlMain,
      errorType: s.checkType,
      request_method: s.requestHeadOnly ? 'HEAD' : String(s.requestMethod || 'GET').toUpperCase(),
      isNSFW: isAdult(s),
      source: 'maigret',
    };
    if (s.urlProbe) info.urlProbe = tpl(s.urlProbe);
    if (s.absenceStrs?.length) info.errorMsg = s.absenceStrs;
    if (s.presenseStrs?.length) info.presenceStrs = s.presenseStrs;
    if (s.regexCheck) info.regexCheck = s.regexCheck;
    if (s.headers) info.headers = s.headers;
    if (s.requestPayload != null) info.request_payload = swap(s.requestPayload, '{username}', '{}');
    if (s.ignore403) info.errorCode = [403];
    if (s.errors && typeof s.errors === 'object') info.errorPages = s.errors;
    out[name] = info;
  }
  return out;
}

/** The platform a site entry points at: its profile host (and port) without 'www.' and without a '{}.' label. */
export function hostKey(info) {
  const host = netloc(String(info.url || '')).toLowerCase().replace(/^\{\}\./, '').replace(/^www\./, '');
  return host || null;
}

/**
 * Merge converted lists in priority order. A platform (hostKey) already covered by an earlier list is skipped;
 * a name already taken by another platform gets the list's label appended.
 */
export function mergeSources(lists) {
  const sites = {};
  const hosts = new Set();
  for (const [source, entries] of lists) {
    const added = new Set();
    for (const [name, info] of Object.entries(entries)) {
      const host = hostKey(info);
      if (host && hosts.has(host) && !added.has(host)) continue;
      let n = name;
      if (n in sites) n = `${name} (${SOURCES[source]?.label || source})`;
      if (n in sites) continue;
      sites[n] = info;
      if (host) added.add(host);
    }
    for (const h of added) hosts.add(h);
  }
  return sites;
}

/** 'sherlock,wmn' / ['maigret'] / 'all' -> canonical source names in priority order. */
export function parseSources(value) {
  const names = asList(value).flatMap((v) => String(v).split(',')).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const wanted = new Set();
  for (const n of names) {
    const c = SOURCE_ALIASES[n] || n;
    if (c === '*') Object.keys(SOURCES).forEach((k) => wanted.add(k));
    else if (c in SOURCES) wanted.add(c);
    else throw new UsageError(`argument --source: unknown list '${n}' (choose from ${Object.keys(SOURCES).join(', ')}, all)`);
  }
  return Object.keys(SOURCES).filter((k) => wanted.has(k));
}

// -------------------------------------------------------------------------------------- Calibration

/** Some sites answer differently for names with '.', '_' or '-', so calibrate per separator set. */
export function shape(user) {
  return [...new Set((user.match(SEP_ALL) || []).join(''))].sort().join('');
}

function randomLetters(n) {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(97 + crypto.randomInt(26));
  return s;
}

/**
 * A random username with the same separators as `user` that the site allows (null if impossible).
 * keepFirst keeps the first word: 'bill.gates' -> 'bill.qzwxvkpl'.
 */
export function randomLike(user, info, keepFirst = false) {
  const parts = user.split(SEP_SPLIT);
  const first = parts.findIndex((p) => p && !SEP_FULL.test(p));
  for (const grow of [true, false]) { // longer random parts are safer from real accounts; fall back to same length
    const u = parts.map((p, i) => (!p || SEP_FULL.test(p) || (keepFirst && i === first)
      ? p : randomLetters(grow ? Math.max([...p].length, 8) : [...p].length))).join('');
    try {
      if (allowed(info, u)) return u;
    } catch {
      return null; // malformed site entry (bad regexCheck, ...): no control request
    }
  }
  return null;
}

export const key = (site, sh) => `${site}\n${sh}`;

/**
 * key(site, shape) -> random username to probe. Per pair, the first username of that shape the site can mimic:
 * one it cannot (e.g. too long for its regexCheck) must not leave the shape uncalibrated.
 */
export function planCalibration(users, sites) {
  const plan = new Map();
  for (const [s, info] of Object.entries(sites)) {
    for (const u of users) {
      const k = key(s, shape(u));
      if (plan.has(k)) continue;
      const ru = randomLike(u, info);
      if (ru) plan.set(k, ru);
    }
  }
  return plan;
}

// --------------------------------------------------------------------------------------------- Pool

/** A unit of work with a Future-like state: done / cancelled / result. */
export class Job {
  constructor(fn) {
    this.fn = fn;
    this.done = false;
    this.cancelled = false;
    this.result = undefined;
    this.callbacks = [];
  }

  static resolved(result) {
    const j = new Job(null);
    j.finish(result);
    return j;
  }

  get settled() { return this.done || this.cancelled; }

  onSettled(cb) { if (this.settled) cb(this); else this.callbacks.push(cb); }

  wait() { return new Promise((resolve) => this.onSettled(resolve)); }

  finish(result) {
    if (this.settled) return;
    this.done = true;
    this.result = result;
    for (const cb of this.callbacks.splice(0)) cb(this);
  }

  cancel() {
    if (this.settled) return false;
    this.cancelled = true;
    for (const cb of this.callbacks.splice(0)) cb(this);
    return true;
  }
}

/** FIFO worker pool: at most `size` jobs run at once. shutdown() cancels queued and running jobs. */
export class Pool {
  constructor(size) {
    this.size = Math.max(1, size | 0);
    this.queue = [];
    this.running = new Set();
    this.closed = false;
    this.controller = new AbortController();
  }

  submit(fn) {
    const job = new Job(fn);
    if (this.closed) job.cancel();
    else { this.queue.push(job); this.pump(); }
    return job;
  }

  pump() {
    while (!this.closed && this.running.size < this.size && this.queue.length) {
      const job = this.queue.shift();
      if (job.settled) continue;
      this.running.add(job);
      Promise.resolve()
        .then(() => job.fn(this.controller.signal))
        .then((r) => job.finish(r), (e) => job.finish({ status: 'UNKNOWN', context: String(e) }))
        .finally(() => { this.running.delete(job); this.pump(); });
    }
  }

  shutdown() {
    this.closed = true;
    for (const job of this.queue.splice(0)) job.cancel();
    for (const job of this.running) job.cancel();
    this.controller.abort();
  }
}

// ------------------------------------------------------------------------------------------ Running

/**
 * Collect results as they finish: potential hits through onClaimed, progress through onProgress every
 * `interval` ms and once at the end. Progress counts calibration requests too. Resolves when all settled.
 */
export function track(jobs, rows, calibration = [], { onClaimed, onProgress, interval = 5000 } = {}) {
  const jobSet = new Set(jobs);
  const all = [...jobs, ...calibration];
  const total = all.length;
  return new Promise((resolve) => {
    if (!total) return resolve();
    let finished = 0; // settled, including cancelled after an interrupt
    let completed = 0; // actually answered: what progress shows
    let hits = 0;
    const start = performance.now();
    const report = () => {
      const n = completed;
      const rate = n / Math.max((performance.now() - start) / 1000, 0.001);
      onProgress?.({ n, total, rate, eta: n ? Math.floor((total - n) / rate) : null, hits });
    };
    const timer = setInterval(report, interval);
    for (const job of all) {
      job.onSettled((j) => {
        finished++;
        if (j.done) completed++;
        if (jobSet.has(j) && j.done) {
          rows.push(j.result);
          if (j.result.status === 'CLAIMED') {
            hits++;
            onClaimed?.(j.result);
          }
        }
        if (finished === total) {
          clearInterval(timer);
          report();
          resolve();
        }
      });
    }
  });
}

export function calibrationClaimed(calib, site, sh) {
  const f = calib.get(key(site, sh));
  return Boolean(f && f.done && f.result.status === 'CLAIMED');
}

/**
 * Final statuses after the run. A hit stays CLAIMED only if its calibration and (for names with separators)
 * its prefix recheck both completed and passed. Returns how many hits moved to UNKNOWN.
 */
export function settle(rows, rechecks, calib, handled, interrupted) {
  let unverified = 0;
  const unconfirm = (r, why) => {
    if (r.status === 'CLAIMED') { // each hit counts once
      Object.assign(r, { status: 'UNKNOWN', context: why });
      unverified++;
    }
  };
  for (const [r, ru, f] of rechecks) {
    if (!f.done) unconfirm(r, 'interrupted before the prefix recheck');
    else if (f.result.status === 'CLAIMED') {
      if (r.status === 'CLAIMED') Object.assign(r, { status: 'UNRELIABLE', context: `site also 'finds' ${ru}` });
    } else if (f.result.status !== 'AVAILABLE') unconfirm(r, `prefix recheck inconclusive (${f.result.status})`);
  }
  for (const r of rows) {
    if ((r.status === 'CLAIMED' || r.status === 'AVAILABLE') && calibrationClaimed(calib, r.site, shape(r.username))) {
      Object.assign(r, { status: 'UNRELIABLE', context: 'random username of the same shape also reported as existing' });
    }
  }
  if (interrupted) {
    for (const r of rows) {
      const f = calib.get(key(r.site, shape(r.username)));
      if (f && !f.done) unconfirm(r, 'interrupted before calibration');
      else if (shape(r.username) && !handled.has(r)) unconfirm(r, 'interrupted before the prefix recheck');
    }
  }
  return unverified;
}

export function findingsNote(interrupted, checked, total, unverified) {
  const moved = unverified ? `${unverified} unconfirmed hits moved to UNKNOWN` : '';
  if (interrupted) return ` PARTIAL: ${checked}/${total} checked${moved ? `, ${moved}` : ''}`;
  return moved ? ` ${moved}` : '';
}

const fmtEta = (s) => `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;

export function progressLine({ n, total, rate, eta, hits }) {
  return `progress ${n}/${total} (${Math.floor((n * 100) / total)}%)  ${rate.toFixed(0)} req/s  `
    + `ETA ${eta == null ? '?' : fmtEta(eta)}  potential findings ${hits}`;
}

/**
 * Run a whole check: calibration, every username on every site, prefix rechecks for separated hits, settle.
 * Callbacks: onStart({users, sites, calibration}), onHit(row, {unreliable}), onProgress(p). `stop` (AbortSignal) interrupts.
 * Resolves to {rows, interrupted, unverified, total}.
 */
export async function runCheck(users, sites, { workers = 20, timeout = 20, proxy = null, stop, onStart, onHit, onProgress, interval } = {}) {
  const args = { timeout, proxy };
  const pool = new Pool(workers);
  const calib = new Map();
  for (const [k, ru] of planCalibration(users, sites)) {
    const site = k.slice(0, k.lastIndexOf('\n'));
    calib.set(k, pool.submit((signal) => probe(site, sites[site], ru, args, signal)));
  }
  const jobs = [];
  for (const u of users) for (const [s, info] of Object.entries(sites)) jobs.push(pool.submit((signal) => probe(s, info, u, args, signal)));
  onStart?.({ users: users.length, sites: Object.keys(sites).length, calibration: calib.size, total: jobs.length });

  let interrupted = false;
  const onStop = () => { interrupted = true; pool.shutdown(); };
  if (stop?.aborted) onStop();
  else stop?.addEventListener('abort', onStop, { once: true });

  // Some sites resolve 'bill.<anything>' to the account 'bill'. As each separated hit arrives, re-probe it
  // with the first word kept and the rest random; if that is "found" too, the hit means nothing.
  const rechecks = []; // [row, random name, job]
  const handled = new Set();
  const queueRecheck = (r) => {
    const sh = shape(r.username);
    onHit?.(r, { unreliable: calibrationClaimed(calib, r.site, sh) }); // already known to "find" made-up names too
    if (sh && !calibrationClaimed(calib, r.site, sh)) { // no separator, or site already unreliable
      const ru = randomLike(r.username, sites[r.site], true);
      if (ru && ru !== r.username) rechecks.push([r, ru, pool.submit((signal) => probe(r.site, sites[r.site], ru, args, signal))]);
    }
    handled.add(r); // last: an interrupt before this leaves the hit unconfirmed (see settle)
  };

  const rows = [];
  await track(jobs, rows, [...calib.values()], { onClaimed: queueRecheck, onProgress, interval });
  await Promise.all(rechecks.map(([, , f]) => f.wait()));
  stop?.removeEventListener('abort', onStop);
  pool.shutdown();

  const unverified = settle(rows, rechecks, calib, handled, interrupted);
  rows.sort((a, b) => (a.username < b.username ? -1 : a.username > b.username ? 1
    : a.site.toLowerCase() < b.site.toLowerCase() ? -1 : a.site.toLowerCase() > b.site.toLowerCase() ? 1 : 0));
  return { rows, interrupted, unverified, total: jobs.length };
}

// ------------------------------------------------------------------------------------------- Inputs

export function cacheDir() {
  return process.env.ATHAR_CACHE || path.join(os.tmpdir(), 'athar-cache');
}

/** A site list: from the cache when younger than 12 h (unless refresh), else downloaded and cached. */
export async function fetchList(url, { proxy, refresh = false, timeout = 60 } = {}) {
  const file = path.join(cacheDir(), `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}.json`);
  if (!refresh) {
    try {
      if (Date.now() - fs.statSync(file).mtimeMs < CACHE_TTL) return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { /* not cached */ }
  }
  const text = await fetchText(url, proxy, timeout);
  const json = JSON.parse(text);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, 'utf8');
  } catch { /* a read-only temp dir only costs a download next time */ }
  return json;
}

/**
 * The sites to check. Offline with --data (each file's format is detected); otherwise the chosen lists are
 * downloaded (Sherlock's false-positive exclusions too, unless --site is given). Filters: --site, --nsfw, search pages.
 */
export async function loadSites({ data = [], site = [], nsfw = false, proxy = null, source, top = DEFAULT_TOP, refresh = false } = {}, warn = () => {}) {
  const lists = [];
  const opts = { keepSearch: site.length > 0, nsfw }; // --site also overrides the search-page filter
  const files = asList(data);
  if (files.length) {
    for (const f of files) {
      const json = JSON.parse(decodeText(fs.readFileSync(f)));
      const kind = detectFormat(json);
      lists.push([kind, kind === 'whatsmyname' ? fromWhatsMyName(json, opts) : kind === 'maigret' ? fromMaigret(json, top, opts) : fromSherlock(json)]);
    }
  } else {
    const chosen = source ? parseSources(source) : Object.keys(SOURCES);
    for (const name of chosen) {
      let json = null;
      for (const url of SOURCES[name].urls) {
        try {
          json = await fetchList(url, { proxy, refresh });
          break;
        } catch (e) {
          warn(`warning: ${SOURCES[name].label} site list unavailable at ${url}: ${e.message}`);
        }
      }
      if (!json) continue;
      if (name === 'sherlock') {
        let excluded = new Set();
        if (!site.length) { // --site overrides exclusions
          try {
            excluded = new Set(splitLines(await fetchText(EXCLUSIONS, proxy, 10)).map((l) => l.trim()).filter(Boolean));
          } catch {
            warn('warning: exclusions list unavailable');
          }
        }
        lists.push([name, fromSherlock(json, excluded)]);
      } else lists.push([name, name === 'whatsmyname' ? fromWhatsMyName(json, opts) : fromMaigret(json, top, opts)]);
    }
    if (!lists.length) throw new UsageError('error: could not download any site list; pass a saved copy with --data data.json', 1);
  }
  const merged = mergeSources(lists);
  const only = new Set(site.map((s) => s.toLowerCase()));
  const sites = {};
  for (const [name, info] of Object.entries(merged)) {
    if (only.size) {
      if (only.has(name.toLowerCase())) sites[name] = info; // --site also overrides the NSFW filter
    } else if (nsfw || !info.isNSFW) sites[name] = info;
  }
  return sites;
}

/** One username per line; UTF-8 (with or without BOM) or UTF-16 with BOM (PowerShell 5.1 '>'). */
export function readUsernames(file) {
  return splitLines(decodeText(fs.readFileSync(file)));
}

/** Create <outDir>/.work and record the run's start time once (used for the report's duration). */
export function initWorkdir(outDir) {
  const work = path.join(outDir, '.work');
  fs.mkdirSync(work, { recursive: true });
  const started = path.join(work, 'started');
  if (!fs.existsSync(started)) fs.writeFileSync(started, String(Math.floor(Date.now() / 1000)), 'utf8');
  return started;
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, header = true) {
  const lines = rows.map((r) => FIELDS.map((f) => csvCell(r[f])).join(','));
  if (header) lines.unshift(FIELDS.join(','));
  return lines.map((l) => `${l}\r\n`).join('');
}

// ---------------------------------------------------------------------------------------------- CLI

export class UsageError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

const HELP = `usage: check.mjs [-h] [-f FILE] [--out OUT] [--source LISTS] [--top N] [--data DATA] [--site SITE]
                 [--nsfw] [--proxy PROXY] [--timeout TIMEOUT] [--workers WORKERS] [--append] [--log LOG]
                 [--refresh] [--init OUT] [--version]
                 [usernames ...]

Check usernames against the Sherlock, WhatsMyName and Maigret site lists.

positional arguments:
  usernames            usernames to check

options:
  -h, --help           show this help message and exit
  -f, --file FILE      file with one username per line
  --out OUT            CSV output (default: results.csv)
  --source LISTS       site lists, comma-separated: sherlock, whatsmyname (wmn), maigret, all
                       (default: all)
  --top N              Maigret sites to include, most popular first; 0 = all ~27,000 (default: 500)
  --data DATA          local site list instead of downloading (repeatable; Sherlock, WhatsMyName or
                       Maigret format, detected)
  --site SITE          only this site (repeatable)
  --nsfw               include adult sites: all of them, from every list, beyond --top
  --proxy PROXY        http(s) proxy URL, e.g. http://127.0.0.1:8080
  --timeout TIMEOUT    seconds per request (default: 20)
  --workers WORKERS    parallel requests (default: 20)
  --append             add rows to an existing --out file
  --log LOG            write progress and findings to this file (UTF-8) instead of the console
  --refresh            download the site lists even if a cached copy (12 h) exists
  --init OUT           create OUT/.work, record the start time, and exit
  --version            show program's version number and exit
`;

export function parseCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      file: { type: 'string', short: 'f' },
      out: { type: 'string', default: 'results.csv' },
      data: { type: 'string', multiple: true, default: [] },
      source: { type: 'string', multiple: true, default: [] },
      top: { type: 'string', default: String(DEFAULT_TOP) },
      refresh: { type: 'boolean', default: false },
      site: { type: 'string', multiple: true, default: [] },
      nsfw: { type: 'boolean', default: false },
      proxy: { type: 'string' },
      timeout: { type: 'string', default: '20' },
      workers: { type: 'string', default: '20' },
      append: { type: 'boolean', default: false },
      log: { type: 'string' },
      init: { type: 'string' },
      version: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const timeout = Number(values.timeout);
  const workers = Number.parseInt(values.workers, 10);
  if (!(timeout > 0)) throw new UsageError(`argument --timeout: invalid float value: '${values.timeout}'`);
  if (!(workers > 0)) throw new UsageError(`argument --workers: invalid int value: '${values.workers}'`);
  const top = Number.parseInt(values.top, 10);
  if (!(top >= 0)) throw new UsageError(`argument --top: invalid int value: '${values.top}'`);
  const source = values.source.length ? parseSources(values.source) : Object.keys(SOURCES);
  return { ...values, timeout, workers, top, source, usernames: positionals };
}

export async function main(argv = process.argv.slice(2)) {
  const started = performance.now();
  let args;
  try {
    args = parseCli(argv);
  } catch (e) {
    process.stderr.write(`${HELP.split('\n\n')[0]}\ncheck.mjs: error: ${e.message}\n`);
    return 2;
  }
  if (args.help) { process.stdout.write(HELP); return 0; }
  if (args.version) { process.stdout.write(`check.mjs ${VERSION}\n`); return 0; }
  if (args.init) { process.stdout.write(`${initWorkdir(args.init)}\n`); return 0; }

  let users = [...args.usernames];
  if (args.file) {
    try {
      users.push(...readUsernames(args.file));
    } catch (e) {
      const msg = e instanceof TypeError ? `${args.file} is not UTF-8; save it as UTF-8 (e.g. with your file tool, not Set-Content)` : e.message;
      process.stderr.write(`check.mjs: error: ${msg}\n`);
      return 2;
    }
  }
  users = [...new Set(users.map((u) => u.trim().replace(/^@+/, '')).filter(Boolean))];
  if (!users.length) {
    process.stderr.write(`${HELP.split('\n\n')[0]}\ncheck.mjs: error: no usernames given\n`);
    return 2;
  }

  // PowerShell's '>' would write UTF-16 and wrap stderr lines; write the log ourselves, line by line.
  const logFd = args.log ? fs.openSync(args.log, 'w') : null;
  const out = (s) => (logFd != null ? fs.writeSync(logFd, `${s}\n`) : process.stdout.write(`${s}\n`));
  const err = (s) => (logFd != null ? fs.writeSync(logFd, `${s}\n`) : process.stderr.write(`${s}\n`));

  const outDir = path.dirname(path.resolve(args.out));
  if (fs.existsSync(path.join(outDir, '.work'))) initWorkdir(outDir); // skill layout: keep the start time for the report

  let sites;
  try {
    sites = await loadSites(args, err);
  } catch (e) {
    err(e instanceof UsageError ? e.message : `error: ${e.message}`);
    if (logFd != null) fs.closeSync(logFd);
    closeAgents();
    return e.code === 2 ? 2 : 1;
  }

  const stop = new AbortController();
  let stops = 0;
  let lastStop = 0;
  const onSignal = () => {
    // A terminal's Ctrl-C reaches this process twice when it runs under relaunch(): once from the terminal and once
    // passed on by the parent. Only a second press at least half a second later means "give up now".
    const now = Date.now();
    if (stops && now - lastStop < 500) return;
    lastStop = now;
    if (++stops > 1) process.exit(130); // second Ctrl-C: give up immediately
    err('\ninterrupted: writing partial results');
    stop.abort();
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal); // POSIX: a terminated run still writes what it has

  const result = await runCheck(users, sites, {
    workers: args.workers, timeout: args.timeout, proxy: args.proxy, stop: stop.signal,
    onStart: ({ users: nu, sites: ns, calibration }) => err(`check.mjs ${VERSION}: ${nu} usernames x ${ns} sites (+${calibration} calibration requests)`),
    onHit: (r) => out(`[?] ${r.username.padEnd(20)} ${r.site.padEnd(22)} ${r.url}`),
    onProgress: (p) => err(progressLine(p)),
  });
  process.off('SIGINT', onSignal);
  process.off('SIGTERM', onSignal);
  closeAgents();

  const { rows, interrupted, unverified, total } = result;
  const append = args.append && fs.existsSync(args.out);
  fs[append ? 'appendFileSync' : 'writeFileSync'](args.out, toCsv(rows, !append), 'utf8');
  out(`\nFindings (after calibration):${findingsNote(interrupted, rows.length, total, unverified)}`);
  for (const r of rows) if (r.status === 'CLAIMED') out(`[+] ${r.username.padEnd(20)} ${r.site.padEnd(22)} ${r.url}`);
  const counts = {};
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  err(Object.keys(counts).sort().map((k) => `${k}=${counts[k]}`).join(' '));
  const took = Math.floor((performance.now() - started) / 1000);
  err(`took ${Math.floor(took / 60)}m${String(took % 60).padStart(2, '0')}s`);
  if (logFd != null) fs.closeSync(logFd);
  return interrupted ? 130 : 0;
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
    setTimeout(() => process.exit(code), 3000).unref(); // safety net if a socket lingers
  }, (e) => {
    process.stderr.write(`check.mjs: error: ${e.stack || e}\n`);
    process.exit(1);
  });
}

/**
 * Node resolves host names on libuv's thread pool, which has 4 threads by default. A lookup of a dead domain can hold
 * a thread for 20 s or more (on Windows especially), so a handful of dead sites in the lists stalls every other
 * request. Python's threads have no such limit. The pool size is read when the pool starts, and Node starts it while
 * loading this module, so it cannot be raised from here: run the check in a child process that has
 * UV_THREADPOOL_SIZE from the start. Measured: 32 lookups of dead domains, 177 s with 4 threads, 11 s with 64.
 * The load on each site is unchanged (still --workers requests at a time).
 */
function relaunch() {
  const child = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'], env: { ...process.env, UV_THREADPOOL_SIZE: '64' }, windowsHide: true,
  });
  // Pass on signals sent to this process alone (e.g. kill <pid>). Windows has none to pass on: Ctrl-C reaches the
  // child through the shared console, and kill() there would end it without writing the partial results.
  const forward = (sig) => {
    if (process.platform !== 'win32' && child.exitCode === null && child.signalCode === null) child.kill(sig);
  };
  process.on('SIGINT', forward);
  process.on('SIGTERM', forward);
  child.on('error', () => { // could not start a process: run here, with the smaller pool
    process.off('SIGINT', forward);
    process.off('SIGTERM', forward);
    run();
  });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 128 + (os.constants.signals[signal] || 0) : 1)));
}

/**
 * In the child of relaunch(): stop when the parent is gone, e.g. killed with SIGKILL, so no run is left behind.
 * A run in progress writes its partial results, as on Ctrl-C. (Windows ends the child with the parent anyway.)
 */
function watchParent() {
  if (!process.send) return; // not started with an IPC channel
  process.channel?.unref(); // the channel must not keep this process alive
  process.on('disconnect', () => {
    if (process.listenerCount('SIGINT')) process.emit('SIGINT', 'SIGINT');
    else process.exit(130);
  });
}

if (isMain()) {
  if (process.env.UV_THREADPOOL_SIZE) { // already relaunched, or set by the user
    watchParent();
    run();
  } else relaunch();
}
EOF
node -e 'let b=require(`fs`).readFileSync(process.argv[1]);if(b[0]==239&&b[1]==187&&b[2]==191)b=b.subarray(3);const s=b.toString(`latin1`).split(`\r\n`).join(`\n`).replace(/\n+$/,``)+`\n`;require(`crypto`).createHash(`sha256`).update(s,`latin1`).digest(`hex`)==process.argv[2]||(console.error(process.argv[3]),process.exit(1))' "$WORK/check.mjs" f250199d2f4bf22b5487e5f4e92c4b409c2f01a38bf4506f6569e12d2584588d "error: $WORK/check.mjs was not written verbatim; write it again exactly as shown in this guide"
```

Run it. With the default lists it takes about 1.5 minutes per variant on a home connection (20–25 minutes for 12). Tell the user the estimate before you start, and offer `--source sherlock` (~450 sites, about twice as fast) for a quick first pass. That is longer than many shell tools' default timeout, so run it **in the background** and read progress from the log. **Never kill it** (no `kill`, `taskkill` or tool-side stop); wait for it to finish. If the user wants to stop early, they press Ctrl-C themselves, and the finished rows are still written.

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
node "$WORK/check.mjs" --file "$OUT/usernames.txt" --out "$OUT/results.csv" --log "$OUT/check.log"
```

Use `--log`, not shell redirection. Read progress with:

```bash
OUT="osint/bill-gates"; tail -n 3 "$OUT/check.log"
```

The log shows `[?]` potential findings as they arrive, and every 5 s a line like `progress 4120/13400 (30%)  13 req/s  ETA 11m55s  potential findings 9`. Pass the ETA on to the user. Potential findings can still turn out `UNRELIABLE`; use the final `[+]` list after "Findings (after calibration)". Hits that could not be fully verified (a blocked recheck, or a run stopped with Ctrl-C) move to `UNKNOWN`, and the header says how many. Only a stopped run is marked `PARTIAL`.

Options:

- `--source sherlock,whatsmyname,maigret`: the site lists to use (default: all three, ~1,100 sites). `--source sherlock` (~450 sites) is the quickest.
- `--top 2000`: how many Maigret sites to include, most popular first (default 500; `0` means all ~27,000, which takes hours).
- `--site GitHub --site Reddit`: only those sites. This also overrides the exclusion, NSFW and search-page filters for them.
- `--nsfw`: include adult sites. Use it only when the user asks.
- `--proxy http://host:port`: route everything, site lists included, through a proxy.
- `--data list.json` (repeatable): an offline or pinned site list in any of the three formats.
- `--workers 30`: more parallel requests (default 20). Helps a little on a fast connection; on a slow one it mostly adds timeouts.
- `--append`: add rows to an existing `--out` file, to finish a stopped run with the missing usernames (see Troubleshooting).

| Status | Meaning |
|---|---|
| `CLAIMED` | a profile page answered |
| `AVAILABLE` | no profile |
| `ILLEGAL` | the site cannot have this username (its rules, or not a valid subdomain); not requested |
| `WAF` | blocked: a bot challenge, the site's own error page, or HTTP 403/429/5xx. Recheck in a browser. |
| `UNKNOWN` | network error or timeout |
| `UNRELIABLE` | the site also "found" a random username of the same shape, or the same first word with a random rest (`bill.qzwxvkpl`). Ignore its answer. |

`CLAIMED` means "the site answered differently than it does for a missing user", not "this is the person". Deciding that is step 5's job.

## 4. Browser checks (gate)

Plain HTTP misses login-walled platforms and anything that returned `WAF`. Treat **LinkedIn, Facebook, Instagram, X/Twitter, TikTok and Threads** as browser-only, whatever the CSV says, and use their **people search by name**, not only username URLs (LinkedIn slugs often look like `first-last-1a2b3c`).

First find what is available; look before you ask:

```bash
for b in chromium chromium-browser google-chrome google-chrome-stable firefox msedge; do command -v "$b"; done
for p in "/c/Program Files/Google/Chrome/Application/chrome.exe" "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
         "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" "/c/Program Files/Mozilla Firefox/firefox.exe" \
         "/Applications/Google Chrome.app" "/Applications/Firefox.app" "/Applications/Microsoft Edge.app"; do
  [ -e "$p" ] && echo "$p"
done
npx --no-install playwright --version 2>/dev/null
```

Also check your own tool list for browser tools, with names containing `chrome`, `browser`, `playwright`, `puppeteer` or `browseros`. A desktop browser on its own cannot be automated; it matters only for extension-based tools and for Playwright's `chrome`/`msedge` channels.

Present **only what you found**, with its trade-offs, and let the user choose:

| Option | Signed in? | Trade-off |
|---|---|---|
| Browser extension tools in the user's own browser | yes, as the user | best coverage; lookups come from the user's real accounts |
| A dedicated agent browser (e.g. BrowserOS) | whatever the user signed into | separate profile; the same visibility caveat applies if signed in |
| Playwright or another headless browser | no, unless the user signs in once in a persistent profile | clean, but login walls stay closed |
| None / skip | — | the report lists these sites as unchecked |

Before they choose, tell them that **signed-in visits can be visible to the person**: LinkedIn's "Who viewed your profile" (unless private mode is on), and story or profile views elsewhere. Never sign in, enter credentials or solve CAPTCHAs for the user; ask them to do it.

Record each browser finding as an extra `CLAIMED` (site, URL, username) for step 5.

## 5. Identity verification

Open **only `CLAIMED` profiles** (from the CSV and the browser). For each, read the display name, bio, location, links, follower count, photo, and any work or education. Without a browser, a page's `og:title`, `og:description` and `og:image` meta tags are often enough.

Score each profile against the confirmed brief:

- **high**: the name and at least one independent detail match (city, employer, a link to a known profile, the same photo)
- **medium**: the name or handle matches and nothing contradicts it
- **low**: the handle only, or details conflict

Give a one-line reason for every score. Collect public contact details (emails, phones, websites) **with their source URL**; never guess emails from name patterns.

If profiles reveal new handles (for example linked accounts), propose another round from step 2, with the user's approval.

## 6. Report

Write `"$OUT/report.json"` in this shape. Omit what you don't have; arrays may be empty; values are strings unless shown as numbers.

```json
{
  "lang": "en",
  "subject": {"name": "", "aliases": [], "headline": "", "location": "", "photo": "https://...", "photo_credit": "", "summary": ""},
  "contacts": [{"type": "email|phone|website", "value": "", "source": "https://..."}],
  "profiles": [{"site": "", "url": "", "username": "", "confidence": "high|medium|low", "reason": "",
                "name": "", "bio": "", "location": "", "followers": ""}],
  "experience": [{"title": "", "org": "", "period": "", "source": ""}],
  "education": [{"school": "", "degree": "", "period": "", "source": ""}],
  "variants": [{"username": "", "found": 0}],
  "unchecked": [{"site": "", "username": "", "status": "WAF|UNKNOWN|UNRELIABLE|LOGIN", "url": ""}],
  "method": {"brief": "", "browser": ""}
}
```

- `lang`: the language the page opens in: `en` (default), `ar` (Arabic) or `ckb` (Kurdish Sorani). Use the user's language. Readers can switch at any time.
- `method`: write `brief` and `browser` yourself. The renderer fills in `date`, `duration` (from `$WORK/started`), `bulk_check` (from `check.log`), and `sites`, `variants` and `sources` (from `results.csv`) unless you set them.
- `subject.photo`: the image URL from the most confident profile that has a real photo (an avatar or `og:image`). Skip generated placeholders such as GitHub identicons, Gravatar defaults or initials avatars. The render step downloads it once and embeds it, so the report keeps its photo offline; the URL is kept as `photo_source`. `photo_credit` is optional text shown under the photo.
- `unchecked`: one entry per site, not per row. Blocked sites usually block every variant, so list them together (`"username": "billgates, bill.gates"`, with `"url"` set to the site's main URL).

Write the template and the renderer:

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
cat > "$WORK/template.html" <<'EOF'
<!doctype html>
<html lang="en" dir="ltr" data-scheme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">
<title>Profile report</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%234f46e5'/%3E%3Cpath d='M22 44c-4 0-6-3-5-7s4-6 7-5 4 4 3 7-2 5-5 5zm20-6c-3 0-5-3-4-6s4-5 6-4 4 3 3 6-2 4-5 4zM24 27c-2 0-3-2-3-4s2-4 4-3 3 2 2 4-1 3-3 3zm15-8c-2 0-3-2-2-4s2-3 4-2 2 2 2 4-2 2-4 2z' fill='%23fff'/%3E%3C/svg%3E">
<style>
:root{--bg:#f5f6fa;--bg2:#eceff6;--card:#fff;--text:#131722;--muted:#576075;--faint:#8b93a7;--line:#e2e5ee;--line2:#d3d8e4;
--brand:#4f46e5;--brand2:#7c3aed;--brand-soft:#eef0ff;--on-brand:#fff;--high:#15803d;--high-soft:#dcfce7;--med:#b45309;--med-soft:#fef3c7;
--low:#5f6b7e;--low-soft:#eef1f6;--bad:#b91c1c;--bad-soft:#fee2e2;--shadow:0 1px 2px rgba(16,24,40,.05),0 6px 20px rgba(16,24,40,.06);
--r:18px;--r2:12px;--top:60px;
--font:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Arabic","Noto Naskh Arabic","Vazirmatn",Tahoma,"Helvetica Neue",Arial,sans-serif;
--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;color-scheme:light}
[data-scheme=dark]{--bg:#0a0d14;--bg2:#0f131c;--card:#131823;--text:#e9ecf5;--muted:#a5aec3;--faint:#7c859b;--line:#232a39;--line2:#2e3648;
--brand:#8f90fa;--brand2:#b48cff;--brand-soft:#1c1f3b;--on-brand:#0a0d14;--high:#4ade80;--high-soft:#0f2a1b;--med:#fbbf24;--med-soft:#2c2110;
--low:#9aa7bb;--low-soft:#1a2130;--bad:#f87171;--bad-soft:#2c1517;--shadow:0 1px 2px rgba(0,0,0,.35),0 10px 28px rgba(0,0,0,.28);color-scheme:dark}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:calc(var(--top) + 64px);-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 var(--font);min-height:100vh;-webkit-font-smoothing:antialiased}
:lang(ar) body,:lang(ckb) body,:lang(ar),:lang(ckb){line-height:1.75}
a{color:var(--brand);text-decoration:none;overflow-wrap:anywhere}a:hover{text-decoration:underline}
button,input,select{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px;border-radius:8px}
svg.i{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.skip{position:absolute;inset-inline-start:12px;top:-60px;z-index:50;background:var(--brand);color:var(--on-brand);padding:8px 14px;border-radius:10px}
.skip:focus{top:10px}
/* "no RTL": in Arabic and Kurdish the layout stays left-to-right; each text paragraph still gets its own bidi direction */
[data-plain] body{text-align:left}
[data-plain] :where(th,td,.pop button){text-align:left}
[data-plain] :where(h1,h2,h3,h4,p,li,dt,dd,td,th,label,div,span,a,small,strong,b,button,option,figcaption){unicode-bidi:plaintext}
/* top bar */
.top{position:sticky;top:0;z-index:30;height:var(--top);display:flex;align-items:center;gap:10px;padding:0 max(14px,env(safe-area-inset-left));
background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:saturate(1.4) blur(14px);-webkit-backdrop-filter:saturate(1.4) blur(14px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;min-width:0;margin-inline-end:auto;color:var(--text)}
.brand:hover{text-decoration:none}
.logo{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:none;background:linear-gradient(135deg,var(--brand),var(--brand2));color:#fff;box-shadow:0 4px 12px color-mix(in srgb,var(--brand) 35%,transparent)}
.logo svg{width:20px;height:20px;fill:#fff}
.brand b{font-size:16px;letter-spacing:-.01em}.brand small{display:block;color:var(--muted);font-size:12px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.seg{display:inline-flex;background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:3px;gap:2px}
.seg button{border:0;background:transparent;border-radius:9px;padding:5px 10px;min-width:36px;min-height:32px;cursor:pointer;color:var(--muted);font-size:13px;font-weight:600}
.seg button[aria-pressed=true]{background:var(--card);color:var(--text);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.ibtn{width:40px;height:40px;display:inline-grid;place-items:center;border:1px solid var(--line);background:var(--card);border-radius:12px;cursor:pointer;color:var(--text);flex:none}
.ibtn:hover{border-color:var(--line2);background:var(--bg2)}
.menu{position:relative}
.pop{position:absolute;inset-inline-end:0;top:48px;min-width:250px;background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);padding:6px;z-index:40}
.pop[hidden]{display:none}
.pop button{display:flex;align-items:center;gap:10px;width:100%;border:0;background:transparent;padding:10px 12px;border-radius:10px;cursor:pointer;text-align:start}
.pop button:hover{background:var(--bg2)}
.pop hr{border:0;border-top:1px solid var(--line);margin:6px}
.pop .lbl{font-size:12px;color:var(--muted);padding:6px 12px 2px}
.pop .seg{margin:4px 8px 8px;display:flex}.pop .seg button{flex:1}
/* page */
.demo{display:flex;gap:10px;align-items:center;justify-content:center;background:linear-gradient(90deg,var(--brand-soft),color-mix(in srgb,var(--brand2) 12%,var(--bg)));border-bottom:1px solid var(--line);padding:9px 16px;font-size:13.5px;color:var(--text);text-align:center}
.layout{max-width:1240px;margin:0 auto;padding:22px max(16px,env(safe-area-inset-right)) 40px max(16px,env(safe-area-inset-left));display:grid;grid-template-columns:340px minmax(0,1fr);gap:22px;align-items:start}
aside .stick{position:sticky;top:calc(var(--top) + 18px);display:grid;gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow);padding:20px}
section.card{margin-bottom:18px}
h2{font-size:17px;margin:0;letter-spacing:-.01em;display:flex;align-items:center;gap:9px}
h2 .i{color:var(--brand)}
.sec-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.sec-head .hint{color:var(--muted);font-size:13.5px;margin:4px 0 0;flex-basis:100%}
.count{font-size:12px;font-weight:700;background:var(--bg2);color:var(--muted);border-radius:99px;padding:1px 8px}
.muted{color:var(--muted)}
/* profile hero */
.hero{text-align:center;padding:26px 20px 20px;position:relative;overflow:hidden}
.hero::before{content:"";position:absolute;inset:0 0 auto;height:92px;background:linear-gradient(135deg,var(--brand),var(--brand2));opacity:.9}
.avatar{position:relative;width:112px;height:112px;border-radius:50%;margin:18px auto 0;border:4px solid var(--card);background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;font-size:38px;font-weight:700;object-fit:cover;box-shadow:var(--shadow)}
.credit{font-size:11px;color:var(--faint);margin-top:6px}
.hero h1{font-size:23px;line-height:1.25;margin:12px 0 4px;letter-spacing:-.02em;overflow-wrap:anywhere}
.headline{margin:0 0 6px;color:var(--text)}
.loc{display:inline-flex;align-items:center;gap:6px;color:var(--muted);font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:12px}
.chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--bg2);border-radius:99px;padding:3px 10px;font-size:12.5px;cursor:pointer;color:var(--text);max-width:100%}
.chip:hover{border-color:var(--brand)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:16px}
.stat{background:var(--bg2);border-radius:var(--r2);padding:10px 6px}
.stat b{display:block;font-size:22px;line-height:1.1}
.stat span{font-size:12px;color:var(--muted)}
.stat.high b{color:var(--high)}.stat.medium b{color:var(--med)}
/* contact */
.crow{display:flex;align-items:flex-start;gap:12px;padding:11px 0;border-top:1px solid var(--line)}
.crow:first-of-type{border-top:0;padding-top:0}
.cicon{width:36px;height:36px;border-radius:10px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;flex:none}
.cval{flex:1;min-width:0}
.ctype{font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:700}
:lang(ar) .ctype,:lang(ckb) .ctype{text-transform:none;letter-spacing:0}
.src{font-size:12px;color:var(--muted);margin-top:2px;overflow-wrap:anywhere}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid var(--line);background:var(--card);color:var(--text);border-radius:10px;padding:7px 12px;min-height:36px;cursor:pointer;font-size:13.5px;font-weight:600;white-space:nowrap}
.btn:hover{border-color:var(--brand);color:var(--brand);text-decoration:none}
.btn.sm{padding:4px 8px;min-height:32px;font-size:12.5px}
.btn.icon{padding:0;width:34px;min-height:34px;height:34px}
.btn.primary{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.btn.primary:hover{color:var(--on-brand);filter:brightness(1.08)}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
/* nav */
.nav{display:grid;gap:2px}
.nav a{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;color:var(--muted);font-weight:600;font-size:14px}
.nav a:hover{background:var(--bg2);color:var(--text);text-decoration:none}
.nav a.on{background:var(--brand-soft);color:var(--brand)}
.nav a .count{margin-inline-start:auto}
.tabs{display:none}
/* overview */
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.kpi{border:1px solid var(--line);border-radius:var(--r2);padding:12px 14px;background:linear-gradient(180deg,var(--card),var(--bg2))}
.kpi b{display:block;font-size:26px;line-height:1.15;letter-spacing:-.02em}
.kpi span{font-size:12.5px;color:var(--muted)}
.kpi.high b{color:var(--high)}.kpi.warn b{color:var(--med)}
.dist{margin-top:16px}
.bar{display:flex;height:12px;border-radius:99px;overflow:hidden;background:var(--bg2);gap:2px}
.bar i{display:block;height:100%}
.bar .high{background:var(--high)}.bar .medium{background:var(--med)}.bar .low{background:var(--low)}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px;font-size:13px;color:var(--muted)}
.legend span{display:inline-flex;align-items:center;gap:6px}
.dot{width:10px;height:10px;border-radius:50%;display:inline-block;flex:none}
.dot.high{background:var(--high)}.dot.medium{background:var(--med)}.dot.low{background:var(--low)}
.summary{margin:0;font-size:15.5px}
/* profiles */
.toolbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}
.search{flex:1 1 260px;position:relative}
.search .i{position:absolute;inset-inline-start:12px;top:50%;transform:translateY(-50%);color:var(--faint);pointer-events:none}
.search input{width:100%;height:42px;border:1px solid var(--line);background:var(--bg2);border-radius:12px;padding-inline:38px 12px;outline:0}
.search input:focus{border-color:var(--brand);background:var(--card);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 18%,transparent)}
.search kbd{position:absolute;inset-inline-end:10px;top:50%;transform:translateY(-50%);font:11px var(--mono);border:1px solid var(--line2);border-radius:6px;padding:1px 6px;color:var(--faint)}
select{height:42px;border:1px solid var(--line);background:var(--bg2);border-radius:12px;padding:0 10px;cursor:pointer}
.filters{display:flex;gap:6px;flex-wrap:wrap}
.fchip{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--card);border-radius:99px;padding:6px 12px;min-height:36px;cursor:pointer;font-weight:600;font-size:13.5px;color:var(--muted)}
.fchip[aria-pressed=true]{background:var(--text);border-color:var(--text);color:var(--bg)}
.fchip .n{font-size:12px;opacity:.75}
.shown{font-size:13px;color:var(--muted);margin:-4px 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px}
.pcard{border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:10px;background:var(--card);position:relative;transition:border-color .15s,box-shadow .15s}
.pcard:hover{border-color:var(--line2);box-shadow:var(--shadow)}
.pcard::before{content:"";position:absolute;inset-block:14px;inset-inline-start:-1px;width:3px;border-radius:3px;background:var(--low)}
.pcard.high::before{background:var(--high)}.pcard.medium::before{background:var(--med)}
.phead{display:flex;align-items:center;gap:11px}
.mono{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-weight:800;font-size:17px;flex:none;background:hsl(var(--h) 75% 93%);color:hsl(var(--h) 55% 33%)}
[data-scheme=dark] .mono{background:hsl(var(--h) 35% 20%);color:hsl(var(--h) 75% 78%)}
.ptitle{flex:1;min-width:0}
.ptitle h3{margin:0;font-size:15.5px;line-height:1.3;overflow-wrap:anywhere}
.ptitle .handle{font-size:13px;color:var(--muted);font-family:var(--mono);overflow-wrap:anywhere}
.badge{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:800;padding:3px 9px;border-radius:99px;white-space:nowrap;text-transform:uppercase;letter-spacing:.04em}
:lang(ar) .badge,:lang(ckb) .badge{text-transform:none;letter-spacing:0}
.badge.high{background:var(--high-soft);color:var(--high)}.badge.medium{background:var(--med-soft);color:var(--med)}.badge.low{background:var(--low-soft);color:var(--low)}
.badge.bad{background:var(--bad-soft);color:var(--bad)}
.urlrow{display:flex;align-items:center;gap:6px;background:var(--bg2);border-radius:10px;padding:4px 4px 4px 10px;padding-inline:10px 4px}
.urlrow .u{flex:1;min-width:0;font-size:13px;font-family:var(--mono);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:ltr;unicode-bidi:isolate;text-align:left}
.facts{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:0;font-size:13.5px}
.facts dt{color:var(--muted)}.facts dd{margin:0;overflow-wrap:anywhere}
.why{display:flex;gap:8px;align-items:flex-start;margin:0;font-size:13px;color:var(--muted);background:color-mix(in srgb,var(--bg2) 70%,transparent);border-radius:10px;padding:8px 10px}
.why .i{width:16px;height:16px;margin-top:3px;color:var(--brand)}
.empty{text-align:center;padding:30px 16px;color:var(--muted)}
.empty .i{width:34px;height:34px;color:var(--faint);margin-bottom:6px}
/* timeline */
.tl{position:relative;margin:0;padding:0;list-style:none}
.tl li{position:relative;padding-inline-start:26px;padding-bottom:16px}
.tl li:last-child{padding-bottom:0}
.tl li::before{content:"";position:absolute;inset-inline-start:5px;top:8px;width:12px;height:12px;border-radius:50%;background:var(--card);border:3px solid var(--brand)}
.tl li::after{content:"";position:absolute;inset-inline-start:10px;top:24px;bottom:-4px;width:2px;background:var(--line)}
.tl li:last-child::after{display:none}
.tl strong{display:block}.tl .when{font-size:13px;color:var(--muted)}
/* variants */
.vrow{display:grid;grid-template-columns:minmax(120px,220px) minmax(0,1fr) auto auto;align-items:center;gap:12px;padding:8px 0;border-top:1px solid var(--line)}
.vrow:first-child{border-top:0}
.vname{font-family:var(--mono);font-size:13.5px;overflow-wrap:anywhere}
.vbar{height:8px;background:var(--bg2);border-radius:99px;overflow:hidden}
.vbar i{display:block;height:100%;background:linear-gradient(90deg,var(--brand),var(--brand2));border-radius:99px}
.vn{font-size:12.5px;color:var(--muted);white-space:nowrap}
/* tables */
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:start;padding:10px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.04em}
:lang(ar) th,:lang(ckb) th{text-transform:none;letter-spacing:0}
tr:last-child td{border-bottom:0}
td.u{font-family:var(--mono);font-size:13px;overflow-wrap:anywhere}
.method{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:10px 18px;margin:0}
.method dt{color:var(--muted);font-weight:600}.method dd{margin:0;overflow-wrap:anywhere}
footer{max-width:1240px;margin:0 auto;padding:10px 16px calc(40px + env(safe-area-inset-bottom));color:var(--muted);font-size:13px;display:grid;gap:6px;text-align:center}
footer .row{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap}
.toast{position:fixed;inset-inline:0;bottom:calc(22px + env(safe-area-inset-bottom));margin:auto;width:max-content;max-width:calc(100% - 32px);background:var(--text);color:var(--bg);padding:10px 16px;border-radius:12px;font-weight:600;font-size:14px;box-shadow:var(--shadow);z-index:60;display:flex;gap:8px;align-items:center;transform:translateY(20px);opacity:0;transition:.2s;pointer-events:none}
.toast.on{transform:none;opacity:1}
.totop{position:fixed;inset-inline-end:max(18px,env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));z-index:20;opacity:0;pointer-events:none;transition:.2s;box-shadow:var(--shadow)}
.totop.on{opacity:1;pointer-events:auto}
/* responsive */
@media (max-width:1020px){.layout{grid-template-columns:minmax(0,1fr)}aside .stick{position:static}aside .navcard{display:none}
.tabs{display:flex;gap:6px;overflow-x:auto;position:sticky;top:var(--top);z-index:25;margin:-22px calc(-1 * max(16px,env(safe-area-inset-left))) 16px;padding:10px max(16px,env(safe-area-inset-left));background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--line);scrollbar-width:none}
.tabs::-webkit-scrollbar{display:none}
.tabs a{flex:none;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--card);border-radius:99px;padding:6px 12px;font-size:13.5px;font-weight:600;color:var(--muted)}
.tabs a.on{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.tabs a:hover{text-decoration:none}
.side-top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
}
@media (max-width:720px){.side-top{grid-template-columns:minmax(0,1fr)}.brand small{display:none}.card{padding:16px;border-radius:16px}
.grid{grid-template-columns:minmax(0,1fr)}.vrow{grid-template-columns:minmax(0,1fr) auto;gap:4px 10px}.vrow .vbar{grid-column:1/-1;grid-row:2}
.method{grid-template-columns:minmax(0,1fr);gap:2px}.method dd{margin-bottom:10px}
.rtable thead{display:none}.rtable tr{display:block;border:1px solid var(--line);border-radius:12px;padding:6px 12px;margin-bottom:10px}
.rtable td{display:flex;gap:12px;border:0;padding:6px 0}.rtable td::before{content:attr(data-label);flex:0 0 96px;color:var(--muted);font-size:12.5px;font-weight:600}
.toolbar select{flex:1}.search{flex-basis:100%}}
@media (max-width:420px){.seg button{padding:5px 7px;min-width:30px}.top{gap:6px}.ibtn{width:36px;height:36px}.brand b{font-size:15px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
@media print{.top,.tabs,.toolbar,.navcard,.actions,.totop,.toast,.btn,.demo .btn,.skip{display:none!important}
body{background:#fff;color:#000}.layout{display:block;padding:0}.card{box-shadow:none;break-inside:avoid;border-color:#ccc}.grid{grid-template-columns:1fr 1fr}
.hero::before{display:none}.urlrow a{white-space:normal}}
</style>
</head>
<body>
<a class="skip" href="#main" id="skip">Skip to content</a>
<header class="top">
  <a class="brand" href="#" id="brand"><span class="logo"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M22 50c-5 0-8-4-7-9s5-8 9-7 6 5 5 9-3 7-7 7zm22-8c-4 0-7-4-6-8s5-7 8-6 6 4 5 8-3 6-7 6zM24 30c-3 0-4-3-4-6s3-5 5-4 4 3 3 6-2 4-4 4zm17-9c-3 0-4-3-3-5s3-4 5-3 3 3 2 5-2 3-4 3z"/></svg></span><span><b>Athar</b><small id="brandSub">Profile report</small></span></a>
  <div class="seg" role="group" id="langs"></div>
  <button class="ibtn" type="button" id="themeBtn"></button>
  <div class="menu"><button class="ibtn" type="button" id="menuBtn" aria-haspopup="true" aria-expanded="false"></button><div class="pop" id="menu" hidden></div></div>
</header>
<div id="demo"></div>
<div class="layout"><aside id="side"></aside><main id="main" tabindex="-1"></main></div>
<footer id="foot"></footer>
<button class="ibtn totop" type="button" id="totop"></button>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script id="report-data" type="application/json">__REPORT_DATA__</script>
<script>
'use strict';
const D = JSON.parse(document.getElementById('report-data').textContent);
const I18N = {
  en: {
    title: 'Profile report', skip: 'Skip to content', lang: 'Language', theme: 'Theme', theme_auto: 'System', theme_light: 'Light', theme_dark: 'Dark',
    menu: 'More actions', export_json: 'Download JSON', export_csv: 'Download profiles (CSV)', print: 'Print or save as PDF',
    direction: 'Layout direction', dir_ltr: 'Left to right', dir_rtl: 'Right to left', aka: 'Also known as', high: 'High', medium: 'Medium', low: 'Low',
    profiles_n: 'Profiles', contact: 'Contact details', no_contact: 'No public contact details found.', source: 'Source', copy: 'Copy',
    copied: 'Copied to clipboard', copy_failed: 'Could not copy', open: 'Open', overview: 'At a glance', kpi_profiles: 'Profiles found',
    kpi_high: 'High confidence', kpi_sites: 'Sites checked', kpi_variants: 'Usernames tried', kpi_unchecked: 'Need a manual check',
    distribution: 'Confidence breakdown', summary: 'Summary', profiles: 'Social profiles', search: 'Search site, username, name or bio',
    search_label: 'Search profiles', all: 'All', sort: 'Sort', sort_conf: 'By confidence', sort_site: 'By site name', showing: 'Showing {n} of {total}',
    no_profiles: 'No profiles found.', no_match: 'No profiles match your search.', clear: 'Clear filters', f_name: 'Name', f_bio: 'Bio',
    f_location: 'Location', f_followers: 'Followers', why: 'Why this score', experience: 'Work experience', education: 'Education',
    variants: 'Usernames checked', found_n: 'found on {n} sites', found_1: 'found on 1 site', found_0: 'not found',
    unchecked: 'Not verified: check manually', unchecked_hint: 'These sites blocked the automated check or need a login. Open them yourself to confirm.',
    th_site: 'Site', th_username: 'Username', th_status: 'Status', th_url: 'Link', st_WAF: 'Blocked', st_UNKNOWN: 'No answer',
    st_UNRELIABLE: 'Unreliable', st_LOGIN: 'Login required', st_WAF_tip: 'The site showed a bot check or refused the request',
    st_UNKNOWN_tip: 'Timed out or a network error', st_UNRELIABLE_tip: 'The site says any username exists, so its answer means nothing',
    st_LOGIN_tip: 'The profile is only visible after signing in', method: 'How this report was made', m_date: 'Date', m_brief: 'Brief',
    m_browser: 'Browser checks', m_bulk_check: 'Bulk check', m_duration: 'Total time', m_sites: 'Sites checked', m_variants: 'Usernames checked',
    m_sources: 'Site lists', t_email: 'Email', t_phone: 'Phone', t_website: 'Website', t_other: 'Link', gen: 'Generated with Athar',
    private: 'Everything is inside this file: opening it sends nothing anywhere.',
    legal: 'For lawful use only: your own footprint, due diligence and legitimate research. Never for stalking or harassment.',
    top: 'Back to top', photo: 'Photo of {name}', nav: 'Sections', unknown: 'Unknown person', doc: '{name} · Athar report', demo: 'Demo',
  },
  ar: {
    title: 'تقرير الملف الشخصي', skip: 'انتقل إلى المحتوى', lang: 'اللغة', theme: 'المظهر', theme_auto: 'حسب النظام', theme_light: 'فاتح', theme_dark: 'داكن',
    menu: 'إجراءات أخرى', export_json: 'تنزيل JSON', export_csv: 'تنزيل الحسابات (CSV)', print: 'طباعة أو حفظ كملف PDF',
    direction: 'اتجاه الصفحة', dir_ltr: 'من اليسار إلى اليمين', dir_rtl: 'من اليمين إلى اليسار', aka: 'يُعرف أيضًا باسم', high: 'عالية', medium: 'متوسطة', low: 'منخفضة',
    profiles_n: 'الحسابات', contact: 'معلومات الاتصال', no_contact: 'لم يتم العثور على معلومات اتصال عامة.', source: 'المصدر', copy: 'نسخ',
    copied: 'تم النسخ', copy_failed: 'تعذّر النسخ', open: 'فتح', overview: 'نظرة سريعة', kpi_profiles: 'الحسابات التي وُجدت',
    kpi_high: 'ثقة عالية', kpi_sites: 'المواقع التي فُحصت', kpi_variants: 'أسماء المستخدمين المجرَّبة', kpi_unchecked: 'تحتاج إلى فحص يدوي',
    distribution: 'توزيع درجات الثقة', summary: 'الملخص', profiles: 'الحسابات على مواقع التواصل', search: 'ابحث بالموقع أو اسم المستخدم أو الاسم أو النبذة',
    search_label: 'البحث في الحسابات', all: 'الكل', sort: 'الترتيب', sort_conf: 'حسب درجة الثقة', sort_site: 'حسب اسم الموقع', showing: 'عرض {n} من {total}',
    no_profiles: 'لم يتم العثور على أي حساب.', no_match: 'لا توجد حسابات تطابق بحثك.', clear: 'مسح عوامل التصفية', f_name: 'الاسم', f_bio: 'النبذة',
    f_location: 'المكان', f_followers: 'المتابعون', why: 'سبب هذا التقييم', experience: 'الخبرة المهنية', education: 'التعليم',
    variants: 'أسماء المستخدمين التي فُحصت', found_n: 'موجود في {n} مواقع', found_1: 'موجود في موقع واحد', found_0: 'غير موجود',
    unchecked: 'غير مؤكدة: تحقّق منها يدويًا', unchecked_hint: 'حظرت هذه المواقع الفحص الآلي أو تتطلب تسجيل الدخول. افتحها بنفسك للتأكد.',
    th_site: 'الموقع', th_username: 'اسم المستخدم', th_status: 'الحالة', th_url: 'الرابط', st_WAF: 'محظور', st_UNKNOWN: 'لا يوجد رد',
    st_UNRELIABLE: 'غير موثوق', st_LOGIN: 'يتطلب تسجيل الدخول', st_WAF_tip: 'عرض الموقع فحصًا للروبوتات أو رفض الطلب',
    st_UNKNOWN_tip: 'انتهت المهلة أو حدث خطأ في الشبكة', st_UNRELIABLE_tip: 'يقول الموقع إن أي اسم مستخدم موجود، لذا لا يمكن الاعتماد على إجابته',
    st_LOGIN_tip: 'لا يظهر الحساب إلا بعد تسجيل الدخول', method: 'كيف أُعدّ هذا التقرير', m_date: 'التاريخ', m_brief: 'الوصف الأولي',
    m_browser: 'الفحص عبر المتصفح', m_bulk_check: 'الفحص الجماعي', m_duration: 'المدة الإجمالية', m_sites: 'المواقع التي فُحصت', m_variants: 'أسماء المستخدمين المفحوصة',
    m_sources: 'قوائم المواقع', t_email: 'البريد الإلكتروني', t_phone: 'الهاتف', t_website: 'الموقع الإلكتروني', t_other: 'رابط', gen: 'أُنشئ باستخدام Athar',
    private: 'كل البيانات موجودة داخل هذا الملف: فتحه لا يرسل أي شيء إلى أي مكان.',
    legal: 'للاستخدام المشروع فقط: لمعرفة بصمتك الرقمية أو للعناية الواجبة أو للبحث المشروع. لا يُستخدم أبدًا للملاحقة أو المضايقة.',
    top: 'العودة إلى الأعلى', photo: 'صورة {name}', nav: 'الأقسام', unknown: 'شخص غير معروف', doc: '{name} · تقرير Athar', demo: 'عرض تجريبي',
  },
  ckb: {
    title: 'ڕاپۆرتی پرۆفایل', skip: 'بازدان بۆ ناوەڕۆک', lang: 'زمان', theme: 'ڕووکار', theme_auto: 'وەک سیستەم', theme_light: 'ڕووناک', theme_dark: 'تاریک',
    menu: 'کردارەکانی تر', export_json: 'داگرتنی JSON', export_csv: 'داگرتنی هەژمارەکان (CSV)', print: 'چاپکردن یان پاشەکەوتکردن وەک PDF',
    direction: 'ئاراستەی پەڕە', dir_ltr: 'چەپ بۆ ڕاست', dir_rtl: 'ڕاست بۆ چەپ', aka: 'هەروەها ناسراوە بە', high: 'بەرز', medium: 'مامناوەند', low: 'نزم',
    profiles_n: 'هەژمارەکان', contact: 'زانیاری پەیوەندی', no_contact: 'هیچ زانیارییەکی پەیوەندیی گشتی نەدۆزرایەوە.', source: 'سەرچاوە', copy: 'کۆپی',
    copied: 'کۆپی کرا', copy_failed: 'کۆپی نەکرا', open: 'کردنەوە', overview: 'بە کورتی', kpi_profiles: 'هەژمارە دۆزراوەکان',
    kpi_high: 'متمانەی بەرز', kpi_sites: 'ماڵپەڕە پشکنراوەکان', kpi_variants: 'ناوە تاقیکراوەکان', kpi_unchecked: 'پێویستیان بە پشکنینی دەستییە',
    distribution: 'دابەشبوونی ئاستی متمانە', summary: 'پوختە', profiles: 'هەژمارە کۆمەڵایەتییەکان', search: 'گەڕان بە ماڵپەڕ، ناوی بەکارهێنەر، ناو یان دەربارە',
    search_label: 'گەڕان لە هەژمارەکان', all: 'هەموو', sort: 'ڕیزکردن', sort_conf: 'بەپێی ئاستی متمانە', sort_site: 'بەپێی ناوی ماڵپەڕ', showing: 'پیشاندانی {n} لە {total}',
    no_profiles: 'هیچ هەژمارێک نەدۆزرایەوە.', no_match: 'هیچ هەژمارێک لەگەڵ گەڕانەکەت ناگونجێت.', clear: 'سڕینەوەی فلتەرەکان', f_name: 'ناو', f_bio: 'دەربارە',
    f_location: 'شوێن', f_followers: 'شوێنکەوتووان', why: 'هۆکاری ئەم هەڵسەنگاندنە', experience: 'ئەزموونی کار', education: 'خوێندن',
    variants: 'ناوە پشکنراوەکان', found_n: 'لە {n} ماڵپەڕ دۆزرایەوە', found_1: 'لە یەک ماڵپەڕ دۆزرایەوە', found_0: 'نەدۆزرایەوە',
    unchecked: 'پشتڕاست نەکراوەتەوە: بە دەستی بیپشکنە', unchecked_hint: 'ئەم ماڵپەڕانە ڕێگرییان لە پشکنینی خۆکار کرد یان پێویستیان بە چوونەژوورەوە هەیە. خۆت بیانکەرەوە بۆ دڵنیابوون.',
    th_site: 'ماڵپەڕ', th_username: 'ناوی بەکارهێنەر', th_status: 'دۆخ', th_url: 'بەستەر', st_WAF: 'ڕێگری لێکراو', st_UNKNOWN: 'وەڵام نییە',
    st_UNRELIABLE: 'جێی متمانە نییە', st_LOGIN: 'پێویستی بە چوونەژوورەوەیە', st_WAF_tip: 'ماڵپەڕەکە پشکنینی ڕۆبۆتی پیشاندا یان داواکارییەکەی ڕەتکردەوە',
    st_UNKNOWN_tip: 'کات تەواو بوو یان هەڵەیەکی تۆڕ ڕوویدا', st_UNRELIABLE_tip: 'ماڵپەڕەکە دەڵێت هەموو ناوێک بوونی هەیە، بۆیە وەڵامەکەی جێی متمانە نییە',
    st_LOGIN_tip: 'هەژمارەکە تەنها دوای چوونەژوورەوە دەبینرێت', method: 'ئەم ڕاپۆرتە چۆن ئامادە کرا', m_date: 'بەروار', m_brief: 'کورتەی داواکاری',
    m_browser: 'پشکنین بە وێبگەڕ', m_bulk_check: 'پشکنینی گشتی', m_duration: 'کۆی کات', m_sites: 'ماڵپەڕە پشکنراوەکان', m_variants: 'ناوە پشکنراوەکان',
    m_sources: 'لیستی ماڵپەڕەکان', t_email: 'ئیمەیڵ', t_phone: 'تەلەفۆن', t_website: 'ماڵپەڕ', t_other: 'بەستەر', gen: 'دروستکراوە بە Athar',
    private: 'هەموو زانیارییەکان لەناو ئەم فایلەدان: کردنەوەی هیچ شتێک بۆ هیچ شوێنێک نانێرێت.',
    legal: 'تەنها بۆ بەکارهێنانی یاسایی: پشکنینی شوێنپێی دیجیتاڵیی خۆت، لێکۆڵینەوەی پێویست و توێژینەوەی ڕەوا. هەرگیز بۆ شوێنکەوتنی نهێنی یان بێزارکردنی خەڵک نا.',
    top: 'گەڕانەوە بۆ سەرەوە', photo: 'وێنەی {name}', nav: 'بەشەکان', unknown: 'کەسێکی نەناسراو', doc: '{name} · ڕاپۆرتی Athar', demo: 'نموونە',
  },
};
const LANGS = [['en', 'English', 'EN'], ['ar', 'العربية', 'ع'], ['ckb', 'کوردی', 'کو']];
const ALIAS = { ku: 'ckb', kurdish: 'ckb', arabic: 'ar', english: 'en' };
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  check: '<path d="m5 12 5 5L20 7"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>', auto: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>', down: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
  print: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  pin: '<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  brief: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>', cap: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c3 3 9 3 12 0v-5"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>', alert: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', doc: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>', shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>', dir: '<path d="M4 7h16M4 7l4-4M4 7l4 4M20 17H4M20 17l-4-4M20 17l-4 4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (v) => (v == null ? '' : String(v));
const S = D.subject && typeof D.subject === 'object' ? D.subject : {};
const P = arr(D.profiles);
const C = arr(D.contacts);
const M = D.method && typeof D.method === 'object' ? D.method : {};
const store = {
  get(k) { try { return localStorage.getItem('athar.' + k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('athar.' + k, v); } catch (e) { /* file:// in some browsers */ } },
};
const params = new URLSearchParams(location.search);
function pick(key, allowed, fallback) {
  for (const raw of [params.get(key), store.get(key)]) {
    const v = raw && (ALIAS[raw.toLowerCase()] || raw.toLowerCase());
    if (v && allowed.includes(v)) return v;
  }
  return fallback;
}
const dataLang = ALIAS[str(D.lang).toLowerCase()] || str(D.lang).toLowerCase();
const state = {
  lang: pick('lang', ['en', 'ar', 'ckb'], ['en', 'ar', 'ckb'].includes(dataLang) ? dataLang : 'en'),
  theme: pick('theme', ['auto', 'light', 'dark'], 'auto'),
  dir: pick('dir', ['ltr', 'rtl'], 'ltr'),
  filter: 'all', query: '', sort: 'confidence',
};
const t = (k, vars) => str((I18N[state.lang] || I18N.en)[k] ?? I18N.en[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => str(vars && vars[n]));
const NUM = new Intl.NumberFormat('en-US');
const fmtN = (n) => NUM.format(n);

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== '' && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}
function icon(name, cls) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'i' + (cls ? ' ' + cls : ''));
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || ''; // static markup from ICONS only, never data
  return s;
}
const safe = (u) => (/^https?:\/\//i.test(str(u)) ? str(u) : null);
const pretty = (u) => str(u).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const link = (u, text) => (safe(u) ? el('a', { href: safe(u), target: '_blank', rel: 'noopener noreferrer', dir: 'auto' }, text || pretty(u)) : el('span', { dir: 'auto' }, text || str(u)));
const conf = (p) => (['high', 'medium'].includes(str(p.confidence).toLowerCase()) ? str(p.confidence).toLowerCase() : 'low');
const count = (c) => P.filter((p) => conf(p) === c).length;
function hue(s) { let h = 0; for (const ch of str(s)) h = (h * 31 + ch.codePointAt(0)) % 360; return h; }

let toastTimer;
function toast(msg, ok = true) {
  const box = document.getElementById('toast');
  box.replaceChildren(icon(ok ? 'check' : 'alert'), el('span', {}, msg));
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('on'), 1700);
}
async function copyText(v) {
  try { await navigator.clipboard.writeText(v); }
  catch (e) {
    const ta = el('textarea', { style: 'position:fixed;opacity:0' }); ta.value = v; document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    if (!ok) return toast(t('copy_failed'), false);
  }
  toast(t('copied'));
}
const copyBtn = (value, small = true) => el('button', { type: 'button', class: 'btn icon' + (small ? ' sm' : ''), title: t('copy'), 'aria-label': t('copy') + ': ' + str(value), onclick: () => copyText(str(value)) }, icon('copy'));
function download(name, type, text) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const slug = () => (str(S.name) || 'report').normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'report';
function csvCell(v) {
  let s = str(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // a spreadsheet must never run a bio as a formula
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function exportCsv() {
  const cols = ['site', 'url', 'username', 'confidence', 'reason', 'name', 'bio', 'location', 'followers'];
  const lines = [cols.join(',')].concat(P.map((p) => cols.map((c) => csvCell(c === 'confidence' ? conf(p) : p[c])).join(',')));
  download(slug() + '-profiles.csv', 'text/csv;charset=utf-8', String.fromCharCode(0xfeff) + lines.join('\r\n') + '\r\n');
}
const exportJson = () => download(slug() + '.json', 'application/json', JSON.stringify(D, null, 2));

/* ----------------------------------------------------------------------------------------------- chrome */
const media = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const scheme = state.theme === 'auto' ? (media.matches ? 'dark' : 'light') : state.theme;
  document.documentElement.dataset.scheme = scheme;
  const b = document.getElementById('themeBtn');
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[state.theme];
  b.replaceChildren(icon({ auto: 'auto', light: 'sun', dark: 'moon' }[state.theme]));
  b.title = t('theme') + ': ' + t('theme_' + state.theme);
  b.setAttribute('aria-label', b.title);
  b.onclick = () => { state.theme = next; store.set('theme', next); applyTheme(); };
}
media.addEventListener ? media.addEventListener('change', applyTheme) : media.addListener(applyTheme);

function buildChrome() {
  const root = document.documentElement;
  root.lang = state.lang;
  root.dir = state.dir;
  if (state.lang !== 'en' && state.dir === 'ltr') root.setAttribute('data-plain', ''); else root.removeAttribute('data-plain');
  document.title = str(S.name) ? t('doc', { name: str(S.name) }) : t('title');
  document.getElementById('skip').textContent = t('skip');
  document.getElementById('brandSub').textContent = t('title');
  const langs = document.getElementById('langs');
  langs.setAttribute('aria-label', t('lang'));
  langs.replaceChildren(...LANGS.map(([code, name, short]) => el('button', {
    type: 'button', lang: code, title: name, 'aria-label': name, 'aria-pressed': String(code === state.lang),
    onclick: () => { if (code !== state.lang) { state.lang = code; store.set('lang', code); renderAll(); } },
  }, short)));
  applyTheme();
  const menuBtn = document.getElementById('menuBtn');
  const menu = document.getElementById('menu');
  menuBtn.replaceChildren(icon('dots'));
  menuBtn.title = t('menu');
  menuBtn.setAttribute('aria-label', t('menu'));
  const close = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
  menuBtn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; menuBtn.setAttribute('aria-expanded', String(!menu.hidden)); };
  const item = (ic, label, fn) => el('button', { type: 'button', role: 'menuitem', onclick: () => { close(); fn(); } }, icon(ic), label);
  menu.replaceChildren(
    item('down', t('export_json'), exportJson),
    item('down', t('export_csv'), exportCsv),
    item('print', t('print'), () => window.print()),
    el('hr'),
    el('div', { class: 'lbl' }, t('direction')),
    el('div', { class: 'seg', role: 'group', 'aria-label': t('direction') }, ['ltr', 'rtl'].map((d) => el('button', {
      type: 'button', 'aria-pressed': String(state.dir === d),
      onclick: () => { state.dir = d; store.set('dir', d); close(); renderAll(); },
    }, t('dir_' + d)))),
  );
  document.onclick = (e) => { if (!menu.hidden && !menu.contains(e.target)) close(); };
  document.onkeydown = (e) => {
    if (e.key === 'Escape') close();
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if (e.key === '/' && !typing) { const q = document.getElementById('q'); if (q) { e.preventDefault(); q.focus(); } }
  };
  const totop = document.getElementById('totop');
  totop.replaceChildren(icon('up'));
  totop.title = t('top');
  totop.setAttribute('aria-label', t('top'));
  totop.onclick = () => window.scrollTo({ top: 0 });
  const demo = document.getElementById('demo');
  demo.replaceChildren(...(str(D.demo) ? [el('div', { class: 'demo', role: 'note' }, icon('info'), el('span', { dir: 'auto' }, str(D.demo)))] : []));
  document.getElementById('foot').replaceChildren(
    el('div', { class: 'row' }, icon('shield'), el('span', {}, t('private'))),
    el('div', {}, t('legal')),
    el('div', { class: 'row' }, el('strong', {}, t('gen')), M.date ? el('span', {}, '· ' + str(M.date)) : null),
  );
}

/* ------------------------------------------------------------------------------------------------ aside */
function contactIcon(type) { return { email: 'mail', phone: 'phone', website: 'link' }[type] || 'link'; }
function contactValue(c) {
  const v = str(c.value);
  if (c.type === 'email' && /^[^\s@<>]+@[^\s@<>]+$/.test(v)) return el('a', { href: 'mailto:' + v, dir: 'ltr' }, v);
  if (c.type === 'phone') return el('a', { href: 'tel:' + v.replace(/[^\d+]/g, ''), dir: 'ltr' }, v);
  return link(v);
}
function sections() {
  return [
    ['overview', 'chart', t('overview'), null],
    S.summary ? ['summary', 'doc', t('summary'), null] : null,
    ['profiles', 'grid', t('profiles'), P.length],
    arr(D.experience).length ? ['experience', 'brief', t('experience'), arr(D.experience).length] : null,
    arr(D.education).length ? ['education', 'cap', t('education'), arr(D.education).length] : null,
    arr(D.variants).length ? ['variants', 'at', t('variants'), arr(D.variants).length] : null,
    arr(D.unchecked).length ? ['unchecked', 'alert', t('unchecked'), arr(D.unchecked).length] : null,
    ['method', 'info', t('method'), null],
  ].filter(Boolean);
}
function renderSide() {
  const photo = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(str(S.photo)) ? str(S.photo) : safe(S.photo);
  const name = str(S.name);
  const aliases = [].concat(S.aliases || []).map(str).filter(Boolean);
  const initials = (name || '?').split(/\s+/).map((w) => [...w][0] || '').join('').slice(0, 2).toUpperCase();
  const hero = el('div', { class: 'card hero' },
    photo ? el('img', { class: 'avatar', src: photo, alt: t('photo', { name: name || t('unknown') }), referrerpolicy: 'no-referrer', loading: 'lazy' })
      : el('div', { class: 'avatar', 'aria-hidden': 'true' }, initials),
    S.photo_credit ? el('div', { class: 'credit', dir: 'auto' }, str(S.photo_credit)) : null,
    el('h1', { dir: 'auto' }, name || t('unknown')),
    S.headline ? el('p', { class: 'headline', dir: 'auto' }, str(S.headline)) : null,
    S.location ? el('div', { class: 'loc' }, icon('pin'), el('span', { dir: 'auto' }, str(S.location))) : null,
    aliases.length ? el('div', { class: 'chips', 'aria-label': t('aka') }, aliases.map((a) => el('button', { type: 'button', class: 'chip', title: t('copy'), dir: 'auto', onclick: () => copyText(a) }, a))) : null,
    el('div', { class: 'stats' },
      el('div', { class: 'stat high' }, el('b', {}, fmtN(count('high'))), el('span', {}, t('high'))),
      el('div', { class: 'stat medium' }, el('b', {}, fmtN(count('medium'))), el('span', {}, t('medium'))),
      el('div', { class: 'stat' }, el('b', {}, fmtN(P.length)), el('span', {}, t('profiles_n')))),
  );
  const contact = el('div', { class: 'card' },
    el('div', { class: 'sec-head' }, el('h2', {}, icon('user'), t('contact')), C.length ? el('span', { class: 'count' }, fmtN(C.length)) : null),
    C.length ? C.map((c) => el('div', { class: 'crow' },
      el('span', { class: 'cicon' }, icon(contactIcon(c.type))),
      el('div', { class: 'cval' }, el('div', { class: 'ctype' }, t('t_' + (['email', 'phone', 'website'].includes(c.type) ? c.type : 'other'))),
        contactValue(c), c.source ? el('div', { class: 'src' }, t('source') + ': ', link(c.source)) : null),
      copyBtn(c.value))) : el('p', { class: 'muted', style: 'margin:0' }, t('no_contact')),
    el('div', { class: 'actions', style: 'margin-top:14px' },
      el('button', { type: 'button', class: 'btn', onclick: exportJson }, icon('down'), 'JSON'),
      el('button', { type: 'button', class: 'btn', onclick: exportCsv }, icon('down'), 'CSV')),
  );
  const nav = el('nav', { class: 'card navcard', 'aria-label': t('nav') }, el('div', { class: 'nav' },
    sections().map(([id, ic, label, n]) => el('a', { href: '#' + id, 'data-sec': id }, icon(ic), el('span', {}, label), n != null ? el('span', { class: 'count' }, fmtN(n)) : null))));
  document.getElementById('side').replaceChildren(el('div', { class: 'stick' }, el('div', { class: 'side-top' }, hero, contact), nav));
}

/* ------------------------------------------------------------------------------------------------- main */
const card = (id, ic, title, n, ...kids) => el('section', { class: 'card', id, 'aria-labelledby': id + '-h' },
  el('div', { class: 'sec-head' }, el('h2', { id: id + '-h' }, icon(ic), title), n != null ? el('span', { class: 'count' }, fmtN(n)) : null), ...kids);

function overview() {
  const unchecked = arr(D.unchecked).length;
  const tiles = [
    ['', P.length, t('kpi_profiles')], ['high', count('high'), t('kpi_high')],
    M.sites != null && str(M.sites) !== '' ? ['', M.sites, t('kpi_sites')] : null,
    M.variants != null && str(M.variants) !== '' ? ['', M.variants, t('kpi_variants')] : null,
    unchecked ? ['warn', unchecked, t('kpi_unchecked')] : null,
  ].filter(Boolean);
  const total = P.length || 1;
  const parts = ['high', 'medium', 'low'].map((c) => [c, count(c)]);
  return card('overview', 'chart', t('overview'), null,
    el('div', { class: 'kpis' }, tiles.map(([cls, v, label]) => el('div', { class: 'kpi ' + cls }, el('b', {}, typeof v === 'number' ? fmtN(v) : str(v)), el('span', {}, label)))),
    P.length ? el('div', { class: 'dist' },
      el('div', { class: 'bar', role: 'img', 'aria-label': t('distribution') + ': ' + parts.map(([c, n]) => t(c) + ' ' + n).join(', ') },
        parts.filter(([, n]) => n).map(([c, n]) => el('i', { class: c, style: 'width:' + (n * 100 / total).toFixed(2) + '%' }))),
      el('div', { class: 'legend' }, parts.map(([c, n]) => el('span', {}, el('i', { class: 'dot ' + c }), t(c) + ' · ' + fmtN(n))))) : null);
}

const grid = el('div', { class: 'grid' });
const shown = el('p', { class: 'shown', 'aria-live': 'polite' });
const ORDER = { high: 0, medium: 1, low: 2 };
function profileCard(p) {
  const c = conf(p);
  const fact = (k, v) => (str(v) !== '' ? [el('dt', {}, t(k)), el('dd', { dir: 'auto' }, str(v))] : []);
  const facts = [fact('f_name', p.name), fact('f_bio', p.bio), fact('f_location', p.location), fact('f_followers', p.followers)].flat();
  return el('article', { class: 'pcard ' + c },
    el('div', { class: 'phead' },
      el('span', { class: 'mono', style: '--h:' + hue(p.site), 'aria-hidden': 'true' }, ([...str(p.site).replace(/^[^\p{L}\p{N}]+/u, '')][0] || '?').toUpperCase()),
      el('div', { class: 'ptitle' }, el('h3', { dir: 'auto' }, str(p.site) || '?'), str(p.username) ? el('div', { class: 'handle', dir: 'ltr' }, '@' + str(p.username).replace(/^@/, '')) : null),
      el('span', { class: 'badge ' + c }, t(c))),
    str(p.url) ? el('div', { class: 'urlrow' }, Object.assign(link(p.url), { className: 'u', title: str(p.url) }), copyBtn(p.url),
      safe(p.url) ? el('a', { class: 'btn icon sm', href: safe(p.url), target: '_blank', rel: 'noopener noreferrer', title: t('open'), 'aria-label': t('open') }, icon('ext')) : null) : null,
    facts.length ? el('dl', { class: 'facts' }, facts) : null,
    str(p.reason) ? el('p', { class: 'why', title: t('why') }, icon('info'), el('span', { dir: 'auto' }, str(p.reason))) : null);
}
function drawProfiles() {
  const q = state.query.trim().toLowerCase();
  const list = P.filter((p) => state.filter === 'all' || conf(p) === state.filter)
    .filter((p) => !q || ['site', 'username', 'name', 'bio', 'location', 'url', 'reason'].some((k) => str(p[k]).toLowerCase().includes(q)))
    .sort(state.sort === 'site' ? (a, b) => str(a.site).localeCompare(str(b.site)) : (a, b) => ORDER[conf(a)] - ORDER[conf(b)]);
  shown.textContent = t('showing', { n: fmtN(list.length), total: fmtN(P.length) });
  grid.replaceChildren(...(list.length ? list.map(profileCard) : [el('div', { class: 'empty', style: 'grid-column:1/-1' }, icon('search'), el('div', {}, t('no_match')),
    el('button', { type: 'button', class: 'btn sm', style: 'margin-top:10px', onclick: () => { state.filter = 'all'; state.query = ''; renderMain(); } }, t('clear')))]));
}
function profiles() {
  if (!P.length) return card('profiles', 'grid', t('profiles'), 0, el('div', { class: 'empty' }, icon('search'), el('div', {}, t('no_profiles'))));
  const filters = el('div', { class: 'filters', role: 'group', 'aria-label': t('profiles') }, ['all', 'high', 'medium', 'low'].map((f) => el('button', {
    type: 'button', class: 'fchip', 'aria-pressed': String(state.filter === f),
    onclick: (e) => { state.filter = f; filters.querySelectorAll('.fchip').forEach((x) => x.setAttribute('aria-pressed', String(x === e.currentTarget))); drawProfiles(); },
  }, f === 'all' ? null : el('i', { class: 'dot ' + f }), t(f), el('span', { class: 'n' }, fmtN(f === 'all' ? P.length : count(f))))));
  const input = el('input', { id: 'q', type: 'search', placeholder: t('search'), 'aria-label': t('search_label'), dir: 'auto', autocomplete: 'off', value: state.query,
    oninput: (e) => { state.query = e.target.value; drawProfiles(); } });
  const sort = el('select', { 'aria-label': t('sort'), onchange: (e) => { state.sort = e.target.value; drawProfiles(); } },
    el('option', { value: 'confidence', selected: state.sort === 'confidence' }, t('sort_conf')), el('option', { value: 'site', selected: state.sort === 'site' }, t('sort_site')));
  drawProfiles();
  return card('profiles', 'grid', t('profiles'), P.length,
    el('div', { class: 'toolbar' }, el('label', { class: 'search' }, icon('search'), input, el('kbd', { 'aria-hidden': 'true' }, '/')), sort),
    el('div', { class: 'toolbar' }, filters), shown, grid);
}
const join = (...xs) => xs.map(str).filter(Boolean).join(' · ');
const timeline = (items, head, sub) => el('ol', { class: 'tl' }, items.map((i) => el('li', {},
  el('strong', { dir: 'auto' }, head(i)), sub(i) ? el('div', { class: 'when', dir: 'auto' }, sub(i)) : null, i.source ? el('div', { class: 'src' }, t('source') + ': ', link(i.source)) : null)));
function variants() {
  const V = arr(D.variants);
  const max = Math.max(1, ...V.map((v) => Number(v.found) || 0));
  return card('variants', 'at', t('variants'), V.length, el('div', {}, V.map((v) => {
    const n = Number(v.found) || 0;
    return el('div', { class: 'vrow' }, el('span', { class: 'vname', dir: 'ltr' }, str(v.username)),
      el('div', { class: 'vbar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + (n * 100 / max).toFixed(1) + '%' })),
      el('span', { class: 'vn' }, n === 0 ? t('found_0') : n === 1 ? t('found_1') : t('found_n', { n: fmtN(n) })), copyBtn(v.username));
  })));
}
function unchecked() {
  const U = arr(D.unchecked);
  const status = (s) => { const k = str(s).toUpperCase(); return I18N.en['st_' + k] ? el('span', { class: 'badge ' + (k === 'UNRELIABLE' ? 'low' : 'bad'), title: t('st_' + k + '_tip') }, t('st_' + k)) : el('span', { class: 'badge low' }, str(s)); };
  const heads = [t('th_site'), t('th_username'), t('th_status'), t('th_url')];
  return card('unchecked', 'alert', t('unchecked'), U.length, el('p', { class: 'muted', style: 'margin:-4px 0 12px;font-size:14px' }, t('unchecked_hint')),
    el('div', { class: 'tw' }, el('table', { class: 'rtable' }, el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, U.map((u) => el('tr', {}, el('td', { 'data-label': heads[0], dir: 'auto' }, str(u.site)), el('td', { class: 'u', 'data-label': heads[1], dir: 'ltr' }, str(u.username)),
        el('td', { 'data-label': heads[2] }, status(u.status)), el('td', { 'data-label': heads[3] }, link(u.url))))))));
}
function method() {
  const rows = ['date', 'brief', 'browser', 'bulk_check', 'duration', 'sites', 'variants', 'sources'].map((k) => [k, M[k]]).filter(([, v]) => str(v) !== '');
  return card('method', 'info', t('method'), null, el('dl', { class: 'method' }, rows.map(([k, v]) => [el('dt', {}, t('m_' + k)), el('dd', { dir: 'auto' }, typeof v === 'number' ? fmtN(v) : str(v))])));
}
function renderMain() {
  const tabs = el('nav', { class: 'tabs', 'aria-label': t('nav') }, sections().map(([id, ic, label, n]) => el('a', { href: '#' + id, 'data-sec': id }, icon(ic), label)));
  const main = document.getElementById('main');
  main.replaceChildren(...[tabs, overview(),
    S.summary ? card('summary', 'doc', t('summary'), null, el('p', { class: 'summary', dir: 'auto' }, str(S.summary))) : null,
    profiles(),
    arr(D.experience).length ? card('experience', 'brief', t('experience'), null, timeline(arr(D.experience), (i) => join(i.title, i.org), (i) => str(i.period))) : null,
    arr(D.education).length ? card('education', 'cap', t('education'), null, timeline(arr(D.education), (i) => str(i.school), (i) => join(i.degree, i.period))) : null,
    arr(D.variants).length ? variants() : null,
    arr(D.unchecked).length ? unchecked() : null,
    method()].filter(Boolean)); // replaceChildren would print a null as text
  spy();
}
let observer;
function spy() {
  if (observer) observer.disconnect();
  if (!('IntersectionObserver' in window)) return;
  const mark = (id) => document.querySelectorAll('[data-sec]').forEach((a) => {
    const on = a.dataset.sec === id;
    a.classList.toggle('on', on);
    if (on && a.parentElement.classList.contains('tabs')) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  observer = new IntersectionObserver((entries) => {
    const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (vis) mark(vis.target.id);
  }, { rootMargin: '-120px 0px -60% 0px' });
  document.querySelectorAll('main section[id]').forEach((s) => observer.observe(s));
}
function renderAll() {
  const y = window.scrollY;
  buildChrome();
  renderSide();
  renderMain();
  window.scrollTo(0, y);
}
window.addEventListener('scroll', () => document.getElementById('totop').classList.toggle('on', window.scrollY > 600), { passive: true });
renderAll();
</script>
</body>
</html>
EOF
node -e 'let b=require(`fs`).readFileSync(process.argv[1]);if(b[0]==239&&b[1]==187&&b[2]==191)b=b.subarray(3);const s=b.toString(`latin1`).split(`\r\n`).join(`\n`).replace(/\n+$/,``)+`\n`;require(`crypto`).createHash(`sha256`).update(s,`latin1`).digest(`hex`)==process.argv[2]||(console.error(process.argv[3]),process.exit(1))' "$WORK/template.html" d0202dcb9158aaf615977109d0bbbcc805fe0da58edfec8796c0c8cc5c2782a7 "error: $WORK/template.html was not written verbatim; write it again exactly as shown in this guide"

cat > "$WORK/render_report.mjs" <<'EOF'
#!/usr/bin/env node
// Athar renderer: <OUT>/report.json -> <OUT>/report.html using the report template. Node.js 18.3+, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { SOURCES, UA, closeAgents, decodeText, request } from './check.mjs';

export const VERSION = '1.4.0';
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
EOF
node -e 'let b=require(`fs`).readFileSync(process.argv[1]);if(b[0]==239&&b[1]==187&&b[2]==191)b=b.subarray(3);const s=b.toString(`latin1`).split(`\r\n`).join(`\n`).replace(/\n+$/,``)+`\n`;require(`crypto`).createHash(`sha256`).update(s,`latin1`).digest(`hex`)==process.argv[2]||(console.error(process.argv[3]),process.exit(1))' "$WORK/render_report.mjs" 6f7cc6220c05eee89d510accf7610a13b77f72e215021417c4a087ced3e47153 "error: $WORK/render_report.mjs was not written verbatim; write it again exactly as shown in this guide"
```

Render only if every check line printed nothing. The renderer needs `check.mjs` from step 3 next to it; write that file first if you skipped step 3. If the check ran through `--proxy`, pass the same `--proxy` here, because the photo download uses it.

```bash
OUT="osint/bill-gates"; WORK="$OUT/.work"
node "$WORK/render_report.mjs" "$OUT" --template "$WORK/template.html"
```

On `error: ...`, fix the named field in `report.json` and run it again.

Without Node.js: write `template.html` as above with your file tool, then create `report.html` from it yourself. Replace `__REPORT_DATA__` with the `report.json` content, with every `<` written as `\u003c` (backslash, u, 0, 0, 3, c). Embed the photo as a `data:image/...;base64,` URI if you have a base64 tool (`base64 -w0`, or PowerShell `[Convert]::ToBase64String`); otherwise keep the link. Set `"method": {"bulk_check": "not run (no Node.js)", ...}` so the report says so.

Tell the user the full path to `report.html`, and summarize:

- the high-confidence profiles
- the contacts found
- what could not be verified
- how long it took, for the bulk check and in total

The page makes no external requests. It works on phones and desktops, has a light/dark theme, and a language switch for English, العربية and کوردی. The layout stays left-to-right in every language; readers who prefer a mirrored layout can switch to right-to-left in the ⋯ menu.

## 7. Clean up

```bash
OUT="osint/bill-gates"; rm -rf "$OUT/.work"
```

## Troubleshooting

| Symptom | Check / fix |
|---|---|
| No Node.js 18.3+ | Offer to install it (with approval) or continue without it; see step 1. No npm packages are needed. |
| `node` works in one shell but not another | Node was installed while the shell was open. Open a new shell, or use the full path. |
| `$WORK` / `$OUT` empty, files written to `/` | The snippet ran without its first line; shell variables don't persist between tool calls. Run it again with that line. |
| `mkdir`, `<<'EOF'` or `command -v` fail | Not a bash shell (PowerShell or cmd). Use Git Bash or WSL, or translate; see the top of this guide. |
| `check.log` unreadable or empty in PowerShell | Use `--log "$OUT/check.log"` instead of `>` redirection (PowerShell writes UTF-16). |
| The check stopped early (`PARTIAL` in the log) | `results.csv` holds the finished rows. Usernames are checked one after another, so the missing ones are those with no rows (or fewer rows than the rest). Put only those in `"$OUT/usernames-rest.txt"` and run `--file "$OUT/usernames-rest.txt" --out "$OUT/results.csv" --append --log "$OUT/check-rest.log"` in the background. The report reads only `check.log`, so set `method.bulk_check` yourself (both run times). |
| `warning: ... site list unavailable` | That list is skipped and the others are used. If every list fails, you are offline or GitHub is blocked: use `--proxy`, or pass saved copies with `--data`. |
| The run takes too long | Fewer variants; `--source sherlock` (about twice as fast); or a smaller `--top`. |
| Many `UNKNOWN` (timeouts) | Slow network: `--timeout 40`, and lower `--workers`. |
| Many `WAF` (403/429) | Rate limits or bot blocking: lower `--workers` (e.g. 5), wait, or use `--proxy`. Recheck the important ones in a browser. |
| An obvious false positive | The site changed its error page. Mark it low or ignore it. Calibration (`UNRELIABLE`) only catches sites that claim *any* name of that shape. |
| The browser lands on a login wall | Ask the user to sign in themselves, or list the site under `unchecked` with status `LOGIN`. |
| `report.html` opens blank | Open the browser console; usually a field has an unexpected shape. Fix `report.json` against the shape in step 6. |

## Rules

- Only for lawful purposes: checking your own footprint, due diligence, or research with a legitimate reason. Decline requests that look like stalking or harassing a private individual.
- Report only what pages actually show, with a source for each fact. Never invent contact details, and never merge people without evidence.
- Keep `--workers` at 30 or lower: each run already sends thousands of requests from the user's IP.
- The site lists are downloaded at least every 12 hours, so fixes from the Sherlock, WhatsMyName and Maigret projects arrive on their own.
