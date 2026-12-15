import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { digest, VERIFY_PROGRAM, verifyLine } from '../tools/build-standalone.mjs';
import { ROOT, read, tmpDir } from './helpers.mjs';

const TOOL = path.join(ROOT, 'tools', 'build-standalone.mjs');
const SRC = 'intro\ncat > "$WORK/a.mjs" <<\'EOF\'\n{{file:lib/a.mjs}}\nEOF\nend\n';
const A = "console.log('a');\n";
const A_HASH = crypto.createHash('sha256').update(A).digest('hex');

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function build(root, ...args) {
  return spawnSync(process.execPath, [TOOL, '--root', root, ...args], { encoding: 'utf8' });
}

function fixture(t, src = SRC) {
  const root = tmpDir(t);
  write(path.join(root, 'lib', 'a.mjs'), A);
  write(path.join(root, 'install.md'), '# Install\n');
  write(path.join(root, 'standalone', 'athar.src.md'), src);
  return root;
}

/** Run the verify line's program on a file with the given bytes, as the guide would. */
function runVerify(t, bytes) {
  const file = path.join(tmpDir(t), 'written.mjs');
  fs.writeFileSync(file, bytes);
  return spawnSync(process.execPath, ['-e', VERIFY_PROGRAM, file, A_HASH, 'error: written.mjs was not written verbatim'], { encoding: 'utf8' });
}

describe('build-standalone', () => {
  test('expands placeholders, adds the verify line and copies install.md', (t) => {
    const root = fixture(t);
    const r = build(root);
    assert.equal(r.status, 0, r.stderr);
    const expected = `intro\ncat > "$WORK/a.mjs" <<'EOF'\n${A}EOF\n${verifyLine('$WORK/a.mjs', A)}end\n`;
    assert.equal(read(path.join(root, 'site', 'athar.md')), expected);
    assert.equal(read(path.join(root, 'site', 'install.md')), '# Install\n');
  });

  test('the verify line carries the hash and the path', () => {
    const line = verifyLine('$WORK/a.mjs', A);
    assert.equal(digest(A), A_HASH);
    assert.ok(line.includes(A_HASH));
    assert.ok(line.includes('"$WORK/a.mjs"'));
    assert.ok(line.startsWith("node -e '"));
    assert.ok(line.endsWith('\n'));
  });

  test('the verify program has no double or single quotes', () => {
    // Windows PowerShell 5.1 strips double quotes from native arguments; a single quote would end the bash string.
    assert.ok(!VERIFY_PROGRAM.includes('"'));
    assert.ok(!VERIFY_PROGRAM.includes("'"));
  });

  test('accepts an exact copy', (t) => assert.equal(runVerify(t, A).status, 0));
  test('accepts a CRLF copy', (t) => assert.equal(runVerify(t, A.replace(/\n/g, '\r\n')).status, 0));
  test('accepts a copy with a UTF-8 BOM', (t) => assert.equal(runVerify(t, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(A)])).status, 0));
  test('accepts a missing or extra final newline', (t) => {
    assert.equal(runVerify(t, A.trimEnd()).status, 0);
    assert.equal(runVerify(t, `${A}\n\n`).status, 0);
  });

  test('rejects a changed copy with the message', (t) => {
    const r = runVerify(t, "console.log('b');\n");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /was not written verbatim/);
  });

  test('a non-ASCII file is hashed as UTF-8', (t) => {
    const body = 'const s = "أثر ئاسەوار";\n';
    const file = path.join(tmpDir(t), 'u.mjs');
    fs.writeFileSync(file, body);
    const r = spawnSync(process.execPath, ['-e', VERIFY_PROGRAM, file, digest(body), 'error'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  });

  test('a placeholder without its cat line fails', (t) => assert.equal(build(fixture(t, '{{file:lib/a.mjs}}\nEOF\n')).status, 2));
  test('a placeholder without EOF fails', (t) => assert.equal(build(fixture(t, 'cat > "$WORK/a.mjs" <<\'EOF\'\n{{file:lib/a.mjs}}\nend\n')).status, 2));
  test('a missing file fails', (t) => assert.equal(build(fixture(t, 'cat > "$WORK/m.mjs" <<\'EOF\'\n{{file:lib/missing.mjs}}\nEOF\n')).status, 2));

  test('an EOF line inside an inlined file fails', (t) => {
    const root = fixture(t);
    write(path.join(root, 'lib', 'a.mjs'), 'x = 1\nEOF\n');
    assert.equal(build(root).status, 2);
  });

  test('--check finds stale output and writes nothing', (t) => {
    const root = fixture(t);
    assert.equal(build(root, '--check').status, 1);
    assert.ok(!fs.existsSync(path.join(root, 'site', 'athar.md')));
    build(root);
    assert.equal(build(root, '--check').status, 0);
    write(path.join(root, 'lib', 'a.mjs'), "console.log('b');\n");
    assert.equal(build(root, '--check').status, 1);
  });

  test('a CRLF checkout is not stale', (t) => {
    const root = fixture(t);
    build(root);
    for (const rel of ['lib/a.mjs', 'standalone/athar.src.md', 'site/athar.md']) {
      const file = path.join(root, rel);
      fs.writeFileSync(file, read(file).replace(/\n/g, '\r\n'));
    }
    assert.equal(build(root, '--check').status, 0);
  });
});

describe('repository', () => {
  test('site/athar.md and site/install.md are up to date', () => {
    const r = build(ROOT, '--check');
    assert.equal(r.status, 0, `${r.stderr}run: node tools/build-standalone.mjs`);
  });

  test('install.md lists every skill file', () => {
    const skill = path.join(ROOT, 'skills', 'athar');
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
      .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
    const files = walk(skill).map((f) => path.relative(skill, f).split(path.sep).join('/'));
    const install = read(path.join(ROOT, 'install.md'));
    const listed = [...install.slice(install.indexOf('### Files')).matchAll(/^- `([^`]+)`$/gm)].map((m) => m[1]);
    assert.deepEqual([...listed].sort(), [...files].sort());
  });

  test('the standalone guide inlines every script the skill runs', () => {
    const text = read(path.join(ROOT, 'site', 'athar.md'));
    for (const name of ['check.mjs', 'render_report.mjs', 'template.html']) {
      assert.ok(text.includes(`cat > "$WORK/${name}" <<'EOF'`), name);
      assert.match(text, new RegExp(`"\\$WORK/${name.replace('.', '\\.')}" [0-9a-f]{64} "error:`), name);
    }
  });
});
