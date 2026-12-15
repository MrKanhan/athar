import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import zlib from 'node:zlib';

import { build, changelog, crc32, ReleaseError, skillEntries, zip } from '../tools/build-release.mjs';
import { ROOT, read, tmpDir } from './helpers.mjs';

const TOOL = path.join(ROOT, 'tools', 'build-release.mjs');
const EPOCH = '1765843200'; // 2025-12-16T00:00:00Z

/** Every entry of a zip, read through its central directory and checked against its local header. */
function unzip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, 'no end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  assert.equal(p + buf.readUInt32LE(eocd + 12), eocd, 'central directory size');
  const entries = [];
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const packed = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const skip = nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    const flags = buf.readUInt16LE(p + 8);
    const mode = buf.readUInt32LE(p + 38) >>> 16;
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const dos = { time: buf.readUInt16LE(p + 12), date: buf.readUInt16LE(p + 14) };

    assert.equal(buf.readUInt32LE(offset), 0x04034b50, `${name}: local header`);
    assert.equal(buf.readUInt32LE(offset + 14), crc, `${name}: local crc`);
    const localName = buf.subarray(offset + 30, offset + 30 + buf.readUInt16LE(offset + 26)).toString('utf8');
    assert.equal(localName, name);
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    const body = buf.subarray(start, start + packed);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.equal(data.length, size, `${name}: size`);
    assert.equal(crc32(data), crc, `${name}: crc`);
    entries.push({ name, data, method, flags, mode, dos });
    p += 46 + skip;
  }
  return entries;
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/** A tiny repo with everything build() reads; versions per file can be changed. */
function fixture(t, { pkg = '2.0.0', check = pkg, render = pkg, log = `# Changelog\n\n## ${pkg} (2026-01-02)\n\n- Notes.\n\n## 1.0.0 (2025-01-01)\n\n- Old.\n`, site = true } = {}) {
  const root = tmpDir(t);
  write(path.join(root, 'package.json'), JSON.stringify({ version: pkg }));
  write(path.join(root, 'skills', 'athar', 'SKILL.md'), '# Skill\n');
  write(path.join(root, 'skills', 'athar', 'scripts', 'check.mjs'), `#!/usr/bin/env node\nexport const VERSION = '${check}';\n`);
  write(path.join(root, 'skills', 'athar', 'scripts', 'render_report.mjs'), `export const VERSION = '${render}';\n`);
  write(path.join(root, 'LICENSE'), 'MIT\n');
  write(path.join(root, 'CHANGELOG.md'), log);
  write(path.join(root, 'standalone', 'athar.src.md'), 'guide\n');
  write(path.join(root, 'install.md'), '# Install\n');
  if (site) {
    write(path.join(root, 'site', 'athar.md'), 'guide\n');
    write(path.join(root, 'site', 'install.md'), '# Install\n');
  }
  return root;
}

function cli(root, ...args) {
  return spawnSync(process.execPath, [TOOL, '--root', root, ...args], { encoding: 'utf8' });
}

describe('zip writer', () => {
  test('crc32 matches the standard check value and zlib', () => {
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
    const data = crypto.randomBytes(5000);
    if (typeof zlib.crc32 === 'function') assert.equal(crc32(data), zlib.crc32(data));
  });

  test('round-trips files, folders, UTF-8 names and empty files', () => {
    const entries = [
      ['a/', null],
      ['a/empty.txt', Buffer.alloc(0)],
      ['a/run.mjs', Buffer.from('#!/usr/bin/env node\n')],
      ['a/ئاسەوار.md', Buffer.from('أثر\n'.repeat(100))],
    ];
    const out = unzip(zip(entries, new Date('2026-12-15T13:45:30Z')));
    assert.deepEqual(out.map((e) => e.name), entries.map(([n]) => n));
    for (const [i, [, data]] of entries.entries()) {
      if (data) assert.ok(out[i].data.equals(data), entries[i][0]);
      assert.equal(out[i].flags & 0x0800, 0x0800, 'UTF-8 flag');
    }
    assert.equal(out[0].mode, 0o40755);
    assert.equal(out[1].mode, 0o100644);
    assert.equal(out[2].mode, 0o100755);
    assert.equal(out[3].method, 8);
    // 2026-12-15 13:45:30 in MS-DOS fields
    assert.equal(out[0].dos.date, ((2026 - 1980) << 9) | (12 << 5) | 15);
    assert.equal(out[0].dos.time, (13 << 11) | (45 << 5) | 15);
  });
});

describe('changelog', () => {
  const text = '# Changelog\r\n\r\n## 1.2.0 (2026-03-04)\r\n\r\nNew.\r\n\r\n## [1.1.0] - 2026-01-01\r\n\r\nOld.\r\n';
  test('returns the date and the section of a version', () => {
    assert.deepEqual(changelog(text, '1.2.0'), { date: '2026-03-04', notes: 'New.\n' });
    assert.deepEqual(changelog(text, '1.1.0'), { date: '2026-01-01', notes: 'Old.\n' });
  });
  test('rejects a missing version or date, and does not match a longer version', () => {
    assert.throws(() => changelog(text, '1.0.0'), ReleaseError);
    assert.throws(() => changelog('## 1.2.0\n', '1.2.0'), /no date/);
    assert.throws(() => changelog('## 1.2.0.1 (2026-01-01)\n', '1.2.0'), ReleaseError);
  });
});

describe('build-release', () => {
  test('the repo builds: the zip holds the skill as athar/ plus the license', (t) => {
    const out = tmpDir(t);
    const r = build({ out, epoch: EPOCH });
    assert.deepEqual(r.files, ['athar-skill.zip', 'athar.md', 'install.md', 'SHA256SUMS.txt']);
    const entries = unzip(fs.readFileSync(path.join(out, 'athar-skill.zip')));
    const expected = skillEntries();
    assert.deepEqual(entries.map((e) => e.name), expected.map(([n]) => n));
    for (const [i, [name, data]] of expected.entries()) {
      assert.ok(name.startsWith('athar/'), name);
      if (data) assert.ok(entries[i].data.equals(data), name);
    }
    const names = entries.map((e) => e.name);
    for (const must of ['athar/', 'athar/SKILL.md', 'athar/LICENSE', 'athar/scripts/', 'athar/scripts/check.mjs', 'athar/assets/template.html']) {
      assert.ok(names.includes(must), must);
    }
    const check = entries.find((e) => e.name === 'athar/scripts/check.mjs');
    assert.ok(check.data.equals(fs.readFileSync(path.join(ROOT, 'skills', 'athar', 'scripts', 'check.mjs'))));
    assert.equal(check.mode, 0o100755);
    assert.ok(read(path.join(out, 'athar.md')) === read(path.join(ROOT, 'site', 'athar.md')));
    assert.ok(read(path.join(out, 'install.md')) === read(path.join(ROOT, 'site', 'install.md')));
    assert.match(read(path.join(out, 'notes.md')), /\S/);
  });

  test('SHA256SUMS.txt lists the three assets with their hashes', (t) => {
    const out = tmpDir(t);
    build({ out, epoch: EPOCH });
    const lines = read(path.join(out, 'SHA256SUMS.txt')).trimEnd().split('\n');
    assert.deepEqual(lines.map((l) => l.split('  ')[1]), ['athar-skill.zip', 'athar.md', 'install.md']);
    for (const line of lines) {
      const [hash, name] = line.split('  ');
      assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(out, name))).digest('hex'), hash, name);
    }
  });

  test('is reproducible: same sources and date give the same bytes', (t) => {
    const a = tmpDir(t);
    const b = tmpDir(t);
    build({ out: a, epoch: EPOCH });
    build({ out: b, epoch: EPOCH });
    for (const f of ['athar-skill.zip', 'SHA256SUMS.txt']) assert.ok(fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))), f);
    const c = tmpDir(t);
    build({ out: c, epoch: String(Number(EPOCH) + 86400) });
    assert.ok(!fs.readFileSync(path.join(a, 'athar-skill.zip')).equals(fs.readFileSync(path.join(c, 'athar-skill.zip'))));
  });

  test('without SOURCE_DATE_EPOCH the entries carry the CHANGELOG date', (t) => {
    const root = fixture(t);
    const out = path.join(root, 'dist');
    build({ root, out, epoch: '' });
    const [first] = unzip(fs.readFileSync(path.join(out, 'athar-skill.zip')));
    assert.equal(first.dos.date, ((2026 - 1980) << 9) | (1 << 5) | 2);
    assert.equal(read(path.join(out, 'notes.md')), '- Notes.\n');
  });

  test('the tag must match the version', (t) => {
    const root = fixture(t);
    assert.throws(() => build({ root, tag: 'v2.0.1', epoch: EPOCH }), /tag v2\.0\.1 does not match version 2\.0\.0/);
    assert.throws(() => build({ root, tag: '2.0.0', epoch: EPOCH }), ReleaseError);
    assert.equal(build({ root, tag: 'v2.0.0', epoch: EPOCH }).version, '2.0.0');
  });

  test('refuses mismatched versions, stale site files and a missing changelog entry', (t) => {
    assert.throws(() => build({ root: fixture(t, { render: '1.9.0' }), epoch: EPOCH }), /version mismatch: .*render_report\.mjs 1\.9\.0/);
    assert.throws(() => build({ root: fixture(t, { check: '1.9.0' }), epoch: EPOCH }), /version mismatch: .*check\.mjs 1\.9\.0/);
    assert.throws(() => build({ root: fixture(t, { site: false }), epoch: EPOCH }), /site\/athar\.md is stale/);
    assert.throws(() => build({ root: fixture(t, { log: '# Changelog\n' }), epoch: EPOCH }), /no section for 2\.0\.0/);
    assert.throws(() => build({ root: fixture(t), epoch: 'soon' }), /bad SOURCE_DATE_EPOCH/);
  });

  test('the command line reports errors with exit code 2 and builds into dist/', (t) => {
    const bad = cli(fixture(t), '--tag', 'v9.9.9');
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^error: tag v9\.9\.9 does not match/);
    const root = fixture(t);
    const good = cli(root, '--tag', 'v2.0.0');
    assert.equal(good.status, 0, good.stderr);
    assert.match(good.stdout, /^athar 2\.0\.0: /);
    for (const f of ['athar-skill.zip', 'athar.md', 'install.md', 'SHA256SUMS.txt', 'notes.md']) assert.ok(fs.existsSync(path.join(root, 'dist', f)), f);
  });

  test('a system unzip tool extracts the same files', (t) => {
    const out = tmpDir(t);
    build({ out, epoch: EPOCH });
    const archive = path.join(out, 'athar-skill.zip');
    const dest = tmpDir(t);
    let r = spawnSync('unzip', ['-q', archive, '-d', dest], { encoding: 'utf8' });
    // Windows' own tar.exe (bsdtar) reads zips; a GNU tar earlier on PATH (Git for Windows) does not.
    const winTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    if (r.error && process.platform === 'win32' && fs.existsSync(winTar)) r = spawnSync(winTar, ['-xf', archive, '-C', dest], { encoding: 'utf8' });
    if (r.error) {
      t.skip('no unzip tool');
      return;
    }
    assert.equal(r.status, 0, r.stderr);
    for (const [name, data] of skillEntries()) {
      if (data) assert.ok(fs.readFileSync(path.join(dest, ...name.split('/'))).equals(data), name);
    }
  });
});
