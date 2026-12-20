#!/usr/bin/env node
// Athar live search: a page on your own computer that runs the full check (the Sherlock, WhatsMyName and Maigret
// lists, with calibration) and shows each result as it arrives. Node.js 18.3+, no dependencies.
// Each profile found is then opened and read (name, bio, photo, linked accounts), so it can be scored.
// Usage: node serve.mjs [--port 7117] [--no-open] [--source LISTS] [--top N] [--nsfw] [--no-profiles] [--data FILE] [--proxy URL]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { closeAgents, DEFAULT_TOP, loadSites, parseSources, request, runCheck, UA, VERSION, WAF } from './check.mjs';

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

// ------------------------------------------------------------------------------------- profile pages
// What a public profile page says about its owner, read from the page's own metadata: Open Graph and Twitter
// card tags, schema.org JSON-LD, and rel="me" links. Only what any visitor's browser is sent; nothing is signed in to.

const MAX_PAGE = 600_000;
const MAX_READS = 600; // profile pages opened in one search
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', bull: '•', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', hellip: '…', copy: '©', reg: '®', trade: '™', laquo: '«', raquo: '»',
};
const ACCENTS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', ring: '\u030a', caron: '\u030c' };
const entity = (s) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
  if (e[0] === '#') {
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  }
  const accent = /^([a-z])(acute|grave|circ|tilde|uml|cedil|ring|caron)$/i.exec(e); // &ntilde; &Eacute; ...
  return accent ? (accent[1] + ACCENTS[accent[2].toLowerCase()]).normalize('NFC') : ENTITIES[e.toLowerCase()] ?? m;
});
/** Plain text from an attribute or a title: entities decoded (also when escaped twice), white space collapsed. */
const text = (s) => (typeof s === 'string' ? entity(entity(s)).replace(/\s+/g, ' ').trim() : '');
const ATTR = /([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
const attrs = (tag) => Object.fromEntries([...tag.matchAll(ATTR)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']));

// A page that is not a profile: an error, a login wall or a bot check.
const NOT_A_PROFILE = /\b(?:page (?:not|isn.t) found|not found|404|error|access denied|forbidden|just a moment|attention required|log ?in|sign ?in|sign ?up|captcha|client challenge|are you (?:a )?human|verify (?:you|that you) are|security check|unavailable|suspended|doesn.t exist|does not exist|no such user)\b/i;
const LOGIN_PATH = /\/(?:log-?in|sign-?in|signup|sign-up|register|auth|accounts\/login|challenge|checkpoint)(?:[/.?]|$)/i;
// Words a title is made of when it names the page, not the person.
const GENERIC = /^(?:(?:user |member |public |my )?profile|home|homepage|members?|users?|forums?|community|account|about|overview|posts?|activity|welcome|dashboard|index|untitled|channel|group|profil|blog)$/i;
// Words a site puts around a username in a title: "billgates's Applets", "Billgates GIFs", "billgates Profile".
const TEMPLATE = new Set(('profile profiles page pages channel channels gifs applets posts photos videos links blog shop store closet portfolio '
  + 'account user member s the of on by for and items models model designer 3d collection collections lists list activity stats '
  + 'presentations userpage aka publisher publications public racer').split(' '));
const STOCK_IMAGE = /logo|default|placeholder|og[-_]?image|opengraph|share[-_.]|social[-_.]|banner|favicon|sprite|no[-_]?(?:avatar|photo|image|pic)|anonymous|blank|generic|missing|apple-touch|site[-_]?icon|brand/i;
const SOCIAL_HOST = /^(?:[a-z0-9-]+\.)?(?:(?:x|twitter|instagram|tiktok|facebook|youtube|linkedin|reddit|github|gitlab|snapchat|medium|soundcloud|patreon)\.com|pinterest\.[a-z.]{2,6}|threads\.(?:net|com)|twitch\.tv|keybase\.io|t\.me|telegram\.me|bsky\.app)$/;

function absolute(u, base) {
  if (typeof u !== 'string' || !u.trim()) return null;
  try {
    const x = new URL(u.trim(), base);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null;
  } catch {
    return null;
  }
}

/** The person a JSON-LD block describes: a Person, or the main entity of a ProfilePage. */
function findPerson(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 5) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const p = findPerson(n, depth + 1);
      if (p) return p;
    }
    return null;
  }
  const types = [].concat(node['@type'] || []).map(String);
  if (types.includes('Person')) return node;
  if (types.includes('ProfilePage')) {
    const main = [].concat(node.mainEntity || node.about || [])[0];
    if (main && typeof main === 'object' && typeof main.name === 'string') return main;
  }
  return findPerson(node['@graph'], depth + 1) || findPerson(node.mainEntity, depth + 1);
}

const str = (v) => (typeof v === 'string' ? text(v) : typeof v === 'number' ? String(v) : '');
const named = (v) => (typeof v === 'string' ? text(v) : v && typeof v === 'object' && !Array.isArray(v) ? str(v.name) : '');

/** The person's name in a page title such as "Bill Gates (@BillGates) / X" or "billgates | Example Forum". */
export function nameFromTitle(title, username = '', siteNames = []) {
  const sites = new Set(siteNames.map((s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')).filter(Boolean));
  const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const isSite = (seg) => sites.has(bare(seg)) || [...sites].some((s) => s.length >= 4 && bare(seg).includes(s) && bare(seg).length <= s.length + 12);
  for (const part of text(title).split(SPLIT)) {
    let seg = part.trim();
    if (!seg || GENERIC.test(seg) || isSite(seg)) continue;
    seg = seg.replace(/\s*[([{]\s*@?[\w.-]{1,40}\s*[)\]}]\s*/g, ' ') // (@handle)
      .replace(/^(?:profile (?:of|for)|about|view|meet|posts by|user|member|профиль|profil(?: de| von)?|perfil(?: de)?|profilo(?: di)?)\s+/i, '').replace(/\s+on\s+[\p{L}\p{N}.]{2,30}$/iu, '')
      .replace(/[’']s\s+(?:profile|page|blog|posts|channel|collection|portfolio|site|website|links)\b.*$/i, '')
      .replace(/^@+/, '').replace(/\s+/g, ' ').trim();
    if (!seg || seg.length > 70 || GENERIC.test(seg) || isSite(seg) || NOT_A_PROFILE.test(seg)) continue;
    const user = String(username).toLowerCase();
    const words = seg.toLowerCase().split(/[^\p{L}\p{N}._@-]+/u).filter(Boolean);
    const rest = words.filter((w) => w.replace(/^@/, '') !== user);
    if (!user || rest.length === words.length) return seg;
    // The username again, alone or in a stock phrase ("billgates's Applets"), says nothing new.
    if (!rest.length || rest.some((w) => TEMPLATE.has(w))) return '';
    return seg.split(/\s+/).filter((w) => w.toLowerCase() !== `@${user}`).join(' '); // "Bill Gates @billgates"
  }
  return '';
}

const SPLIT = /\s+[|•·–—/:]+\s+|\s+-\s+|\s+::\s+|:\s+/;
const same = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The <meta> tags and the title of a page. */
function pageMeta(html) {
  const meta = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (key && a.content && !(key in meta)) meta[key] = text(a.content);
  }
  return { meta, title: text((/<title\b[^>]*>([^<]*)<\/title>/i.exec(html) || [])[1] || '') };
}

/**
 * What a site says about itself on its home page: { texts, images, names }. A profile page that says the same
 * is repeating the site's slogan or showing its logo, not describing a person.
 */
export function readHome(html, homeUrl) {
  const { meta, title } = pageMeta(typeof html === 'string' ? html : '');
  const heads = [title, meta['og:title'], meta['twitter:title']].filter(Boolean);
  const texts = new Set([...heads, meta.description, meta['og:description'], meta['twitter:description']].filter(Boolean).map(same));
  const images = new Set([meta['og:image'], meta['og:image:secure_url'], meta['twitter:image'], meta['twitter:image:src']].map((u) => absolute(u, homeUrl)).filter(Boolean));
  const names = [...new Set([meta['og:site_name'], meta['application-name'], ...heads.flatMap((t) => t.split(SPLIT))].filter(Boolean).map((t) => t.trim()))];
  return { texts, images, names };
}

/**
 * Read a profile page: { name, bio, avatar, location, org, web, links, mentions } with only the fields found, or null
 * when the page says nothing about a person. `links` are accounts the page itself declares as the same person
 * (JSON-LD sameAs, rel="me"); `mentions` are other links to social networks in the page's body, which may be anyone's.
 * `home` (from readHome) is what the site's home page says: the same words or picture here are the site's, and dropped.
 */
export function readProfile(html, pageUrl, username = '', siteName = '', home = null) {
  if (typeof html !== 'string' || !html) return null;
  let page;
  try { page = new URL(pageUrl); } catch { return null; }
  if (LOGIN_PATH.test(page.pathname)) return null;
  const { meta, title } = pageMeta(html);
  const stock = (v) => Boolean(home && v && home.texts.has(same(v)));
  const heading = meta['og:title'] || meta['twitter:title'] || title;
  if (NOT_A_PROFILE.test(title) || NOT_A_PROFILE.test(heading)) return null;

  let person = null;
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { person = findPerson(JSON.parse(m[1])); } catch { /* not JSON */ }
    if (person) break;
  }
  person = person || {};

  const host = page.hostname.replace(/^www\./, '');
  const siteNames = [siteName, meta['og:site_name'], meta['application-name'], host, host.split('.').slice(-2, -1)[0], host.split('.')[0], ...(home ? home.names : [])].filter(Boolean);
  const ogName = [meta['profile:first_name'], meta['profile:last_name']].filter(Boolean).join(' ');
  let name = str(person.name) || ogName || (stock(heading) ? '' : nameFromTitle(heading, username, siteNames)) || str(person.alternateName);
  const plain = (v) => String(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const sites = new Set(siteNames.map(plain));
  if (name && (name.length > 70 || plain(name) === plain(username) || sites.has(plain(name)) || GENERIC.test(name) || stock(name))) name = '';

  let bio = [str(person.description), meta['og:description'], meta['twitter:description'], meta.description].find((b) => b && !stock(b)) || '';
  if (NOT_A_PROFILE.test(bio.slice(0, 80))) bio = '';
  // "Venmo is a digital wallet that..." with no word about this account is the site introducing itself.
  const first = plain(bio.split(/[\s,.:;!?(（]/u)[0] || '');
  if (bio && first.length >= 3 && sites.has(first) && username && !plain(bio).includes(plain(username))) bio = '';
  bio = bio.slice(0, 400);

  const image = [].concat(person.image || [])[0];
  let avatar = absolute(typeof image === 'string' ? image : image?.contentUrl || image?.url, page.href)
    || absolute(meta['og:image'] || meta['og:image:secure_url'] || meta['twitter:image'] || meta['twitter:image:src'], page.href);
  if (avatar && (!avatar.startsWith('https:') || STOCK_IMAGE.test(new URL(avatar).pathname) || home?.images.has(avatar))) avatar = null;

  const place = person.address || person.homeLocation || person.workLocation;
  const location = typeof place === 'string' ? text(place)
    : place && typeof place === 'object' ? [str(place.addressLocality), str(place.addressRegion), named(place.addressCountry)].filter(Boolean).join(', ') || str(place.name) : '';
  const org = [str(person.jobTitle), named([].concat(person.worksFor || person.affiliation || [])[0])].filter(Boolean).join(', ');

  const other = (u) => { // a link that leaves this site
    const url = absolute(u, page.href);
    if (!url) return null;
    const h = new URL(url).hostname.replace(/^www\./, '');
    return h === host || h.endsWith(`.${host}`) || host.endsWith(`.${h}`) ? null : url;
  };
  const links = new Set();
  for (const u of [].concat(person.sameAs || [])) if (typeof u === 'string' && other(u)) links.add(other(u));
  const mentions = new Set();
  const body = html.replace(/<(footer|nav|header)\b[\s\S]*?<\/\1>/gi, ' '); // a site's own accounts live there
  for (const m of body.matchAll(/<(?:a|link)\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const url = a.href && other(text(a.href));
    if (!url) continue;
    if (/(?:^|\s)me(?:\s|$)/i.test(a.rel || '')) links.add(url);
    else if (m[0][1].toLowerCase() === 'a' && SOCIAL_HOST.test(new URL(url).hostname) && mentions.size < 40) mentions.add(url);
  }
  const web = other(typeof person.url === 'string' ? person.url : '');

  const out = {};
  if (name) out.name = name;
  if (bio) out.bio = bio;
  if (avatar) out.avatar = avatar;
  if (location) out.location = location.slice(0, 120);
  if (org) out.org = org.slice(0, 120);
  if (web) out.web = web;
  if (links.size) out.links = [...links].slice(0, 20);
  const rest = [...mentions].filter((u) => !links.has(u)).slice(0, 20);
  if (rest.length) out.mentions = rest;
  return Object.keys(out).length ? out : null;
}

async function fetchPage(url, { headers = {}, proxy = null, timeout = 12, signal } = {}) {
  try {
    const res = await request(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en', ...headers },
      proxy, timeout, maxBytes: MAX_PAGE, signal,
    });
    if (res.status !== 200 || !/html/i.test(String(res.headers['content-type'] || 'text/html'))) return null;
    // Pages say which encoding they use in the header or near their top; anything unknown is read as UTF-8.
    const charset = (/charset\s*=\s*["']?([\w-]+)/i.exec(String(res.headers['content-type'] || ''))
      || /<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(res.body.subarray(0, 2048).toString('latin1')) || [])[1];
    let html;
    try { html = new TextDecoder(charset || 'utf-8').decode(res.body); } catch { html = res.body.toString('utf8'); }
    return WAF.some((w) => html.includes(w)) ? null : { html, url: res.url };
  } catch {
    return null;
  }
}

/**
 * Open a profile page and read it. `home` is the address of the site's home page, read once per site and kept in
 * `homes` (a Map), to tell the site's own words from the person's. Resolves to a profile or null; never throws.
 */
export async function fetchProfile(url, { username = '', site = '', home = '', homes = new Map(), ...net } = {}) {
  let front = '';
  try { front = new URL(home || '/', url).href; } catch { /* no home page to compare with */ }
  if (front && front !== url && !homes.has(front)) {
    const reading = fetchPage(front, net).then((p) => (p ? readHome(p.html, p.url) : null));
    homes.set(front, reading);
    reading.then((h) => { if (!h && net.signal?.aborted) homes.delete(front); }); // a stopped search proves nothing: ask again next time
  }
  const [page, about] = await Promise.all([fetchPage(url, net), front && front !== url ? homes.get(front) : null]);
  return page ? readProfile(page.html, page.url, username, site, about) : null;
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
  const homes = new Map(); // what each site's home page says, to tell its own words from a person's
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
      // Each hit's page is opened and read while the check goes on, a few at a time.
      const reads = [];
      const waiting = [];
      let reading = 0;
      const readPage = async (r) => {
        if (reading >= 6) await new Promise((go) => waiting.push(go)); else reading++;
        try {
          if (stop.signal.aborted) return;
          const profile = await fetchProfile(r.url, {
            username: r.username, site: r.site, home: sites[r.site]?.urlMain || '', homes, headers: sites[r.site]?.headers || {}, proxy: options.proxy || null,
            timeout: Math.min(options.timeout ?? 20, 12), signal: stop.signal,
          });
          if (profile) send({ type: 'profile', username: r.username, site: r.site, profile });
        } finally {
          const next = waiting.shift();
          if (next) next(); else reading--;
        }
      };
      const result = await runCheck(users, sites, {
        workers: options.workers ?? 20, timeout: options.timeout ?? 20, proxy: options.proxy || null, stop: stop.signal, interval: 1000,
        onStart: (s) => send({ type: 'start', ...s }),
        onHit: (r, { unreliable } = {}) => {
          send({ type: 'hit', username: r.username, site: r.site, url: r.url, source: r.source, adult: Boolean(sites[r.site]?.isNSFW) });
          if (options.profiles !== false && !unreliable && reads.length < MAX_READS) reads.push(readPage(r));
        },
        onProgress: (p) => send({ type: 'progress', ...p }),
      });
      await Promise.allSettled(reads);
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
        return res.end(JSON.stringify({
          app: 'athar', version: VERSION, source: options.source || 'all', top: options.top ?? DEFAULT_TOP, nsfw: Boolean(options.nsfw), profiles: options.profiles !== false,
        }));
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

const HELP = `usage: serve.mjs [-h] [--port PORT] [--no-open] [--source LISTS] [--top N] [--nsfw] [--no-profiles] [--data DATA]
                 [--proxy PROXY] [--workers WORKERS] [--timeout TIMEOUT] [--version]

Athar live search: open a page on this computer, type a name, and watch the full check
(Sherlock, WhatsMyName and Maigret lists, with calibration) find accounts as it runs.
Each profile found is opened and read: its name, bio, photo and the accounts it links to.

options:
  -h, --help           show this help message and exit
  --port PORT          port on 127.0.0.1 (default: ${DEFAULT_PORT}; the next free one if taken)
  --no-open            do not open the page in a browser
  --source LISTS       default lists: sherlock, whatsmyname (wmn), maigret, all (default: all)
  --top N              default Maigret sites, most popular first; 0 = all ~27,000 (default: ${DEFAULT_TOP})
  --nsfw               tick "Include adult sites" on the page: every adult site in all three lists
  --no-profiles        do not open the profile pages found; only report that they exist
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
      workers: { type: 'string' }, timeout: { type: 'string' }, 'no-profiles': { type: 'boolean' },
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
    help: values.help, version: values.version, open: !values['no-open'], profiles: !values['no-profiles'],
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
