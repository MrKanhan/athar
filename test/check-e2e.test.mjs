// End to end: check.mjs against local servers that behave like real sites, one per site list.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

import { parseCsv, read, runAsync, serve, tmpDir } from './helpers.mjs';

const CHALLENGE = '<html><span id="challenge-error-text">Checking your browser</span></html>';
const USERS = ['alice', 'bill.gates', 'josé'];

function sherlockSite(req) {
  const [, kind, ...rest] = decodeURIComponent(new URL(req.url, 'http://x').pathname).split('/');
  const name = rest.join('/');
  let [code, body, headers] = [404, 'Not here', {}];
  if (kind === 'status') [code, body] = [['alice', 'bill.gates'].includes(name) ? 200 : 404, 'page'];
  else if (kind === 'msg') [code, body] = [200, name === 'alice' ? 'Profile of alice' : 'No such user'];
  else if (kind === 'waf') [code, body] = [403, 'Forbidden'];
  else if (kind === 'cf') [code, body] = [200, CHALLENGE];
  else if (kind === 'always') [code, body] = [200, 'page'];
  else if (kind === 'prefix') [code, body] = [name === 'alice' || name.split('.')[0] === 'bill' ? 200 : 404, 'page']; // 'bill.<any>' -> 'bill'
  else if (kind === 'flaky') [code, body] = [['alice', 'bill.gates'].includes(name) ? 200 : name.startsWith('bill.') ? 403 : 404, 'page'];
  else if (kind === 'r308') {
    if (name === 'alice') [code, body, headers] = [308, '', { Location: '/r308/alice/' }];
    else if (name === 'alice/') [code, body] = [200, 'page'];
  } else if (kind === 'redir') {
    if (name === 'alice') [code, body] = [200, 'page'];
    else [code, body, headers] = [302, '', { Location: '/home' }];
  }
  return [code, body, headers];
}

function wmnSite(req, payload) {
  const url = new URL(req.url, 'http://x');
  const name = decodeURIComponent(url.pathname.split('/').pop());
  if (url.pathname === '/api') { // POST {"u": name}; answers 200 for both, the text decides
    const u = JSON.parse(payload || '{}').u;
    return [200, u === 'alice' ? '{"taken":true}' : '{"taken":false}', {}];
  }
  if (url.pathname.startsWith('/u/')) return name === 'alice' ? [200, '<div class="profile-ok">alice</div>', {}] : [404, 'nope', {}];
  if (url.pathname.startsWith('/strip/')) return name === 'billgates' ? [200, 'profile-ok', {}] : [404, 'nope', {}]; // dots stripped
  return [404, 'nope', {}];
}

function maigretSite(req) {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/community/members/')) return [200, p.endsWith('/alice') ? '<div class="member-card">alice</div>' : 'No such member', {}];
  if (p.startsWith('/err/')) return [200, 'Rate limited, try later', {}];
  if (p.startsWith('/gone/')) return [403, 'missing', {}]; // ignore403: a 403 means "no such user" here
  return [404, '', {}];
}

function handler(route) {
  return (req, res) => {
    let payload = '';
    req.on('data', (d) => { payload += d; });
    req.on('end', () => {
      const [code, body, headers] = route(req, payload);
      const data = Buffer.from(body);
      res.writeHead(code, { ...headers, 'Content-Length': data.length });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  };
}

const sherlockManifest = (base) => {
  const site = (p, extra) => ({ url: `${base}/${p}/{}`, urlMain: base, ...extra });
  return {
    StatusSite: site('status', { errorType: 'status_code' }),
    MessageSite: site('msg', { errorType: 'message', errorMsg: 'No such user' }),
    WafSite: site('waf', { errorType: 'status_code' }),
    ChallengeSite: site('cf', { errorType: 'message', errorMsg: 'No such user' }),
    AlwaysSite: site('always', { errorType: 'status_code' }),
    PrefixSite: site('prefix', { errorType: 'status_code' }),
    RegexSite: site('status', { errorType: 'status_code', regexCheck: '^[a-z]+$' }),
    RedirectSite: site('redir', { errorType: 'response_url', errorUrl: `${base}/home` }),
    FlakySite: site('flaky', { errorType: 'status_code' }),
    Redirect308Site: site('r308', { errorType: 'status_code' }),
    EmptyTypeSite: site('status', { errorType: [] }),
  };
};

const wmnManifest = (base) => ({
  sites: [
    { name: 'WmnSite', uri_check: `${base}/u/{account}`, e_code: 200, e_string: 'profile-ok', m_code: 404, m_string: 'nope', cat: 'social' },
    { name: 'WmnPost', uri_check: `${base}/api`, uri_pretty: `${base}/p/{account}`, post_body: '{"u":"{account}"}', headers: { 'Content-Type': 'application/json' }, e_code: 200, e_string: '"taken":true', m_code: 200, m_string: '"taken":false', cat: 'social' },
    { name: 'WmnStrip', uri_check: `${base}/strip/{account}`, e_code: 200, e_string: 'profile-ok', m_code: 404, m_string: 'nope', cat: 'social', strip_bad_char: '.' },
    { name: 'StatusSite', uri_check: `${base}/dup/{account}`, e_code: 200, e_string: 'x', m_code: 404, m_string: 'y', cat: 'social' },
  ],
});

const maigretManifest = (base) => ({
  engines: { Forum: { site: { checkType: 'message', absenceStrs: ['No such member'], presenseStrs: ['member-card'], url: '{urlMain}{urlSubpath}/members/{username}' } } },
  sites: {
    MaigretForum: { engine: 'Forum', urlMain: `${base}/`, urlSubpath: '/community', alexaRank: 1 },
    MaigretErrors: { url: `${base}/err/{username}`, checkType: 'message', errors: { 'Rate limited': 'Rate limited' }, alexaRank: 2 },
    MaigretGone: { url: `${base}/gone/{username}`, checkType: 'status_code', ignore403: true, alexaRank: 3 },
    MaigretDisabled: { url: `${base}/x/{username}`, checkType: 'status_code', disabled: true, alexaRank: 4 },
  },
});

const EXPECTED = {
  StatusSite: ['CLAIMED', 'CLAIMED', 'AVAILABLE'],
  MessageSite: ['CLAIMED', 'AVAILABLE', 'AVAILABLE'],
  WafSite: ['WAF', 'WAF', 'WAF'],
  ChallengeSite: ['WAF', 'WAF', 'WAF'],
  AlwaysSite: ['UNRELIABLE', 'UNRELIABLE', 'UNRELIABLE'],
  PrefixSite: ['CLAIMED', 'UNRELIABLE', 'AVAILABLE'],
  RegexSite: ['CLAIMED', 'ILLEGAL', 'ILLEGAL'],
  RedirectSite: ['CLAIMED', 'AVAILABLE', 'AVAILABLE'],
  FlakySite: ['CLAIMED', 'UNKNOWN', 'AVAILABLE'],
  Redirect308Site: ['CLAIMED', 'AVAILABLE', 'AVAILABLE'],
  EmptyTypeSite: ['UNKNOWN', 'UNKNOWN', 'UNKNOWN'],
  WmnSite: ['CLAIMED', 'AVAILABLE', 'AVAILABLE'],
  WmnPost: ['CLAIMED', 'AVAILABLE', 'AVAILABLE'],
  WmnStrip: ['AVAILABLE', 'CLAIMED', 'AVAILABLE'],
  'StatusSite (WhatsMyName)': ['AVAILABLE', 'AVAILABLE', 'AVAILABLE'],
  MaigretForum: ['CLAIMED', 'AVAILABLE', 'AVAILABLE'],
  MaigretErrors: ['WAF', 'WAF', 'WAF'],
  MaigretGone: ['AVAILABLE', 'AVAILABLE', 'AVAILABLE'],
};

describe('end to end', () => {
  const ctx = {};
  const cleanups = [];
  const t = { after: (fn) => cleanups.push(fn) }; // hooks have no t.after
  after(() => Promise.all(cleanups.map((fn) => fn())));
  before(async () => {
    const [s, w, m] = await Promise.all([sherlockSite, wmnSite, maigretSite].map((r) => serve(t, handler(r))));
    const dir = tmpDir(t);
    ctx.out = path.join(dir, 'out dir');
    fs.mkdirSync(path.join(ctx.out, '.work'), { recursive: true });
    const files = [['sherlock.json', sherlockManifest(s)], ['wmn.json', wmnManifest(w)], ['maigret.json', maigretManifest(m)]].map(([n, j]) => {
      const p = path.join(ctx.out, n);
      fs.writeFileSync(p, JSON.stringify(j));
      return p;
    });
    ctx.csv = path.join(ctx.out, 'results.csv');
    ctx.log = path.join(ctx.out, 'check.log');
    ctx.proc = await runAsync('check', [...USERS, ...files.flatMap((f) => ['--data', f]), '--out', ctx.csv, '--log', ctx.log, '--timeout', '5']);
    if (!fs.existsSync(ctx.csv)) throw new Error(`no results.csv (exit ${ctx.proc.status}):\n${ctx.proc.stderr}\n${fs.existsSync(ctx.log) ? read(ctx.log) : ''}`);
    ctx.rows = new Map(parseCsv(read(ctx.csv)).map((r) => [`${r.username}|${r.site}`, r]));
  });

  test('exit code', () => assert.equal(ctx.proc.status, 0, ctx.proc.stderr));

  test('statuses', () => {
    for (const [site, statuses] of Object.entries(EXPECTED)) {
      USERS.forEach((u, i) => assert.equal(ctx.rows.get(`${u}|${site}`)?.status, statuses[i], `${u} on ${site}`));
    }
  });

  test('every row is accounted for, the disabled site is skipped', () => {
    assert.equal(ctx.rows.size, Object.keys(EXPECTED).length * USERS.length);
  });

  test('rows carry their source list', () => {
    assert.equal(ctx.rows.get('alice|StatusSite').source, 'sherlock');
    assert.equal(ctx.rows.get('alice|WmnSite').source, 'whatsmyname');
    assert.equal(ctx.rows.get('alice|MaigretForum').source, 'maigret');
    assert.match(ctx.rows.get('alice|WmnPost').url, /\/p\/alice$/);
    assert.match(ctx.rows.get('alice|MaigretErrors').context, /site error: Rate limited/);
  });

  test('non-ASCII username is percent-encoded', () => {
    assert.match(ctx.rows.get('josé|StatusSite').url, /jos%C3%A9/);
  });

  test('log is UTF-8 and complete', () => {
    const log = read(ctx.log);
    assert.match(log, /check\.mjs \d+\.\d+\.\d+: 3 usernames x 18 sites/);
    assert.match(log, /Findings \(after calibration\):/);
    assert.match(log, /^took \d+m\d{2}s$/m);
    assert.match(log, /\[\+\] alice/);
    assert.equal(ctx.proc.stdout, '');
  });

  test('inconclusive recheck is not partial', () => { // a PARTIAL mark would make the report say "stopped early"
    const log = read(ctx.log);
    assert.match(log, /Findings \(after calibration\): 1 unconfirmed hits moved to UNKNOWN/);
    assert.doesNotMatch(log, /PARTIAL:/);
  });

  test('started written when work dir exists', () => {
    assert.match(read(path.join(ctx.out, '.work', 'started')).trim(), /^\d+$/);
  });
});

describe('interrupt', () => {
  test('Ctrl-C writes the finished rows, marks the run PARTIAL and exits 130', { skip: process.platform === 'win32' && 'POSIX signals' }, async (t) => {
    const base = await serve(t, (req, res) => {
      if (req.url.includes('/slow/')) return; // never answers
      res.writeHead(404).end();
    });
    const dir = tmpDir(t);
    const data = path.join(dir, 'data.json');
    fs.writeFileSync(data, JSON.stringify({
      Fast: { url: `${base}/fast/{}`, errorType: 'status_code' },
      Slow: { url: `${base}/slow/{}`, errorType: 'status_code' },
    }));
    const csv = path.join(dir, 'r.csv');
    const log = path.join(dir, 'c.log');
    const { spawn } = await import('node:child_process');
    const { cleanEnv, script } = await import('./helpers.mjs');
    const child = spawn(process.execPath, [script('check'), 'alice', '--data', data, '--out', csv, '--log', log, '--workers', '4'], { env: cleanEnv() });
    const code = await new Promise((resolve) => {
      const poll = setInterval(() => {
        if (fs.existsSync(log) && read(log).includes('check.mjs')) { clearInterval(poll); setTimeout(() => child.kill('SIGINT'), 300); }
      }, 50);
      child.on('close', resolve);
    });
    assert.equal(code, 130);
    assert.match(read(log), /PARTIAL: 1\/2 checked/);
    assert.equal(parseCsv(read(csv)).length, 1);
  });

  // check.mjs runs the check in a child process (see relaunch()). On POSIX nothing ends that child when the parent is
  // killed outright, so the child must notice and stop by itself. (Windows ends it together with the parent.)
  test('a hard-killed parent leaves no run behind', { skip: process.platform === 'win32' && 'Windows ends the child with the parent' }, async (t) => {
    const base = await serve(t, (req, res) => {
      if (req.url.includes('/slow/')) return; // never answers
      res.writeHead(404).end();
    });
    const dir = tmpDir(t);
    const data = path.join(dir, 'data.json');
    fs.writeFileSync(data, JSON.stringify({
      Fast: { url: `${base}/fast/{}`, errorType: 'status_code' },
      Slow: { url: `${base}/slow/{}`, errorType: 'status_code' },
    }));
    const csv = path.join(dir, 'r.csv');
    const log = path.join(dir, 'c.log');
    const { spawn } = await import('node:child_process');
    const { cleanEnv, script } = await import('./helpers.mjs');
    const env = cleanEnv();
    delete env.UV_THREADPOOL_SIZE; // take the relaunch path
    const parent = spawn(process.execPath, [script('check'), 'alice', '--data', data, '--out', csv, '--log', log, '--timeout', '60'], { env, stdio: 'ignore' });
    await new Promise((resolve) => {
      const poll = setInterval(() => {
        if (fs.existsSync(log) && read(log).includes('check.mjs')) { clearInterval(poll); setTimeout(resolve, 300); }
      }, 50);
    });
    parent.kill('SIGKILL');
    const deadline = Date.now() + 10000;
    while (!(fs.existsSync(csv) && read(log).includes('PARTIAL')) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    assert.match(read(log), /PARTIAL: 1\/2 checked/);
    assert.equal(parseCsv(read(csv)).length, 1);
  });
});
