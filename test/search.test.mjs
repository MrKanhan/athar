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

describe('profiles read from pages', () => {
  test('declared accounts are kept; other links only for a username being searched', () => {
    const p = S.pageProfile({
      name: ' Alice Example ', bio: 'Painter', avatar: 'https://cdn.example/a.png', web: 'javascript:alert(1)',
      links: ['https://github.com/alice-dev', 'https://alice.example/'], mentions: ['https://x.com/alice', 'https://x.com/thesite', 'https://instagram.com/explore'],
    }, new Set(['alice']));
    assert.deepEqual(plain(p), {
      page: true, name: 'Alice Example', bio: 'Painter', avatar: 'https://cdn.example/a.png',
      links: [['GitHub', 'https://github.com/alice-dev'], ['alice.example', 'https://alice.example/'], ['X', 'https://x.com/alice']],
    });
    assert.equal(S.pageProfile({ mentions: ['https://x.com/thesite'] }, new Set(['alice'])), null);
    assert.equal(S.pageProfile(null), null);
  });

  test('words on a page count for less than words from a site API', () => {
    const parts = S.nameParts('Bill Gates');
    const ctx = { parts, kw: ['microsoft', 'founder', 'seattle'], known: new Set() };
    const bio = 'Microsoft founder from Seattle';
    assert.equal(S.assess({ bio }, ctx).conf, 'high');
    assert.equal(S.assess({ bio, page: true }, ctx).conf, 'low');
    assert.equal(S.assess({ name: 'Bill Gates', bio, page: true }, ctx).conf, 'high');
  });

  test('the main networks: a clear answer beats a refusal', () => {
    const rows = [
      { username: 'Alice', site: 'Twitter', url: 'https://x.com/Alice', status: 'CLAIMED' },
      { username: 'alice', site: 'Instagram', url: 'https://www.instagram.com/alice/', status: 'WAF' },
      { username: 'alice', site: 'Instagram', url: 'https://mirror.example/alice', status: 'AVAILABLE' },
      { username: 'alice', site: 'TikTok', url: 'https://www.tiktok.com/@alice', status: 'UNRELIABLE' },
      { username: 'alice', site: 'Some Forum', url: 'https://forum.example/u/alice', status: 'CLAIMED' },
    ];
    assert.deepEqual(plain([...S.networkStatus(rows)]), [
      ['alice|X', { state: 'found', url: 'https://x.com/Alice' }], ['alice|Instagram', { state: 'none', url: 'https://mirror.example/alice' }],
      ['alice|TikTok', { state: 'refused', url: 'https://www.tiktok.com/@alice' }],
    ]);
  });

  test('the summary counts what the matching accounts say', () => {
    const rec = (conf, username, profile, extra = {}) => ({ state: 'found', conf, site: 'S', username, url: 'https://s.example/u', profile, ...extra });
    const d = S.summarize([
      rec('high', 'alice', { name: 'Alice Example', location: 'Erbil', avatar: 'https://cdn.example/a.png', web: 'https://alice.example/' }),
      rec('medium', 'Alice', { name: 'alice example', location: 'Erbil, Iraq', avatar: 'https://cdn.example/a.png' }),
      rec('medium', 'alice_x', { name: 'A. Example', avatar: 'https://cdn.example/x.png' }, { adult: true }),
      rec('low', 'alice', { name: 'Someone Else', location: 'Paris' }),
    ]);
    assert.equal(d.accounts, 3);
    assert.deepEqual(plain(d.names), [['Alice Example', 2], ['A. Example', 1]]);
    assert.deepEqual(plain(d.places), [['Erbil', 1], ['Erbil, Iraq', 1]]);
    assert.deepEqual(plain(d.users), [['alice', 2], ['alice_x', 1]]);
    assert.deepEqual(plain(d.webs), ['https://alice.example/']);
    assert.deepEqual(plain(d.photos.map((p) => p.src)), ['https://cdn.example/a.png'], 'one of each, none from adult sites');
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

describe('Wikidata', () => {
  // Recorded answers for "Bill Gates", trimmed to the fields the page reads.
  const WD = JSON.parse(read(path.join(ROOT, 'test', 'fixtures', 'wikidata-bill-gates.json')));
  const entities = WD.entities.entities;
  const people = WD.search.search.map((r) => S.wdPerson(entities[r.id])).filter(Boolean);
  const parts = S.nameParts('Bill Gates');
  const claim = (value, extra = {}) => ({ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value } }, ...extra });

  test('only people: not the disambiguation page, the house or the fly', () => {
    assert.deepEqual(plain(people.map((p) => p.id)), ['Q5284', 'Q123411797', 'Q684014', 'Q100794547']);
    for (const id of ['Q1181671', 'Q371973', 'Q1953052']) assert.equal(S.wdPerson(entities[id]), null, id);
  });

  test('published accounts become profile links, and usernames where they are usernames', () => {
    const gates = people[0];
    assert.equal(gates.born, 1955);
    assert.ok(gates.links > 100 && gates.wiki.en === 'Bill Gates' && gates.wiki.ar && gates.wiki.ckb);
    const by = (site) => plain(gates.accounts.filter((a) => a.site === site).map((a) => [a.url, a.username, a.kind]));
    assert.deepEqual(by('X'), [['https://x.com/BillGates', 'BillGates', 'user']]);
    assert.deepEqual(by('Instagram'), [['https://www.instagram.com/thisisbillgates/', 'thisisbillgates', 'user']]);
    assert.deepEqual(by('TikTok'), [['https://www.tiktok.com/@thisisbillgates', 'thisisbillgates', 'user']]);
    assert.deepEqual(by('LinkedIn'), [['https://www.linkedin.com/in/williamhgates/', 'williamhgates', 'user']]);
    assert.deepEqual(by('Bluesky'), [['https://bsky.app/profile/billgates.bsky.social', 'billgates', 'user']]);
    assert.deepEqual(by('IMDb'), [['https://www.imdb.com/name/nm0309540/', null, 'id']]);
    assert.ok(by('YouTube').some(([url, user, kind]) => url.includes('/channel/UC') && user === null && kind === 'id'));
    assert.deepEqual(by('Website').map(([, user, kind]) => [user, kind]), [['thegatesnotes.com', 'web']]);
  });

  test('deprecated and ended accounts are left out; a preferred one wins', () => {
    assert.deepEqual(plain(S.bestValues([claim('old', { rank: 'deprecated' }), claim('gone', { qualifiers: { P582: [{}] } }), claim('now')])), ['now']);
    assert.deepEqual(plain(S.bestValues([claim('a'), claim('b', { rank: 'preferred' })])), ['b']);
    assert.deepEqual(plain(S.bestValues([{ rank: 'normal', mainsnak: { snaktype: 'novalue' } }])), []);
  });

  test('values that are not usernames or safe addresses are dropped', () => {
    const e = { id: 'Q1', claims: {
      P31: [claim({ id: 'Q5' })], P2002: [claim('has space')], P856: [claim('javascript:alert(1)')], P4033: [claim('@ann@fosstodon.org')],
      P8604: [claim('ann')],
    } };
    const p = S.wdPerson(e);
    assert.deepEqual(plain(p.accounts.map((a) => [a.site, a.url, a.username])), [['Mastodon · fosstodon.org', 'https://fosstodon.org/@ann', 'ann']]);
    assert.ok(S.wdPerson(e, 'en', { adult: true }).accounts.some((a) => a.site === 'OnlyFans'), 'adult accounts only when asked for');
    assert.equal(S.mastodonUrl('ann@not a host'), null);
  });

  test('picking the person: a description decides, or fame when there is none', () => {
    const exact = new Set(WD.search.search.filter((r) => S.sameName(r.label, 'Bill Gates')).map((r) => r.id));
    assert.ok(exact.has('Q5284') && !exact.has('Q684014'), '"Bill Gates Sr." is another name');
    const EXTRACTS = {
      Q5284: 'He co-founded the software company Microsoft.',
      // A relative's summary can share more of the words: only the people named exactly as typed can be picked.
      Q684014: 'An attorney in Seattle and the father of Microsoft co-founder Bill Gates; co-chair of the foundation.',
    };
    const withExtract = people.map((p) => ({ ...p, exact: exact.has(p.id), extract: EXTRACTS[p.id] || '' }));
    const pick = (desc, list = withExtract) => {
      const r = S.pickPerson(list, { kw: S.keywords(desc, parts) });
      return [r.best && r.best.id, r.strong];
    };
    assert.deepEqual(plain(pick('Microsoft co-founder, lives in Seattle')), ['Q5284', true]);
    assert.deepEqual(plain(pick('a footballer from England, English league')), ['Q123411797', true]);
    assert.deepEqual(plain(pick('')), ['Q5284', false], 'far better known than the namesakes');
    assert.deepEqual(plain(pick('plumber in Leeds')), [null, false], 'a description that fits no one adds no one');
    const twins = [{ id: 'Q1', description: 'singer', links: 10 }, { id: 'Q2', description: 'singer', links: 9 }];
    assert.deepEqual(plain(pick('', twins)), [null, false], 'namesakes of similar fame: none is picked');
    assert.deepEqual(plain(pick('singer', twins)), [null, false], 'a tie is not a match');
    const star = [{ id: 'Q1', description: 'Egyptian footballer', links: 150 }, { id: 'Q2', description: 'Egyptian footballer and coach', links: 6 }];
    assert.deepEqual(plain(pick('Egyptian footballer', star)), ['Q1', false], 'a tie on the description: the far better-known one, not certain');
  });

  test('published and linked accounts are scored without a profile to compare', () => {
    const ctx = { parts, kw: [], known: new Set() };
    assert.equal(S.assess({ bare: true, username: 'BillGates', wd: { person: 'Bill Gates', strong: true } }, ctx).conf, 'high');
    assert.equal(S.assess({ bare: true, username: 'BillGates', wd: { person: 'Bill Gates', strong: false } }, ctx).conf, 'medium');
    const linked = S.assess({ bare: true, username: 'bg', linked: { from: 'GitHub @bg', strong: true } }, ctx);
    assert.deepEqual(plain([linked.conf, linked.why]), ['high', [['why_linked', 'GitHub @bg']]]);
    assert.equal(S.assess({ bare: true, username: 'bg' }, ctx).conf, 'unverified');
  });

  test('links on profiles: accounts on known networks, not their other pages', () => {
    const a = (u) => plain(S.accountFromUrl(u));
    assert.deepEqual(a('https://x.com/BillGates'), { site: 'X', username: 'BillGates', url: 'https://x.com/BillGates' });
    assert.deepEqual(a('twitter.com/gatesnotes/').username, 'gatesnotes');
    assert.deepEqual(a('https://bsky.app/profile/billgates.bsky.social').username, 'billgates');
    assert.equal(a('https://fosstodon.org/@ann').site, 'Mastodon · fosstodon.org');
    assert.equal(a('https://www.linkedin.com/in/williamhgates/').site, 'LinkedIn');
    for (const u of ['https://x.com/intent/follow', 'https://www.instagram.com/p/Cx1/', 'https://github.com/orgs/x', 'https://www.facebook.com/profile.php',
      'javascript:alert(1)', 'https://example.com/about', 'https://www.youtube.com/watch?v=1']) {
      assert.equal(a(u), null, u);
    }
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
