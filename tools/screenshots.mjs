// Capture README screenshots of the site and the demo report (and the social card, site/og.png) with the local Chrome
// (or Edge). Dev only: needs `npm install` for playwright-core. Usage: node tools/screenshots.mjs [--only name] [--out dir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { only: { type: 'string' }, out: { type: 'string', default: path.join(ROOT, 'docs', 'screenshots') } } });

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  console.error('error: run `npm install` first (playwright-core is a dev dependency)');
  process.exit(1);
}

const file = (rel, query = '') => `${pathToFileURL(path.join(ROOT, rel)).href}${query}`;
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const OG = { viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 };

/** name -> [url, context options, full page?, destination (default: <out>/<name>.png)] */
export const SHOTS = {
  'report-desktop-en': [file('site/demo/bill-gates.html', '?lang=en&theme=light'), DESKTOP, false],
  'report-desktop-dark': [file('site/demo/bill-gates.html', '?lang=en&theme=dark'), DESKTOP, false],
  'report-desktop-ar': [file('site/demo/bill-gates.html', '?lang=ar&theme=light'), DESKTOP, false],
  'report-desktop-ckb': [file('site/demo/bill-gates.html', '?lang=ckb&theme=dark'), DESKTOP, false],
  'report-mobile-en': [file('site/demo/bill-gates.html', '?lang=en&theme=light'), MOBILE, false],
  'report-mobile-ar': [file('site/demo/bill-gates.html', '?lang=ar&theme=dark'), MOBILE, false],
  'report-mobile-ckb': [file('site/demo/bill-gates.html', '?lang=ckb&theme=light'), MOBILE, false],
  'report-full-en': [file('site/demo/bill-gates.html', '?lang=en&theme=light'), DESKTOP, true],
  'site-desktop-en': [file('site/index.html', '?lang=en&theme=light'), DESKTOP, false],
  'site-desktop-dark': [file('site/index.html', '?lang=en&theme=dark'), DESKTOP, false],
  'site-mobile-ar': [file('site/index.html', '?lang=ar&theme=light'), MOBILE, false],
  'site-mobile-ckb': [file('site/index.html', '?lang=ckb&theme=dark'), MOBILE, false],
  og: [file('tools/og-card.html'), OG, false, path.join(ROOT, 'site', 'og.png')],
};

const browser = await (async () => {
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launch({ channel });
    } catch { /* try the next one */ }
  }
  console.error('error: no Chrome or Edge found; install one, or run `npx playwright install chromium`');
  process.exit(1);
})();

fs.mkdirSync(values.out, { recursive: true });
const extra = globalThis.ATHAR_EXTRA_SHOTS || {};
for (const [name, [url, opts, full, target]] of Object.entries({ ...SHOTS, ...extra })) {
  if (values.only && !name.includes(values.only)) continue;
  if (url.startsWith('file:') && !fs.existsSync(fileURLToPath(url.split('?')[0]))) continue;
  const ctx = await browser.newContext({ ...opts, colorScheme: url.includes('theme=dark') ? 'dark' : 'light', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const dest = target || path.join(values.out, `${name}.png`);
  await page.screenshot({ path: dest, fullPage: Boolean(full) });
  console.log(path.relative(ROOT, dest));
  await ctx.close();
}
await browser.close();
