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
