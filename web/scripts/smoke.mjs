// Boots the built web app in headless Chromium, prints console errors, saves a screenshot.
// usage: node scripts/smoke.mjs [url] [out.png]   (run `npm run preview` first, or pass a dev-server url)
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); } catch { ({ chromium } = require('playwright')); }

const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || 'smoke.png';
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const screenshotPath = resolve(out);
if (!/\.(png|jpe?g|webp)$/i.test(screenshotPath)) throw new Error(`Screenshot path must end in .png, .jpg, .jpeg, or .webp: ${out}`);
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console error] ${m.text().slice(0, 400)}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${String(e.stack || e).slice(0, 800)}`));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(Number(process.env.WAIT || 6000));
await page.screenshot({ path: screenshotPath });
const title = await page.title();
console.log('title:', title);
if (!title.trim()) errors.push('Page title is empty');
console.log('text:', (await page.evaluate(() => document.body.innerText)).slice(0, 600).replace(/\n+/g, ' | '));
console.log(errors.length ? errors.slice(0, 25).join('\n') : 'no console errors');
await browser.close();
if (errors.length) process.exitCode = 1;
