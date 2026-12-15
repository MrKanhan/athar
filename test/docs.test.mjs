import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { VERSION } from '../skills/athar/scripts/check.mjs';
import { ROOT, SKILL, read } from './helpers.mjs';

const ESCAPE = ['\\', 'u003c'].join(''); // the six characters backslash, u, 0, 0, 3, c
const rel = (p) => read(path.join(ROOT, ...p.split('/')));
const lines = (text) => text.split(/\r?\n/);

describe('skill', () => {
  const skill = rel('skills/athar/SKILL.md');

  test('frontmatter names the skill and describes it', () => {
    const front = skill.split('---')[1];
    assert.match(front, /^name: athar$/m);
    const description = /^description: (.+)$/m.exec(front)[1];
    assert.ok(description.length > 100 && description.length <= 1024, `${description.length} characters`);
  });

  test('every referenced file exists', () => {
    for (const [, ref] of skill.matchAll(/`((?:references|scripts|assets)\/[\w.-]+)`/g)) {
      assert.ok(fs.existsSync(path.join(SKILL, ref)), ref);
    }
  });

  test('install.md expects the current version', () => {
    assert.ok(rel('install.md').includes(`check.mjs ${VERSION}`));
  });

  test('no link points at the project this one was ported from, except as credit', () => {
    for (const file of ['install.md', 'standalone/athar.src.md', 'skills/athar/SKILL.md', 'package.json']) {
      assert.ok(!/vasilisplavos/i.test(rel(file)), file);
    }
  });
});

describe('instructions without Node.js', () => {
  test('the escape sequence is spelled out', () => {
    for (const file of ['skills/athar/references/report.md', 'standalone/athar.src.md']) {
      assert.ok(rel(file).includes(`\`${ESCAPE}\``), file);
    }
  });
});

describe('resume advice', () => {
  test('a partial run is resumed by username, with its own log', () => {
    for (const file of ['skills/athar/references/troubleshooting.md', 'standalone/athar.src.md']) {
      const row = lines(rel(file)).find((l) => l.startsWith('| The check stopped early'));
      assert.ok(row, file);
      assert.ok(row.includes('missing ones'), file);
      assert.ok(row.includes('--append'), file);
      assert.ok(row.includes('check-rest.log'), file);
      assert.ok(!row.includes('2>&1'), file);
    }
  });
});

describe('standalone guide', () => {
  const text = rel('standalone/athar.src.md');
  const blocks = [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);

  test('the check writes its log with --log, never with a redirect', () => {
    // PowerShell's '>' writes UTF-16.
    assert.ok(text.includes('--log "$OUT/check.log"'));
    assert.ok(!text.includes('> "$OUT/check.log"'));
  });

  test('the background run has no tail, and a separate block reads progress', () => {
    const run = blocks.find((b) => b.includes('--log "$OUT/check.log"'));
    assert.ok(!run.includes('tail'));
    assert.ok(blocks.some((b) => b.includes('tail -n 3 "$OUT/check.log"')));
  });

  test('rendering runs apart from the file checks', () => {
    // A failed check must be seen before rendering.
    const render = blocks.find((b) => b.includes('"$WORK/render_report.mjs" "$OUT"'));
    assert.ok(!render.includes("<<'EOF'"));
  });

  test('the proxy advice comes before the render command', () => {
    assert.ok(text.indexOf('pass the same `--proxy`') < text.indexOf('"$WORK/render_report.mjs" "$OUT"'));
  });

  test('every snippet that uses $WORK or $OUT sets it first', () => {
    for (const b of blocks) {
      const first = lines(b)[0];
      if (/\$WORK\b/.test(b)) assert.match(first, /WORK="\$OUT\/\.work"/, first);
      if (/\$OUT\b/.test(b)) assert.match(first, /^OUT="osint\//, first);
    }
  });

  test('the shell snippets have no double quotes inside node -e programs', () => {
    for (const b of blocks) {
      for (const [, program] of b.matchAll(/node -e '([^']*)'/g)) assert.ok(!program.includes('"'), program);
    }
  });

  test('PowerShell log advice is in the troubleshooting table', () => {
    assert.ok(lines(text).some((l) => l.startsWith('| `check.log` unreadable or empty in PowerShell')));
  });
});

describe('site', () => {
  test('the landing page links the guide, the install prompt and the demo', () => {
    const file = path.join(ROOT, 'site', 'index.html');
    if (!fs.existsSync(file)) return;
    const html = read(file);
    for (const href of ['install.md', 'athar.md', 'demo/bill-gates.html']) assert.ok(html.includes(href), href);
  });

  test('the Pages workflow grants write permissions only to the deploy job', () => {
    const file = path.join(ROOT, '.github', 'workflows', 'pages.yml');
    if (!fs.existsSync(file)) return;
    const text = read(file);
    const deploy = text.indexOf('\n  deploy:');
    assert.ok(deploy > 0);
    for (const perm of ['pages: write', 'id-token: write']) assert.ok(text.indexOf(perm) > deploy, perm);
  });
});

describe('landing page translations', () => {
  const html = rel('site/index.html');
  const start = html.indexOf('const I18N = {');
  const end = html.indexOf('\n};\n', start);
  const I18N = new Function(`${html.slice(start, end + 3)} return I18N;`)();

  test('English, Arabic and Kurdish have the same keys', () => {
    const en = Object.keys(I18N.en).sort();
    for (const lang of ['ar', 'ckb']) assert.deepEqual(Object.keys(I18N[lang]).sort(), en, lang);
  });

  test('every data-i18n key on the page is translated', () => {
    for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) assert.ok(key in I18N.en, key);
    for (const [, key] of html.matchAll(/data-copy="([^"]+)"/g)) assert.ok(key in I18N.en, key);
  });

  test('placeholders survive translation', () => {
    for (const lang of ['ar', 'ckb']) {
      for (const [key, value] of Object.entries(I18N.en)) {
        for (const [ph] of value.matchAll(/\{\w+\}/g)) assert.ok(I18N[lang][key].includes(ph), `${lang}.${key} lacks ${ph}`);
      }
    }
  });

  test('the page loads nothing from other origins', () => {
    for (const [, url] of html.matchAll(/<(?:script|link|img|iframe)[^>]+(?:src|href)="([^"]+)"/g)) {
      assert.ok(!/^(https?:)?\/\//.test(url), url);
    }
  });
});
