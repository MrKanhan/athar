import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import * as render from '../skills/athar/scripts/render_report.mjs';
import { ROOT, SKILL, read, runAsync, runSync, serve, tmpDir } from './helpers.mjs';

const TPL = '<html><script id="report-data" type="application/json">__REPORT_DATA__</script></html>\n';
const SAMPLE = path.join(ROOT, 'test', 'fixtures', 'sample_report.json');
const TEMPLATE = path.join(SKILL, 'assets', 'template.html');

const extract = (html) => JSON.parse(/<script id="report-data" type="application\/json">(.*?)<\/script>/s.exec(html)[1]);

function setup(t) {
  const dir = tmpDir(t);
  const out = path.join(dir, 'out dir');
  fs.mkdirSync(path.join(out, '.work'), { recursive: true });
  const tpl = path.join(dir, 'tpl.html');
  fs.writeFileSync(tpl, TPL);
  const write = (name, data) => fs.writeFileSync(path.join(out, name), data);
  const report = (data, enc = 'utf8') => write('report.json', enc === 'utf16' ? Buffer.from(`\uFEFF${JSON.stringify(data)}`, 'utf16le') : Buffer.from(JSON.stringify(data), enc));
  const run = (args = [], template = true) => runSync('render_report', [out, ...(template ? ['--template', tpl] : []), ...args]);
  const html = () => read(path.join(out, 'report.html'));
  return { out, write, report, run, html };
}

describe('render CLI', () => {
  test('script in a bio cannot break out', (t) => {
    const s = setup(t);
    fs.copyFileSync(SAMPLE, path.join(s.out, 'report.json'));
    const r = s.run();
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(s.html(), /<script>alert/);
    assert.equal(extract(s.html()).profiles[0].bio, '</script><script>alert(1)</script>');
  });

  test('$ patterns in the data stay literal', (t) => {
    const s = setup(t);
    fs.copyFileSync(SAMPLE, path.join(s.out, 'report.json'));
    assert.equal(s.run().status, 0);
    assert.equal(extract(s.html()).profiles[2].username, "$& $1 $'");
  });

  test('default template renders the sample', (t) => {
    const s = setup(t);
    fs.copyFileSync(SAMPLE, path.join(s.out, 'report.json'));
    const r = s.run([], false);
    assert.equal(r.status, 0, r.stderr);
    const html = s.html();
    assert.equal(extract(html).subject.name, 'Jane Example');
    assert.match(html, /D\.demo/);
    assert.match(html, /photo_credit/);
    assert.equal(r.stdout.trim(), path.resolve(s.out, 'report.html'));
  });

  test('method is filled from the run files', (t) => {
    const s = setup(t);
    s.write('.work/started', String(Math.floor(Date.now() / 1000) - 3725));
    s.write('check.log', 'check.mjs 1.0.0: 2 usernames x 3 sites\nFindings (after calibration):\ntook 2m41s\n');
    s.write('results.csv', 'username,site,url,status,http,ms,context,source\r\n'
      + ['a', 'b'].flatMap((u) => [['S1', 'sherlock'], ['S2', 'sherlock'], ['S3', 'maigret']].map(([site, src]) => `${u},${site},u,AVAILABLE,404,1,,${src}\r\n`)).join(''));
    s.report({ method: { brief: 'x', date: '2020-01-01' } });
    assert.equal(s.run().status, 0);
    const m = extract(s.html()).method;
    assert.equal(m.date, '2020-01-01');
    assert.equal(m.brief, 'x');
    assert.match(m.duration, /^1h02m0\ds/);
    assert.equal(m.bulk_check, 'done in 2m41s');
    assert.deepEqual([m.sites, m.variants], [3, 2]);
    assert.equal(m.sources, 'Sherlock 2 · Maigret 1');
  });

  test('a CSV without a source column counts as Sherlock', (t) => {
    const s = setup(t);
    s.write('results.csv', 'username,site,url,status,http,ms,context\r\na,S1,u,AVAILABLE,404,1,\r\n');
    s.report({});
    assert.equal(s.run().status, 0);
    assert.equal(extract(s.html()).method.sources, 'Sherlock 1');
  });

  test('without run files', (t) => {
    const s = setup(t);
    s.report({ subject: { name: 'X' } });
    assert.equal(s.run().status, 0);
    const m = extract(s.html()).method;
    assert.equal(m.bulk_check, 'not run');
    assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!('sites' in m));
  });

  test('partial and utf-16 log', (t) => {
    const s = setup(t);
    s.write('check.log', Buffer.from('\uFEFFFindings (after calibration): PARTIAL: 10/20 checked\ntook 0m05s\n', 'utf16le'));
    s.report({});
    assert.equal(s.run().status, 0);
    assert.equal(extract(s.html()).method.bulk_check, 'done in 0m05s (partial: stopped early)');
  });

  test('BOM and UTF-16 reports', (t) => {
    const s = setup(t);
    s.write('report.json', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(JSON.stringify({ subject: { name: 'Ζωή' } }))]));
    assert.equal(s.run().status, 0);
    assert.equal(extract(s.html()).subject.name, 'Ζωή');
    s.report({ subject: { name: 'کاروان' } }, 'utf16');
    const r = s.run();
    assert.equal(r.status, 0, r.stderr);
    assert.equal(extract(s.html()).subject.name, 'کاروان');
  });

  test('a cp1252 report fails cleanly', (t) => { // PowerShell 5.1 Set-Content
    const s = setup(t);
    s.write('report.json', Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xe9, 0x22, 0x7d]));
    const r = s.run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /error:.*UTF-8/);
    assert.doesNotMatch(r.stderr, /at .*\.mjs/);
  });

  test('null method fields are filled', (t) => {
    const s = setup(t);
    s.report({ method: { date: null, bulk_check: null } });
    assert.equal(s.run().status, 0);
    const m = extract(s.html()).method;
    assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(m.bulk_check, 'not run');
  });

  test('schema errors name the field', (t) => {
    const s = setup(t);
    for (const [data, message] of [
      [{ profiles: { a: 1 } }, "'profiles' must be a list"],
      [{ profiles: [{ site: 'X', confidence: 'maybe' }] }, 'profiles[0].confidence'],
      [{ subject: 'Bill' }, "'subject' must be an object"],
      [{ contacts: ['x'] }, "'contacts[0]' must be an object"],
      [{ lang: 'fr' }, "'lang' must be en, ar or ckb"],
      [[1, 2], 'must be a JSON object'],
    ]) {
      s.report(data);
      const r = s.run();
      assert.equal(r.status, 1, JSON.stringify(data));
      assert.ok(r.stderr.includes(message), `${message} in ${r.stderr}`);
    }
  });

  test('language: report value, alias and --lang default', (t) => {
    const s = setup(t);
    s.report({ lang: 'ku' });
    assert.equal(s.run().status, 0);
    assert.equal(extract(s.html()).lang, 'ckb');
    s.report({});
    assert.equal(s.run(['--lang', 'ar']).status, 0);
    assert.equal(extract(s.html()).lang, 'ar');
    s.report({ lang: 'en' });
    assert.equal(s.run(['--lang', 'ar']).status, 0);
    assert.equal(extract(s.html()).lang, 'en');
    assert.equal(s.run(['--lang', 'fr']).status, 2);
  });

  test('--output writes elsewhere', (t) => {
    const s = setup(t);
    s.report({});
    const dest = path.join(s.out, 'nested', 'page.html');
    assert.equal(s.run(['--output', dest]).status, 0);
    assert.ok(fs.existsSync(dest));
    assert.ok(!fs.existsSync(path.join(s.out, 'report.html')));
  });

  test('invalid JSON and a missing report', (t) => {
    const s = setup(t);
    assert.match(s.run().stderr, /error:/);
    s.write('report.json', '{not json');
    const r = s.run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /invalid JSON/);
  });

  test('version and usage', () => {
    assert.match(runSync('render_report', ['--version']).stdout, /render_report\.mjs \d+\.\d+\.\d+/);
    assert.equal(runSync('render_report', []).status, 2);
  });
});

describe('render units', () => {
  test('fmtDuration', () => {
    assert.equal(render.fmtDuration(3725), '1h02m05s');
    assert.equal(render.fmtDuration(-5), '0h00m00s');
  });
  test('render requires one placeholder', () => {
    assert.throws(() => render.render({}, '<html></html>'), render.ReportError);
    assert.throws(() => render.render({}, '__REPORT_DATA__ __REPORT_DATA__'), render.ReportError);
  });
  test('no "<" survives in the data', () => {
    assert.doesNotMatch(render.render({ a: '<b><!--' }, '__REPORT_DATA__'), /</);
  });
});

describe('photo', () => {
  test('download goes through the proxy and is embedded', async (t) => { // a check run through --proxy must not fetch from the user's IP
    const seen = [];
    const proxy = await serve(t, (req, res) => {
      seen.push(req.url); // a proxy receives the absolute URL
      const body = Buffer.from('\x89PNG\r\n\x1a\nfake', 'latin1');
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': body.length }).end(body);
    });
    const data = { subject: { photo: 'http://photo.invalid/a.png' } };
    await render.embedPhoto(data, proxy, () => {});
    assert.match(data.subject.photo, /^data:image\/png;base64,/);
    assert.equal(data.subject.photo_source, 'http://photo.invalid/a.png');
    assert.deepEqual(seen, ['http://photo.invalid/a.png']);
  });

  test('non-images and errors keep the link', async (t) => {
    const base = await serve(t, (req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html>'));
    const warnings = [];
    const data = { subject: { photo: `${base}/x` } };
    await render.embedPhoto(data, null, (w) => warnings.push(w));
    assert.equal(data.subject.photo, `${base}/x`);
    assert.match(warnings[0], /not embedded/);
  });

  test('the CLI embeds the photo end to end', async (t) => {
    const base = await serve(t, (req, res) => res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(Buffer.from([0xff, 0xd8, 0xff])));
    const dir = tmpDir(t);
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ subject: { photo: `${base}/p.jpg` } }));
    const r = await runAsync('render_report', [dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(extract(read(path.join(dir, 'report.html'))).subject.photo, /^data:image\/jpeg;base64,/);
  });
});

describe('template', () => {
  const html = read(TEMPLATE);
  const script = html.slice(html.lastIndexOf('<script>'));

  test('one placeholder, inside the JSON data script', () => {
    assert.equal(html.split('__REPORT_DATA__').length, 2);
    assert.match(html, /<script id="report-data" type="application\/json">__REPORT_DATA__<\/script>/);
  });

  test('opening the report contacts no third party', () => { // no CDN fonts, scripts, images or analytics
    for (const [, url] of html.matchAll(/(?:src|href)=["'](https?:[^"']+)/g)) assert.fail(`external resource ${url}`);
    assert.doesNotMatch(html, /@import|url\(\s*['"]?https?:/);
    assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|sendBeacon|new Image/);
  });

  test('data reaches the page only as text, never as markup', () => {
    const uses = [...script.matchAll(/\.(innerHTML|outerHTML|insertAdjacentHTML)\b/g)];
    assert.equal(uses.length, 1, 'only icon() may set innerHTML');
    assert.match(script, /s\.innerHTML = ICONS\[name\]/);
    assert.match(script, /\^https\?:\\\/\\\//, 'links are limited to http(s)');
  });

  test('English, Arabic and Kurdish translate the same keys', () => {
    const I18N = new Function(`${/const I18N = (\{[\s\S]*?\n\});/.exec(script)[1].replace(/^/, 'return ')}`)();
    const en = Object.keys(I18N.en).sort();
    assert.ok(en.length > 80);
    for (const lang of ['ar', 'ckb']) {
      assert.deepEqual(Object.keys(I18N[lang]).sort(), en, lang);
      for (const [k, v] of Object.entries(I18N[lang])) {
        const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
        assert.equal(vars(v), vars(I18N.en[k]), `${lang}.${k} keeps its placeholders`);
      }
    }
  });

  test('the layout stays left-to-right unless the reader chooses otherwise', () => {
    assert.match(html, /<html lang="en" dir="ltr"/);
    assert.match(script, /dir: pick\('dir', \['ltr', 'rtl'\], 'ltr'\)/);
  });
});
