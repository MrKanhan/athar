// The live search page (assets/search.js): names, scoring, safety, translations, and how each site's answer is read.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, test } from 'node:test';

import { read, ROOT, SKILL } from './helpers.mjs';

const SOURCE = read(path.join(SKILL, 'assets', 'search.js'));
const sandbox = { URL };
vm.createContext(sandbox);
vm.runInContext(SOURCE, sandbox); // without a document, the script only exposes its logic
const S = sandbox.AtharSearchCore;
/** Values made in the sandbox have its own Array and Object: copy them for deepEqual. */
const plain = (v) => JSON.parse(JSON.stringify(v));
const site = (name) => S.SITES.find((s) => s.name === name);

describe('translations', () => {
  test('English, Arabic and Kurdish have the same keys and placeholders', () => {
    const en = Object.keys(S.I18N.en).sort();
    for (const lang of ['ar', 'ckb']) {
      assert.deepEqual(Object.keys(S.I18N[lang]).sort(), en, lang);
      for (const [k, v] of Object.entries(S.I18N.en)) {
        const vars = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
        assert.equal(vars(S.I18N[lang][k]), vars(v), `${lang}.${k}`);
      }
    }
  });

  test('every key the page uses exists', () => {
    for (const [, key] of SOURCE.matchAll(/'data-s(?:-ph|-label)?': '(\w+)'/g)) assert.ok(key in S.I18N.en, key);
    for (const [, key] of SOURCE.matchAll(/\btr\('(\w+)'/g)) assert.ok(key in S.I18N.en, key);
  });
});

describe('usernames from a name', () => {
  test('common patterns, most likely first', () => {
    assert.deepEqual(plain(S.nameVariants('Bill Gates').slice(0, 5)), ['billgates', 'bill.gates', 'bill_gates', 'bgates', 'gatesbill']);
    assert.deepEqual(plain(S.nameVariants('José María García').slice(0, 2)), ['josegarcia', 'jose.garcia']);
    assert.deepEqual(plain(S.nameVariants('Madonna')), ['madonna']);
    assert.deepEqual(plain(S.nameVariants('')), []);
  });

  test('Arabic and Kurdish names get a Latin spelling', () => {
    assert.equal(S.nameVariants('محمد صلاح')[0], 'mohammedsalah');
    assert.equal(S.nameVariants('أحمد علي')[0], 'ahmedali');
    assert.equal(S.nameVariants('ئاسۆ ڕەشید')[0], 'asorashid');
    assert.equal(S.nameVariants('هێوا کەریم')[0], 'hiwakarim');
    assert.equal(S.translitWord('دڵشاد'), 'dilshad');
  });

  test('handles in a description: @names and profile links, not e-mail addresses', () => {
    assert.deepEqual(plain(S.handlesIn('Founder, @thisisbillgates, mail bill@gates.com, https://github.com/gatesnotes and x.com/BillGates, instagram.com/explore')),
      ['thisisbillgates', 'gatesnotes', 'BillGates']);
    assert.deepEqual(plain(S.knownList(' @alice, bob\nalice ،carol')), ['alice', 'bob', 'carol']);
  });
});

describe('scoring', () => {
  const parts = S.nameParts('Bill Gates');
  const ctx = { parts, kw: S.keywords('Microsoft co-founder, lives in Seattle. @thisisbillgates', parts), known: new Set(['thisisbillgates']) };

  test('keywords skip stop words, the name and handles', () => {
    assert.deepEqual(plain(ctx.kw), ['microsoft', 'founder', 'seattle']);
  });

  test('name, description and known usernames raise the confidence', () => {
    const high = S.assess({ name: 'Bill Gates', bio: 'Co-chair, Gates Foundation. Microsoft', location: 'Seattle', username: 'thisisbillgates' }, ctx);
    assert.equal(high.conf, 'high');
    assert.deepEqual(plain(high.why.map((w) => w.join(':'))), ['why_name', 'why_known', 'why_kw:microsoft', 'why_kw:seattle']);
    assert.equal(S.assess({ name: 'Bill Gates', username: 'billgates' }, ctx).conf, 'medium');
    assert.equal(S.assess({ name: 'Bill Smith', bio: 'dev', username: 'billgates2' }, ctx).conf, 'low');
    const bare = S.assess({ bare: true, username: 'billgates' }, ctx);
    assert.equal(bare.conf, 'unverified');
    assert.deepEqual(plain(bare.why), [['why_open']]);
  });

  test('a description word in the display name alone does not count twice', () => {
    // A blog titled after its username, with the default tagline: the name is scored once, not again as a keyword.
    const kw = S.keywords('Microsoft co-founder, writes Gates Notes.', parts);
    const blog = S.assess({ name: 'gates notes', bio: 'Just another WordPress.com weblog', username: 'gatesnotes' }, { parts, kw, known: new Set(['gatesnotes']) });
    assert.equal(blog.conf, 'medium');
    assert.deepEqual(plain(blog.why.map((w) => w.join(':'))), ['why_name_part', 'why_known']);
  });

  test('names match across scripts and accents', () => {
    assert.equal(S.nameMatch('أحمد علي', S.nameParts('احمد علی')), 2);
    assert.equal(S.nameMatch('Ahmed Ali', S.nameParts('أحمد علي')), 2);
    assert.equal(S.nameMatch('JOSÉ garcía', S.nameParts('jose garcia')), 2);
    assert.equal(S.nameMatch('Billy Gated', parts), 1, 'a word must start the same, not just appear');
    assert.equal(S.nameMatch('', parts), 0);
  });
});

describe('safety', () => {
  test('only http(s) links', () => {
    assert.equal(S.safeUrl('javascript:alert(1)'), null);
    assert.equal(S.safeUrl('data:text/html,x'), null);
    assert.equal(S.safeUrl('//habrastorage.org/a.png'), 'https://habrastorage.org/a.png');
    assert.equal(S.safeUrl('example.com/me'), 'https://example.com/me');
    assert.equal(S.safeUrl('/avatars/1.svg', 'https://huggingface.co'), 'https://huggingface.co/avatars/1.svg');
    assert.equal(S.safeUrl('not a link'), null);
  });

  test('HTML from a site becomes text', () => {
    assert.equal(S.htmlText('<p>Hi &amp; <a href="x">bye</a></p><script>x</script>'), 'Hi & bye x');
    assert.equal(S.mdText('See [my keys](https://k.example) ![x](y.png) **now**'), 'See my keys now');
  });

  test('exports and commands cannot be turned into code', () => {
    assert.equal(S.csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
    assert.equal(S.csvCell('-1'), "'-1");
    assert.equal(S.shellWord('bill.gates'), 'bill.gates');
    assert.equal(S.shellWord("o'brien; rm -rf /"), "'obrien; rm -rf /'");
  });
});

describe('sites', () => {
  test('every site has a name, an API on https and a profile page', () => {
    assert.ok(S.SITES.length >= 25);
    for (const s of S.SITES) {
      assert.ok(s.name && typeof s.re.test === 'function' && s.re.test('alice'), s.name);
      assert.match(s.api('alice'), /^https:\/\//, s.name);
      assert.match(s.page('alice'), /^https:\/\//, s.name);
    }
  });

  test('a rate limit, a block or an error is never read as "no account"', () => {
    for (const s of S.SITES) {
      for (const [status, json] of [[429, { message: 'Too many requests' }], [403, null], [500, undefined], [503, { error: 'x' }]]) {
        assert.equal(s.read(status, json, 'alice'), undefined, `${s.name} ${status}`);
      }
    }
  });

  // Answers recorded from each API (trimmed): [site, found answer, missing answer]
  const RECORDED = [
    ['GitHub', [200, { login: 'torvalds', name: 'Linus Torvalds', html_url: 'https://github.com/torvalds', followers: 9 }], [404, { message: 'Not Found' }]],
    ['GitLab', [200, [{ username: 'sytses', name: 'Sid Sijbrandij', web_url: 'https://gitlab.com/sytses' }]], [200, []]],
    ['Hacker News', [200, { id: 'pg', about: 'Bug fixer.', karma: 157316 }], [200, null]],
    ['Keybase', [200, { status: { code: 0 }, them: [{ basics: { username: 'chris' }, profile: { full_name: 'Chris Coyne' } }] }], [200, { status: { code: 0 }, them: [null] }]],
    ['Speedrun.com', [200, { data: [{ names: { international: 'simply' }, weblink: 'https://www.speedrun.com/users/simply' }] }], [200, { data: [] }]],
    ['npm', [200, { objects: [{}], total: 1200 }], [200, { objects: [], total: 0 }]],
    ['Bluesky', [200, { did: 'did:plc:x', handle: 'jay.bsky.social', displayName: 'Jay' }], [400, { error: 'InvalidRequest', message: 'Profile not found' }]],
    ['Codeforces', [200, { status: 'OK', result: [{ handle: 'tourist', firstName: 'Gennady', lastName: 'Korotkevich' }] }],
      [400, { status: 'FAILED', comment: 'handles: User with handle qzx not found' }]],
    ['Mastodon · mastodon.social', [200, { id: '1', display_name: 'Eugen Rochko', note: '<p>Hi</p>', url: 'https://mastodon.social/@Gargron' }], [404, { error: 'Record not found' }]],
    ['Lemmy · lemmy.world', [200, { person_view: { person: { name: 'ruud', display_name: 'Ruud', actor_id: 'https://lemmy.world/u/ruud' } } }], [404, { error: 'couldnt_find_person' }]],
    ['Dailymotion', [200, { username: 'france24', screenname: 'FRANCE 24', url: 'https://www.dailymotion.com/france24' }], [404, { error: {} }]],
    ['Monkeytype', [200, { data: { name: 'Miodec', details: { socialProfiles: { github: 'Miodec' } } } }], [404, { message: 'User not found' }]],
  ];
  for (const [name, [hs, hj], [ms, mj]] of RECORDED) {
    test(`${name}: a profile, or null for a missing account`, () => {
      const s = site(name);
      const user = name === 'Dailymotion' ? 'france24' : 'alice';
      const p = s.read(hs, hj, user);
      assert.equal(typeof p, 'object', name);
      assert.notEqual(p, null, name);
      assert.equal(s.read(ms, mj, 'qzxmissing'), null, name);
    });
  }

  test('special cases', () => {
    assert.equal(site('Codeforces').read(400, { status: 'FAILED', comment: 'Call limit exceeded' }), undefined, 'a limit is not a miss');
    assert.match(site('Bluesky').read(400, { error: 'AccountTakedown', message: 'Account has been suspended' }, 'gone').bio, /suspended/);
    assert.equal(site('Dailymotion').read(200, { username: 'x12f2o' }, 'someone'), null, 'an ID that is not this username');
    assert.equal(site('Mastodon · mastodon.social').read(200, { id: '1', note: '<b>Film</b> photography' }).bio, 'Film photography');
  });
});

describe('website', () => {
  test('the site runs the same search script', () => {
    const file = path.join(ROOT, 'site', 'search.js');
    if (!fs.existsSync(file)) return;
    assert.equal(read(file).replace(/\r\n/g, '\n'), SOURCE.replace(/\r\n/g, '\n'));
    const html = read(path.join(ROOT, 'site', 'index.html'));
    assert.ok(html.includes('<div id="athar-search">') && html.includes('<script src="search.js" defer></script>'));
  });
});
