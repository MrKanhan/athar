import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import * as check from '../skills/athar/scripts/check.mjs';
import { read, runSync, tmpDir } from './helpers.mjs';

const { Job } = check;

describe('fill', () => {
  test('nested', () => {
    assert.deepEqual(check.fill({ a: ['{}x', 1], b: '{}' }, 'bob'), { a: ['bobx', 1], b: 'bob' });
  });
  test('every placeholder, and $ patterns stay literal', () => {
    assert.equal(check.fill('{}/{}', "$&$'"), "$&$'/$&$'");
  });
});

describe('quote', () => {
  test('matches urllib.parse.quote(safe="")', () => {
    assert.equal(check.quote("a.b_c-d~e!'()*/ é"), "a.b_c-d~e%21%27%28%29%2A%2F%20%C3%A9");
  });
});

describe('text decoding', () => {
  test('utf-8 with BOM, utf-16 LE/BE with BOM', () => {
    assert.equal(check.decodeText(Buffer.from([0xef, 0xbb, 0xbf, 0x61])), 'a');
    assert.equal(check.decodeText(Buffer.from('\uFEFFjosé', 'utf16le')), 'josé');
    assert.equal(check.decodeText(Buffer.from([0xfe, 0xff, 0x00, 0x61])), 'a');
  });
  test('cp1252 is rejected', () => {
    assert.throws(() => check.decodeText(Buffer.from([0x6a, 0x6f, 0x73, 0xe9])), TypeError);
  });
  test('splitLines like Python', () => {
    assert.deepEqual(check.splitLines('a\r\nb\rc\nd\n'), ['a', 'b', 'c', 'd']);
    assert.deepEqual(check.splitLines(''), []);
  });
});

describe('pyRegex', () => {
  test('\\w is Unicode-aware like Python', () => {
    assert.ok(check.pyRegex('^\\w+$').test('josé'));
    assert.ok(!check.pyRegex('^[a-z]+$').test('josé'));
    assert.ok(check.pyRegex('^[\\w.]+$').test('bill.gates'));
  });
  test('Python-only syntax is translated', () => {
    assert.ok(check.pyRegex('(?i)^ABC$').test('abc'));
    assert.ok(check.pyRegex('^(?P<a>x)(?P=a)$').test('xx'));
    assert.ok(check.pyRegex('\\Aab\\Z').test('ab'));
  });
  test('invalid patterns throw', () => {
    assert.throws(() => check.pyRegex('(unclosed'));
  });
});

describe('allowed', () => {
  test('regex check', () => {
    const info = { url: 'https://x.test/{}', regexCheck: '^[a-z]+$' };
    assert.ok(check.allowed(info, 'bill'));
    assert.ok(!check.allowed(info, 'bill.gates'));
  });
  test('subdomain template', () => {
    const info = { url: 'https://{}.x.test' };
    assert.ok(check.allowed(info, 'billgates'));
    assert.ok(!check.allowed(info, 'bill.gates'));
    assert.ok(!check.allowed(info, 'bill_gates'));
  });
});

describe('shape', () => {
  test('separators', () => {
    assert.equal(check.shape('billgates'), '');
    assert.equal(check.shape('bill.gates'), '.');
    assert.equal(check.shape('a_b-c.d'), '-._');
    assert.equal(check.shape('γιώργος'), '');
    assert.equal(check.shape('کاروان'), '');
  });
});

describe('randomLike', () => {
  test('same separators', () => {
    assert.match(check.randomLike('bill.gates', { url: 'https://x.test/{}' }), /^[a-z]{8,}\.[a-z]{8,}$/);
  });
  test('keep first', () => {
    assert.match(check.randomLike('bill.gates', { url: 'https://x.test/{}' }, true), /^bill\.[a-z]{8,}$/);
  });
  test('falls back to same length', () => {
    assert.match(check.randomLike('bill', { url: 'https://x.test/{}', regexCheck: '^[a-z]{4}$' }), /^[a-z]{4}$/);
  });
  test('impossible', () => {
    assert.equal(check.randomLike('bill', { url: 'https://x.test/{}', regexCheck: '^\\d+$' }), null);
  });
  test('malformed regex gives no control request', () => {
    assert.equal(check.randomLike('bill', { url: 'https://x.test/{}', regexCheck: '(' }), null);
  });
});

describe('planCalibration', () => {
  test('skips a username the site cannot mimic', () => { // 'abcdefghij.klm' is too long for the regex
    const sites = { S: { url: 'https://x.test/{}', regexCheck: '^[a-z.]{1,12}$' } };
    const plan = check.planCalibration(['abcdefghij.klm', 'bill.gates'], sites);
    assert.match(plan.get(check.key('S', '.')), /^[a-z]{4}\.[a-z]{5}$/);
  });
  test('one entry per site and shape', () => {
    const sites = { A: { url: 'https://a.test/{}' }, B: { url: 'https://b.test/{}' } };
    const plan = check.planCalibration(['alice', 'bob', 'bill.gates'], sites);
    assert.deepEqual(new Set(plan.keys()), new Set([check.key('A', ''), check.key('A', '.'), check.key('B', ''), check.key('B', '.')]));
  });
  test('impossible shape is absent', () => {
    assert.equal(check.planCalibration(['bill'], { S: { url: 'https://x.test/{}', regexCheck: '^\\d+$' } }).size, 0);
  });
});

const row = (site, status = 'AVAILABLE', username = 'u') => ({ username, site, url: '', status, context: '' });
const hit = (username) => row('S', 'CLAIMED', username);

describe('Pool', () => {
  test('runs at most size jobs at once, in order', async () => {
    const pool = new check.Pool(2);
    let active = 0;
    let peak = 0;
    const order = [];
    const jobs = [1, 2, 3, 4, 5].map((n) => pool.submit(async () => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      order.push(n); active--;
      return n;
    }));
    await Promise.all(jobs.map((j) => j.wait()));
    assert.equal(peak, 2);
    assert.deepEqual(jobs.map((j) => j.result), [1, 2, 3, 4, 5]);
  });
  test('shutdown cancels queued and running jobs', async () => {
    const pool = new check.Pool(1);
    const running = pool.submit((signal) => new Promise((r) => signal.addEventListener('abort', () => r('late'))));
    const queued = pool.submit(async () => 'never');
    await new Promise((r) => setTimeout(r, 5));
    pool.shutdown();
    assert.ok(running.cancelled && queued.cancelled);
    assert.ok(!running.done && !queued.done);
    assert.equal(pool.submit(async () => 1).cancelled, true);
  });
});

describe('track', () => {
  test('collects all and reports claimed', async () => {
    const jobs = Array.from({ length: 300 }, () => new Job(null));
    const order = [...jobs.keys()].sort(() => Math.random() - 0.5);
    setTimeout(() => order.forEach((i) => jobs[i].finish(row(`s${i}`, i % 10 === 0 ? 'CLAIMED' : 'AVAILABLE'))), 1);
    const rows = [];
    const seen = [];
    await check.track(jobs, rows, [], { onClaimed: (r) => seen.push(r) });
    assert.equal(rows.length, 300);
    assert.equal(seen.length, 30);
  });
  test('counts calibration but does not collect it', async () => {
    const rows = [];
    const lines = [];
    await check.track([Job.resolved(row('a')), Job.resolved(row('b'))], rows,
      [0, 1, 2].map(() => Job.resolved(row('c'))), { onProgress: (p) => lines.push(check.progressLine(p)) });
    assert.equal(rows.length, 2);
    assert.match(lines.at(-1), /^progress 5\/5 \(100%\)/);
  });
  test('cancelled jobs settle the run but are not counted as progress', async () => {
    const pending = new Job(null);
    const lines = [];
    const done = check.track([Job.resolved(row('a')), pending], [], [], { onProgress: (p) => lines.push(check.progressLine(p)) });
    pending.cancel();
    await done;
    assert.match(lines.at(-1), /^progress 1\/2 \(50%\)/);
  });
  test('no jobs resolves at once', async () => {
    await check.track([], []);
  });
});

describe('settle', () => {
  test('inconclusive recheck moves to unknown', () => {
    for (const status of ['WAF', 'UNKNOWN', 'ILLEGAL']) {
      const r = hit('bill.gates');
      const n = check.settle([r], [[r, 'bill.x', Job.resolved({ status })]], new Map(), new Set([r]), false);
      assert.deepEqual([n, r.status], [1, 'UNKNOWN'], status);
      assert.match(r.context, /inconclusive/);
    }
  });
  test('available recheck confirms', () => {
    const r = hit('bill.gates');
    assert.equal(check.settle([r], [[r, 'bill.x', Job.resolved({ status: 'AVAILABLE' })]], new Map(), new Set([r]), false), 0);
    assert.equal(r.status, 'CLAIMED');
  });
  test('claimed recheck is unreliable', () => {
    const r = hit('bill.gates');
    assert.equal(check.settle([r], [[r, 'bill.x', Job.resolved({ status: 'CLAIMED' })]], new Map(), new Set([r]), false), 0);
    assert.equal(r.status, 'UNRELIABLE');
  });
  test('claimed calibration makes the site unreliable', () => {
    const r = hit('alice');
    const a = row('S', 'AVAILABLE', 'bob');
    check.settle([r, a], [], new Map([[check.key('S', ''), Job.resolved({ status: 'CLAIMED' })]]), new Set([r]), false);
    assert.equal(r.status, 'UNRELIABLE');
    assert.equal(a.status, 'UNRELIABLE');
  });
  test('interrupted before calibration', () => {
    const r = hit('alice');
    assert.equal(check.settle([r], [], new Map([[check.key('S', ''), new Job(null)]]), new Set([r]), true), 1);
    assert.equal(r.status, 'UNKNOWN');
    assert.match(r.context, /before calibration/);
  });
  test('pending calibration without interrupt keeps hit', () => {
    const r = hit('alice');
    assert.equal(check.settle([r], [], new Map([[check.key('S', ''), new Job(null)]]), new Set([r]), false), 0);
    assert.equal(r.status, 'CLAIMED');
  });
  test('interrupted before recheck was queued', () => {
    const sep = hit('bill.gates');
    const plain = hit('alice');
    assert.equal(check.settle([sep, plain], [], new Map(), new Set(), true), 1);
    assert.equal(sep.status, 'UNKNOWN');
    assert.match(sep.context, /interrupted before the prefix recheck/);
    assert.equal(plain.status, 'CLAIMED');
  });
  test('counted once', () => {
    const r = hit('bill.gates');
    assert.equal(check.settle([r], [[r, 'bill.x', new Job(null)]], new Map(), new Set(), true), 1);
  });
});

describe('findingsNote', () => {
  test('notes', () => {
    assert.equal(check.findingsNote(false, 9, 9, 2), ' 2 unconfirmed hits moved to UNKNOWN');
    assert.equal(check.findingsNote(true, 5, 9, 1), ' PARTIAL: 5/9 checked, 1 unconfirmed hits moved to UNKNOWN');
    assert.equal(check.findingsNote(true, 5, 9, 0), ' PARTIAL: 5/9 checked');
    assert.equal(check.findingsNote(false, 9, 9, 0), '');
  });
});

describe('site lists', () => {
  const wmn = {
    sites: [
      { name: 'Wmn', uri_check: 'https://api.wmn.test/u/{account}', uri_pretty: 'https://wmn.test/{account}', e_code: 200, e_string: '"id":', m_code: 404, m_string: 'nope', cat: 'social' },
      { name: 'Post', uri_check: 'https://post.test/api', post_body: '{"u":"{account}"}', headers: { 'Content-Type': 'application/json' }, e_code: 200, e_string: 'taken', m_code: 302, m_string: '', cat: 'tech', strip_bad_char: '.' },
      { name: 'Adult', uri_check: 'https://adult.test/{account}', e_code: 200, e_string: 'x', m_code: 404, m_string: 'y', cat: 'xx NSFW xx' },
      { name: 'Invalid', uri_check: 'https://invalid.test/{account}', e_code: 200, e_string: 'x', m_code: 404, m_string: 'y', cat: 'misc', valid: false },
      { name: 'Mentions', uri_check: 'https://archive.test/search.php?query={account}', e_code: 200, e_string: 'x', m_code: 200, m_string: 'y', cat: 'archived' },
    ],
  };
  const maigret = {
    engines: { Forum: { site: { checkType: 'message', absenceStrs: ['No member'], presenseStrs: ['member-card'], url: '{urlMain}{urlSubpath}/members/{username}' } } },
    sites: {
      Big: { url: 'https://big.test/{username}', urlMain: 'https://big.test/', checkType: 'status_code', alexaRank: 3, tags: ['social'] },
      Forum1: { engine: 'Forum', urlMain: 'https://forum.test/', urlSubpath: '/community', alexaRank: 1 },
      Off: { url: 'https://off.test/{username}', checkType: 'status_code', alexaRank: 2, disabled: true },
      Id: { url: 'https://id.test/{username}', checkType: 'status_code', alexaRank: 4, type: 'vk_id' },
      Tor: { url: 'http://x.onion/{username}', checkType: 'status_code', alexaRank: 5, protocol: 'tor' },
      Token: { url: 'https://tok.test/{username}', checkType: 'message', alexaRank: 6, activation: { method: 'x' } },
      Adult: { url: 'https://xxx.test/{username}', checkType: 'status_code', alexaRank: 7, tags: ['porn'] },
      Unranked: { url: 'https://zzz.test/{username}', checkType: 'status_code', ignore403: true, errors: { 'Rate limited': 'Rate limited' } },
      Papers: { url: 'https://papers.test/search?q={username}', checkType: 'message', absenceStrs: ['0 results'], alexaRank: 8 },
    },
  };

  test('detectFormat', () => {
    assert.equal(check.detectFormat(wmn), 'whatsmyname');
    assert.equal(check.detectFormat(maigret), 'maigret');
    assert.equal(check.detectFormat({ GitHub: { url: 'x', errorType: 'status_code' } }), 'sherlock');
  });

  test('WhatsMyName entries', () => {
    const s = check.fromWhatsMyName(wmn);
    assert.deepEqual(Object.keys(s), ['Wmn', 'Post', 'Adult']);
    assert.equal(s.Wmn.url, 'https://wmn.test/{}');
    assert.equal(s.Wmn.urlProbe, 'https://api.wmn.test/u/{}');
    assert.deepEqual([s.Wmn.claimCode, s.Wmn.presenceStrs, s.Wmn.errorCode, s.Wmn.source], [200, ['"id":'], [404], 'whatsmyname']);
    assert.deepEqual([s.Post.request_method, s.Post.request_payload, s.Post.noRedirect, s.Post.stripChars], ['POST', '{"u":"{}"}', true, '.']);
    assert.equal(s.Adult.isNSFW, true);
  });

  test('Maigret entries: engines, filters, ranking, top', () => {
    const all = check.fromMaigret(maigret, 0);
    assert.deepEqual(Object.keys(all), ['Forum1', 'Big', 'Adult', 'Unranked']);
    assert.equal(all.Forum1.url, 'https://forum.test/community/members/{}');
    assert.deepEqual([all.Forum1.errorType, all.Forum1.errorMsg, all.Forum1.presenceStrs], ['message', ['No member'], ['member-card']]);
    assert.equal(all.Big.request_method, 'GET');
    assert.equal(all.Adult.isNSFW, true);
    assert.deepEqual(all.Unranked.errorCode, [403]);
    assert.deepEqual(all.Unranked.errorPages, { 'Rate limited': 'Rate limited' });
    assert.deepEqual(Object.keys(check.fromMaigret(maigret, 2)), ['Forum1', 'Big']);
  });

  test('Maigret with adult sites: every one is kept, beyond top', () => {
    assert.deepEqual(Object.keys(check.fromMaigret(maigret, 2, { nsfw: true })), ['Forum1', 'Big', 'Adult']);
    const cams = { sites: {
      Top: { url: 'https://top.test/{username}', checkType: 'status_code', alexaRank: 1 },
      Cam: { url: 'https://cam.test/{username}', checkType: 'status_code', alexaRank: 9, tags: ['webcam'] },
      Small: { url: 'https://small.test/{username}', checkType: 'status_code', alexaRank: 5 },
    } };
    assert.deepEqual(Object.keys(check.fromMaigret(cams, 1)), ['Top']);
    const all = check.fromMaigret(cams, 1, { nsfw: true });
    assert.deepEqual(Object.keys(all), ['Top', 'Cam']);
    assert.equal(all.Cam.isNSFW, true);
  });

  test('isSearchUrl: general search pages, not account checks', () => {
    for (const url of ['https://archive.org/search.php?query=creator:{}', 'https://op.gg/lol/summoners/search?q={}&region=na',
      'https://zenodo.org/search?q=name%3A%22{}%22&l=list', 'https://commons.datacite.org/?query=creators.name:{}', 'https://mcuuid.net/?q={}']) {
      assert.equal(check.isSearchUrl(url), true, url);
    }
    for (const url of ['https://github.com/{}', 'https://forum.test/search.php?author={}', 'https://www.avforums.com/members/?username={}',
      'https://x.test/index.php?app=core&module=search&type=core_members&q={}', 'https://mastodon.social/api/v2/search?q={}&type=accounts',
      'https://stackoverflow.com/users/filter?search={}', 'https://{}.tumblr.com', 'https://q.test/{}?q=static', 'not a url {}']) {
      assert.equal(check.isSearchUrl(url), false, url);
    }
  });

  test('search pages are left out unless asked for', () => {
    assert.ok(!('Mentions' in check.fromWhatsMyName(wmn)));
    assert.ok('Mentions' in check.fromWhatsMyName(wmn, { keepSearch: true }));
    assert.ok(!('Papers' in check.fromMaigret(maigret, 0)));
    assert.equal(check.fromMaigret(maigret, 0, { keepSearch: true }).Papers.url, 'https://papers.test/search?q={}');
  });

  test('hostKey', () => {
    assert.equal(check.hostKey({ url: 'https://www.GitHub.com/{}' }), 'github.com');
    assert.equal(check.hostKey({ url: 'https://{}.tumblr.com' }), 'tumblr.com');
    assert.equal(check.hostKey({ url: 'http://127.0.0.1:8080/u/{}' }), '127.0.0.1:8080');
  });

  test('merge: a platform is checked once, by the first list', () => {
    const merged = check.mergeSources([
      ['sherlock', { GitHub: { url: 'https://www.github.com/{}', source: 'sherlock' }, Gist: { url: 'https://gist.github.com/{}', source: 'sherlock' } }],
      ['whatsmyname', { Github: { url: 'https://github.com/{}', source: 'whatsmyname' }, Other: { url: 'https://other.test/{}', source: 'whatsmyname' }, Other2: { url: 'https://other.test/u/{}', source: 'whatsmyname' } }],
      ['maigret', { GitHub: { url: 'https://github.com/{}', source: 'maigret' }, Gist: { url: 'https://new.test/{}', source: 'maigret' } }],
    ]);
    assert.deepEqual(Object.keys(merged), ['GitHub', 'Gist', 'Other', 'Other2', 'Gist (Maigret)']);
    assert.equal(merged.GitHub.source, 'sherlock');
  });

  test('parseSources', () => {
    assert.deepEqual(check.parseSources('maigret,wmn'), ['whatsmyname', 'maigret']);
    assert.deepEqual(check.parseSources(['all']), ['sherlock', 'whatsmyname', 'maigret']);
    assert.throws(() => check.parseSources('nope'), /unknown list 'nope'/);
  });

  test('loadSites from --data files, with --site and --nsfw', async (t) => {
    const dir = tmpDir(t);
    const files = [['s.json', { $schema: 'x', GitHub: { url: 'https://github.com/{}', errorType: 'status_code' }, Bad: { url: 'x' } }], ['w.json', wmn], ['m.json', maigret]]
      .map(([n, j]) => { const p = path.join(dir, n); fs.writeFileSync(p, JSON.stringify(j)); return p; });
    const sites = await check.loadSites({ data: files, top: 0 });
    assert.deepEqual(Object.keys(sites), ['GitHub', 'Wmn', 'Post', 'Forum1', 'Big', 'Unranked']);
    assert.ok('Adult' in await check.loadSites({ data: files, top: 0, nsfw: true }));
    assert.deepEqual(Object.keys(await check.loadSites({ data: files, top: 0, site: ['adult', 'github'] })), ['GitHub', 'Adult']);
    assert.deepEqual(Object.keys(await check.loadSites({ data: files, top: 0, site: ['papers', 'mentions'] })), ['Mentions', 'Papers']);
  });
});

describe('proxyFor', () => {
  test('explicit wins and gets a scheme; environment honours NO_PROXY', () => {
    const saved = { ...process.env };
    try {
      assert.equal(check.proxyFor('https://a.test/', '127.0.0.1:8080'), 'http://127.0.0.1:8080');
      process.env.HTTPS_PROXY = 'http://p:1';
      delete process.env.NO_PROXY;
      delete process.env.no_proxy;
      assert.equal(check.proxyFor('https://a.test/'), 'http://p:1');
      process.env.NO_PROXY = '.test';
      assert.equal(check.proxyFor('https://a.test/'), null);
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });
});

describe('toCsv', () => {
  test('quotes like Python csv and ends lines with CRLF', () => {
    const csv = check.toCsv([{ username: 'a', site: 'S,1', url: 'u', status: 'CLAIMED', http: 200, ms: 5, context: 'say "hi"', source: 'sherlock' }]);
    assert.equal(csv, 'username,site,url,status,http,ms,context,source\r\na,"S,1",u,CLAIMED,200,5,"say ""hi""",sherlock\r\n');
    assert.equal(check.toCsv([], false), '');
  });
});

describe('CLI', () => {
  test('version', () => {
    const r = runSync('check', ['--version']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`check\\.mjs ${check.VERSION.replace(/\./g, '\\.')}`));
  });

  test('help', () => {
    const r = runSync('check', ['--help']);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /--source LISTS/);
  });

  test('init writes started once', (t) => {
    const out = path.join(tmpDir(t), 'out dir', 'bill-gates');
    assert.equal(runSync('check', ['--init', out]).status, 0);
    const started = path.join(out, '.work', 'started');
    const first = read(started);
    assert.match(first.trim(), /^\d+$/);
    assert.equal(runSync('check', ['--init', out]).status, 0);
    assert.equal(read(started), first);
  });

  test('no usernames is an error', () => {
    assert.equal(runSync('check', []).status, 2);
  });

  test('bad options are usage errors', () => {
    for (const args of [['x', '--workers', '0'], ['x', '--source', 'nope'], ['x', '--top', '-1'], ['x', '--bogus']]) {
      const r = runSync('check', args);
      assert.equal(r.status, 2, args.join(' '));
      assert.match(r.stderr, /error:/);
    }
  });

  const runWithFile = (dir, buf) => {
    const users = path.join(dir, 'usernames.txt');
    fs.writeFileSync(users, buf);
    const data = path.join(dir, 'data.json');
    fs.writeFileSync(data, '{}');
    const log = path.join(dir, 'check.log');
    return [runSync('check', ['--file', users, '--data', data, '--out', path.join(dir, 'results.csv'), '--log', log]), log];
  };

  test('utf-16 username file is read', (t) => { // PowerShell 5.1 '>' writes UTF-16
    const [r, log] = runWithFile(tmpDir(t), Buffer.from('\uFEFFjosé\r\n@alice\r\n', 'utf16le'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(read(log), /2 usernames x 0 sites/);
  });

  test('non-utf-8 username file fails on the console', (t) => { // PowerShell 5.1 Set-Content writes cp1252
    const [r] = runWithFile(tmpDir(t), Buffer.from([0x6a, 0x6f, 0x73, 0xe9, 0x0a]));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /UTF-8/);
  });
});
