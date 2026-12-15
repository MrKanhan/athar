#!/usr/bin/env node
// Generate site/athar.md from standalone/athar.src.md, and copy install.md and the live search (search.js) into site/.
//
// A placeholder is a whole line {{file:<path from the repo root>}}, the only body line of a
//   cat > "<path>" <<'EOF' ... EOF
// heredoc. After each heredoc the build adds a line that checks, with SHA-256, that the agent wrote the file verbatim.
// Usage: node tools/build-standalone.mjs [--check] [--root <dir>]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLACEHOLDER = /^\{\{file:([^}]+)\}\}$/;
const HEREDOC = /^cat > "([^"]+)" <<'EOF'$/;

// The check program. It has no double quotes, because Windows PowerShell 5.1 strips them from native arguments.
// It ignores CRLF line endings, a UTF-8 BOM and a missing or extra final newline, which file tools add or drop.
export const VERIFY_PROGRAM = String.raw`let b=require(${'`'}fs${'`'}).readFileSync(process.argv[1]);`
  + String.raw`if(b[0]==239&&b[1]==187&&b[2]==191)b=b.subarray(3);`
  + String.raw`const s=b.toString(${'`'}latin1${'`'}).split(${'`'}\r\n${'`'}).join(${'`'}\n${'`'}).replace(/\n+$/,${'`'}${'`'})+${'`'}\n${'`'};`
  + String.raw`require(${'`'}crypto${'`'}).createHash(${'`'}sha256${'`'}).update(s,${'`'}latin1${'`'}).digest(${'`'}hex${'`'})==process.argv[2]`
  + String.raw`||(console.error(process.argv[3]),process.exit(1))`;

export class BuildError extends Error {}

/** Text with LF line endings and no BOM, so Windows (autocrlf) and Linux checkouts compare equal. */
export function readText(file) {
  const text = fs.readFileSync(file, 'utf8');
  return (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).replace(/\r\n/g, '\n');
}

export function digest(body) {
  const normalised = `${body.replace(/\n+$/, '')}\n`;
  return crypto.createHash('sha256').update(normalised, 'utf8').digest('hex');
}

/** The guide line that checks the file a heredoc wrote is exactly `body`, up to line endings and BOM. */
export function verifyLine(file, body) {
  return `node -e '${VERIFY_PROGRAM}' "${file}" ${digest(body)} "error: ${file} was not written verbatim; write it again exactly as shown in this guide"\n`;
}

export function expand(src, root) {
  const lines = src.split(/(?<=\n)/);
  const out = [];
  let pending = null;
  lines.forEach((line, i) => {
    const bare = line.replace(/\n$/, '');
    const m = PLACEHOLDER.exec(bare);
    if (!m) {
      out.push(line);
      if (pending && bare === 'EOF') {
        out.push(pending);
        pending = null;
      }
      return;
    }
    const rel = m[1].trim();
    const cat = i > 0 ? HEREDOC.exec(lines[i - 1].replace(/\n$/, '')) : null;
    if (!cat || i + 1 >= lines.length || lines[i + 1].replace(/\n$/, '') !== 'EOF') {
      throw new BuildError(`{{file:${rel}}} must sit alone between cat > "<path>" <<'EOF' and EOF`);
    }
    let body;
    try {
      body = readText(path.join(root, rel));
    } catch (e) {
      throw new BuildError(`${rel}: ${e.message}`);
    }
    if (body.split('\n').includes('EOF')) throw new BuildError(`${rel} contains a line 'EOF', which would end the heredoc early`);
    if (!body.endsWith('\n')) body += '\n';
    out.push(body);
    pending = verifyLine(cat[1], body);
  });
  return out.join('');
}

export function outputs(root = ROOT) {
  let standalone, install;
  try {
    standalone = readText(path.join(root, 'standalone', 'athar.src.md'));
    install = readText(path.join(root, 'install.md'));
  } catch (e) {
    throw new BuildError(e.message);
  }
  const files = { 'site/athar.md': expand(standalone, root), 'site/install.md': install };
  // The website runs the same live search page as serve.mjs, in its browser-only mode.
  const search = path.join(root, 'skills', 'athar', 'assets', 'search.js');
  if (fs.existsSync(search)) files['site/search.js'] = readText(search);
  return files;
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: { check: { type: 'boolean' }, root: { type: 'string', default: ROOT } } });
  let files;
  try {
    files = outputs(values.root);
  } catch (e) {
    if (!(e instanceof BuildError)) throw e;
    process.stderr.write(`error: ${e.message}\n`);
    return 2;
  }
  const stale = [];
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(values.root, ...rel.split('/'));
    let current = null;
    try {
      current = readText(file);
    } catch { /* missing */ }
    if (current === text) continue;
    stale.push(rel);
    if (!values.check) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, 'utf8');
    }
  }
  if (values.check && stale.length) {
    process.stderr.write(`stale: ${stale.join(', ')} (run node tools/build-standalone.mjs)\n`);
    return 1;
  }
  process.stdout.write(stale.length && !values.check ? `wrote: ${stale.join(', ')}\n` : 'up to date\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
