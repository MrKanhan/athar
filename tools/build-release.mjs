#!/usr/bin/env node
// Build the release files into dist/:
//   athar-skill.zip   the skill as an "athar" folder, ready to unzip into an agent's skills folder
//   athar.md          the standalone guide (no install needed)
//   install.md        the install instructions for agents
//   SHA256SUMS.txt    checksums of the three files above
//   notes.md          this version's section of CHANGELOG.md (the release notes; not uploaded)
// Checks first that every version number agrees, the tag (if given) matches, and site/ is freshly built.
// The zip is reproducible: entries are sorted and dated SOURCE_DATE_EPOCH, or the CHANGELOG date of the version.
// Usage: node tools/build-release.mjs [--tag vX.Y.Z] [--out dist] [--root <repo>]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import zlib from 'node:zlib';

import { outputs, readText } from './build-standalone.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ASSETS = ['athar-skill.zip', 'athar.md', 'install.md'];

export class ReleaseError extends Error {}

// ------------------------------------------------------------------------------------------------ zip

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** MS-DOS date and time fields (local to no time zone: the UTC fields of `date`). */
function dosTime(date) {
  const year = Math.max(1980, date.getUTCFullYear());
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}

/**
 * A zip archive of `entries` ([name, Buffer] for files, [name ending in '/', null] for folders), deflated, with
 * UTF-8 names and Unix permissions (0755 for folders and scripts starting with #!, 0644 otherwise), in order.
 */
export function zip(entries, mtime) {
  const { time, date } = dosTime(mtime);
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const isDir = data === null;
    const raw = isDir ? Buffer.alloc(0) : data;
    const packed = isDir ? raw : zlib.deflateRawSync(raw, { level: 9 });
    const method = isDir ? 0 : 8;
    const crc = isDir ? 0 : crc32(raw);
    const nameBuf = Buffer.from(name, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, packed);

    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE((3 << 8) | 20, 4); // made by: Unix, zip 2.0
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(method, 10);
    head.writeUInt16LE(time, 12);
    head.writeUInt16LE(date, 14);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(packed.length, 20);
    head.writeUInt32LE(raw.length, 24);
    head.writeUInt16LE(nameBuf.length, 28);
    // extra length, comment length, disk number, internal attributes: 0
    const mode = isDir ? 0o40755 : raw.subarray(0, 2).toString() === '#!' ? 0o100755 : 0o100644;
    head.writeUInt32LE(((mode << 16) | (isDir ? 0x10 : 0)) >>> 0, 38);
    head.writeUInt32LE(offset, 42);
    central.push(head, nameBuf);

    offset += local.length + nameBuf.length + packed.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ------------------------------------------------------------------------------------------------ release

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

/** The zip entries: the skill folder as athar/..., plus the license, sorted, with every parent folder listed. */
export function skillEntries(root = ROOT) {
  const skill = path.join(root, 'skills', 'athar');
  const files = walk(skill).map((f) => [`athar/${path.relative(skill, f).split(path.sep).join('/')}`, f]);
  files.push(['athar/LICENSE', path.join(root, 'LICENSE')]);
  const dirs = new Set();
  for (const [name] of files) {
    const parts = name.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(`${parts.slice(0, i).join('/')}/`);
  }
  return [...[...dirs].map((d) => [d, null]), ...files.map(([n, f]) => [n, fs.readFileSync(f)])]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** The version's CHANGELOG section: { date, notes }. */
export function changelog(text, version) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => new RegExp(`^## \\[?${version.replace(/\./g, '\\.')}\\]?(\\s|$)`).test(l));
  if (start < 0) throw new ReleaseError(`CHANGELOG.md has no section for ${version}`);
  const date = /\d{4}-\d{2}-\d{2}/.exec(lines[start])?.[0];
  if (!date) throw new ReleaseError(`CHANGELOG.md: the ${version} heading has no date (YYYY-MM-DD)`);
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  return { date, notes: `${lines.slice(start + 1, end).join('\n').trim()}\n` };
}

function versionOf(file, pattern) {
  const m = pattern.exec(fs.readFileSync(file, 'utf8'));
  if (!m) throw new ReleaseError(`no version found in ${path.basename(file)}`);
  return m[1];
}

export function build({ root = ROOT, out = path.join(root, 'dist'), tag = null, epoch = process.env.SOURCE_DATE_EPOCH } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const versions = {
    'package.json': pkg,
    'check.mjs': versionOf(path.join(root, 'skills', 'athar', 'scripts', 'check.mjs'), /export const VERSION = '([^']+)'/),
    'render_report.mjs': versionOf(path.join(root, 'skills', 'athar', 'scripts', 'render_report.mjs'), /export const VERSION = '([^']+)'/),
  };
  const differ = Object.entries(versions).filter(([, v]) => v !== pkg);
  if (differ.length) throw new ReleaseError(`version mismatch: ${Object.entries(versions).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (tag && tag !== `v${pkg}`) throw new ReleaseError(`tag ${tag} does not match version ${pkg} (expected v${pkg})`);

  for (const [rel, text] of Object.entries(outputs(root))) {
    let current = null;
    try {
      current = readText(path.join(root, ...rel.split('/')));
    } catch { /* missing */ }
    if (current !== text) throw new ReleaseError(`${rel} is stale: run node tools/build-standalone.mjs`);
  }

  const { date, notes } = changelog(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), pkg);
  const mtime = epoch ? new Date(Number(epoch) * 1000) : new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(mtime.getTime())) throw new ReleaseError(`bad SOURCE_DATE_EPOCH: ${epoch}`);

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const files = {
    'athar-skill.zip': zip(skillEntries(root), mtime),
    'athar.md': fs.readFileSync(path.join(root, 'site', 'athar.md')),
    'install.md': fs.readFileSync(path.join(root, 'site', 'install.md')),
  };
  const sums = [];
  for (const [name, data] of Object.entries(files)) {
    fs.writeFileSync(path.join(out, name), data);
    sums.push(`${crypto.createHash('sha256').update(data).digest('hex')}  ${name}`);
  }
  fs.writeFileSync(path.join(out, 'SHA256SUMS.txt'), `${sums.join('\n')}\n`);
  fs.writeFileSync(path.join(out, 'notes.md'), notes);
  return { version: pkg, out, files: [...ASSETS, 'SHA256SUMS.txt'] };
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: { tag: { type: 'string' }, out: { type: 'string' }, root: { type: 'string' } },
  });
  const root = values.root ? path.resolve(values.root) : ROOT;
  try {
    const r = build({ root, tag: values.tag ?? null, out: values.out ? path.resolve(values.out) : undefined });
    process.stdout.write(`athar ${r.version}: ${r.files.map((f) => path.join(path.relative(root, r.out) || '.', f)).join(', ')}\n`);
    return 0;
  } catch (e) {
    if (!(e instanceof ReleaseError)) throw e;
    process.stderr.write(`error: ${e.message}\n`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
