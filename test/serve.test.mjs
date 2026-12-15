// serve.mjs: the live search server, against a local site that behaves like a real one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { describe, test } from 'node:test';

import { read, runSync, serve, SKILL, tmpDir } from './helpers.mjs';

process.env.NO_PROXY = '*'; // the fixture sites are on 127.0.0.1

const { allowedRequest, parseSearch, RequestError, startServer } = await import('../skills/athar/scripts/serve.mjs');
const { VERSION } = await import('../skills/athar/scripts/check.mjs');

/** A request to the search server: resolves to { status, headers, body }. */
function call(base, pathname, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(pathname, base);
    const req = http.request(u, { method, headers }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function engine(t) {
  const site = await serve(t, (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.split('/').pop());
    res.writeHead(name === 'alice' ? 200 : 404, { 'Content-Type': 'text/html' });
    res.end(name === 'alice' ? 'Profile of alice' : 'No such user');
  });
  const dir = tmpDir(t);
  const data = path.join(dir, 'sites.json');
  fs.writeFileSync(data, JSON.stringify({
    StatusSite: { url: `${site}/u/{}`, urlMain: site, errorType: 'status_code' },
    AdultSite: { url: `${site}/a/{}`, urlMain: site, errorType: 'status_code', isNSFW: true },
  }));
  const server = await startServer({ port: 0, data: [data], workers: 4, timeout: 5 });
  t.after(server.close);
  const origin = server.url.replace(/\/$/, '');
  return { ...server, origin };
}

describe('parseSearch', () => {
  test('cleans the usernames and reads the lists and depth', () => {
    assert.deepEqual(parseSearch('{"usernames":[" @alice ","alice","bill.gates",""],"source":"sherlock,wmn","top":"2000"}'),
      { users: ['alice', 'bill.gates'], source: 'sherlock,wmn', top: 2000, nsfw: null });
    assert.deepEqual(parseSearch('{"usernames":["josé"]}'), { users: ['josé'], source: null, top: null, nsfw: null });
    assert.equal(parseSearch('{"usernames":["a"],"nsfw":true}').nsfw, true);
    assert.equal(parseSearch('{"usernames":["a"],"nsfw":false}').nsfw, false);
  });

  test('refuses what the check could not run', () => {
    for (const body of ['nope', '{}', '{"usernames":[]}', '{"usernames":["a b"]}', '{"usernames":["a/b"]}',
      JSON.stringify({ usernames: Array.from({ length: 31 }, (_, i) => `u${i}`) }), '{"usernames":["a"],"source":"myspace"}',
      '{"usernames":["a"],"top":-1}', '{"usernames":["a"],"top":1.5}', '{"usernames":["a"],"nsfw":"yes"}', '{"usernames":["a"],"nsfw":1}']) {
      assert.throws(() => parseSearch(body), RequestError, body);
    }
  });
});

describe('allowedRequest', () => {
  const req = (host, origin, method = 'POST') => ({ method, headers: { host, ...(origin ? { origin } : {}) } });
  test('only its own page may search', () => {
    assert.ok(allowedRequest(req('127.0.0.1:7117', 'http://127.0.0.1:7117'), 7117));
    assert.ok(allowedRequest(req('localhost:7117', 'http://localhost:7117'), 7117));
    assert.ok(allowedRequest(req('127.0.0.1:7117', undefined, 'GET'), 7117));
    assert.ok(!allowedRequest(req('127.0.0.1:7117', undefined), 7117), 'a POST without an Origin');
    assert.ok(!allowedRequest(req('127.0.0.1:7117', 'https://example.com'), 7117), 'another site');
    assert.ok(!allowedRequest(req('evil.example:7117', 'http://evil.example:7117'), 7117), 'DNS rebinding');
    assert.ok(!allowedRequest(req('127.0.0.1:7118', 'http://127.0.0.1:7118'), 7117), 'another port');
  });
});

describe('server', () => {
  test('serves the page, the script and its version', async (t) => {
    const { url } = await engine(t);
    const page = await call(url, '/');
    assert.equal(page.status, 200);
    assert.match(page.headers['content-type'], /text\/html/);
    assert.match(page.headers['content-security-policy'], /script-src 'self'/);
    assert.ok(page.body.includes('data-engine="local"') && page.body.includes('/search.js'));
    const js = await call(url, '/search.js');
    assert.equal(js.status, 200);
    assert.equal(js.body, read(path.join(SKILL, 'assets', 'search.js')));
    const info = JSON.parse((await call(url, '/api/info')).body);
    assert.equal(info.version, VERSION);
    assert.equal(info.nsfw, false);
    assert.equal((await call(url, '/nope')).status, 404);
  });

  test('streams a search: hits as they come, then the calibrated rows', async (t) => {
    const { url, origin } = await engine(t);
    const r = await call(url, '/api/search', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames: ['alice', '@bob'] }),
    });
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /ndjson/);
    const events = r.body.trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual([events[0].type, events[1].type, events.at(-1).type], ['loading', 'start', 'done']);
    assert.deepEqual(events.filter((e) => e.type === 'hit').map((e) => e.username), ['alice']);
    const done = events.at(-1);
    assert.equal(done.interrupted, false);
    assert.deepEqual(done.rows.map((row) => [row.username, row.status]), [['alice', 'CLAIMED'], ['bob', 'AVAILABLE']]);
    assert.deepEqual(done.counts, { AVAILABLE: 1, CLAIMED: 1 });
    assert.ok(done.rows.every((row) => row.site === 'StatusSite' && row.adult === false), 'adult sites only when asked for');
  });

  test('adult sites are added and marked when asked for', async (t) => {
    const { url, origin } = await engine(t);
    const r = await call(url, '/api/search', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames: ['alice'], nsfw: true }),
    });
    const events = r.body.trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(events.filter((e) => e.type === 'hit').map((e) => [e.site, e.adult]).sort(), [['AdultSite', true], ['StatusSite', false]]);
    const done = events.at(-1);
    assert.deepEqual(done.rows.map((row) => [row.site, row.status, row.adult]).sort(), [['AdultSite', 'CLAIMED', true], ['StatusSite', 'CLAIMED', false]]);
  });

  test('refuses other sites, other host names and form posts', async (t) => {
    const { url, origin, server } = await engine(t);
    const port = server.address().port;
    const body = '{"usernames":["alice"]}';
    const json = { 'Content-Type': 'application/json' };
    assert.equal((await call(url, '/api/search', { method: 'POST', headers: { ...json, Origin: 'https://example.com' }, body })).status, 403);
    assert.equal((await call(url, '/api/search', { method: 'POST', headers: json, body })).status, 403);
    assert.equal((await call(url, '/api/info', { headers: { Host: `evil.example:${port}` } })).status, 403);
    assert.equal((await call(url, '/api/search', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'text/plain' }, body })).status, 415);
    const bad = await call(url, '/api/search', { method: 'POST', headers: { ...json, Origin: origin }, body: '{"usernames":[]}' });
    assert.equal(bad.status, 400);
    assert.match(JSON.parse(bad.body).error, /no usernames/);
  });
});

describe('command line', () => {
  test('--version and bad arguments', () => {
    const v = runSync('serve', ['--version']);
    assert.equal(v.status, 0);
    assert.equal(v.stdout.trim(), `serve.mjs ${VERSION}`);
    const bad = runSync('serve', ['--port', 'abc']);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /--port/);
    assert.equal(runSync('serve', ['--source', 'myspace']).status, 2);
  });
});
