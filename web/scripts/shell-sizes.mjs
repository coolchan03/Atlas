// Opens the built web app at phone, foldable, tablet and desktop window sizes, saves a screenshot of each,
// and fails on a page error. It also resizes one page live (phone -> tablet -> phone) to check that the shell
// re-plans without a reload. usage: node scripts/shell-sizes.mjs [url] [outDir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); } catch { ({ chromium } = require('playwright')); }

const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || 'shots';
mkdirSync(out, { recursive: true });
const SIZES = [
  ['phone', 412, 860], ['fold-cover', 360, 780], ['phone-landscape', 860, 412], ['unfolded', 884, 1000],
  ['tablet-portrait', 800, 1100], ['tablet-landscape', 1180, 820], ['desktop-small', 1000, 700], ['desktop', 1440, 900], ['large', 1700, 1000],
];
// Shell parts whose presence is logged per size, so the run log shows which shell each size got.
const SHELL_IDS = ['bottom-nav', 'side-rail', 'desktop-sidebar', 'shell-top-bar', 'emergency-shortcut', 'workspace-tabs', 'desktop-inspector'];
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const failures = [];
/** Gets past first-run screens (onboarding, model setup) so the shell itself is in the picture. */
async function pastFirstRun(page) {
  for (let i = 0; i < 4; i++) {
    let skip = page.getByTestId('model-download-skip').first();
    if (!(await skip.count())) skip = page.getByText(/^(Skip|Skip for now|Not now|Later|Continue without a model)$/i).first();
    if (!(await skip.count())) break;
    await skip.scrollIntoViewIfNeeded().catch(() => undefined);
    await skip.click().catch(() => undefined);
    await page.waitForTimeout(1200);
  }
}
for (const [name, width, height] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: ${String(e).slice(0, 300)}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(Number(process.env.WAIT || 6000));
  await pastFirstRun(page);
  await page.screenshot({ path: `${out}/${name}-${width}x${height}.png` });
  const text = (await page.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n+/g, ' | ');
  const parts = [];
  for (const id of SHELL_IDS) if (await page.getByTestId(id).count()) parts.push(id);
  console.log(`${name} ${width}x${height}: [${parts.join(', ') || 'no shell parts'}] ${text}`);
  await ctx.close();
}
// Live resize on one page: the shell has to follow without a reload.
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => failures.push(`resize: ${String(e).slice(0, 300)}`));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(6000);
await pastFirstRun(page);
for (const [w, h, tag] of [[1180, 820, 'wide'], [412, 860, 'back']]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/resize-${tag}-${w}x${h}.png` });
}
await browser.close();
console.log(failures.length ? failures.join('\n') : 'no page errors at any size');
if (failures.length) process.exitCode = 1;
