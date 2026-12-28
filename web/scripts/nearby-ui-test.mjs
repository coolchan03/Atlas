// The Settings > Offline device sync section with a stand-in host bridge: it shows up, turns on, and draws the pairing QR code.
// usage: node scripts/nearby-ui-test.mjs [url]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); } catch { ({ chromium } = require('playwright')); }
const shotPath = process.env.NEARBY_SHOT || '/tmp/nearby.png';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 860 } });
await ctx.addInitScript(() => {
  const id = 'ab12cd34ef56ab12cd34ef56ab12cd34';
  // Like the desktop bridge, every subscriber hears each message (the web layer and the sync service both subscribe).
  const receivers = new Set();
  window.atlasHost = { nearby: {
    available: true, onMessage(callback) { receivers.add(callback); return () => receivers.delete(callback); },
    start: async () => ({ deviceId: id, port: 47839, address: '192.168.1.5' }), stop: async () => true,
    invitation: async () => `atlas://sync?id=${id}&ip=192.168.1.5&port=47839&key=${'A'.repeat(43)}`,
    pair: async () => ({}), sync: async () => ({}), respond: async () => true, peers: async () => [], unpair: async () => true,
  } };
  window.__nearbyIncoming = (message) => { for (const receive of receivers) receive(message); };
});
const errors = [];
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
// Sync events in the app log, so a failed pairing step says why.
p.on('console', (m) => { if (/\[SYNC/.test(m.text())) console.log('[log]', m.text().slice(0, 200)); });

async function clickVisible(page, selector, timeout = 3000) {
  const loc = page.locator(selector).first();
  try {
    await loc.waitFor({ state: 'visible', timeout });
    await loc.click();
    return true;
  } catch {
    return false;
  }
}

async function dismissOnboarding(page) {
  for (let i = 0; i < 30; i++) {
    if (await page.locator('[data-testid="settings-tab"]').count()) return;
    if (await clickVisible(page, '[data-testid="onboarding-skip"]', 1000)) { await page.waitForTimeout(700); continue; }
    if (await clickVisible(page, '[data-testid="model-download-skip"]', 1000)) { await page.waitForTimeout(1000); continue; }
    const skipText = page.getByText('Skip for Now', { exact: true }).first();
    if (await skipText.count()) { await skipText.click(); await page.waitForTimeout(1000); continue; }
    await page.waitForTimeout(500);
  }
}

async function openSettings(page) {
  const selectors = [
    '[data-testid="settings-tab"]',
    '[role="tab"]:has-text("Settings")',
    '[aria-label="Settings"]',
    'text="Settings"',
  ];
  for (const selector of selectors) {
    if (await clickVisible(page, selector, 2500)) {
      for (let i = 0; i < 8; i++) {
        if (await page.locator('[data-testid="settings-search"]').count()) return true;
        await page.waitForTimeout(300);
      }
    }
  }
  return (await page.locator('[data-testid="settings-search"]').count()) > 0;
}

let found = false, toggled = false, qr = false, matchingCode = false, settingsOpen = false;
try {
  await p.goto(process.argv[2] || 'http://localhost:4173/', { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  await dismissOnboarding(p);
  settingsOpen = await openSettings(p);
  console.log('settings open:', settingsOpen);
  if (!settingsOpen) throw new Error('Settings screen did not open after onboarding.');

  // Settings > Advanced holds the Backup & sync entry (further down the list).
  let opened = false;
  for (let i = 0; i < 30 && !opened; i++) {
    opened = (await p.getByText('Backup & sync', { exact: true }).count()) > 0;
    if (!opened) await p.mouse.wheel(0, 500).then(() => p.waitForTimeout(200));
  }
  if (opened) {
    await p.getByText('Backup & sync', { exact: true }).first().click({ timeout: 15000 });
    await p.waitForTimeout(1200);
  }
  if (!opened) throw new Error('Backup & sync entry was not found in Settings.');

  for (let i = 0; i < 25 && !found; i++) {
    found = (await p.getByText('Offline device sync').count()) > 0;
    if (!found) await p.mouse.wheel(0, 500).then(() => p.waitForTimeout(200));
  }
  console.log('section visible:', found);
  if (found) {
    await p.locator('[data-testid="nearby-sync-toggle"]').first().click({ force: true });
    await p.waitForTimeout(1200);
    toggled = (await p.getByText('Show pairing QR code').count()) > 0;
    if (toggled) {
      await p.getByText('Show pairing QR code').first().click();
      await p.waitForTimeout(1500);
      qr = (await p.getByText(/Valid for 10 minutes/).count()) > 0;
      if (qr) {
        await p.evaluate(() => window.__nearbyIncoming({ requestId: 'desktop-pair-test', peerId: 'phone-peer-1234', payload: '{}', newPair: true }));
        const inviteCode = (await p.getByTestId('nearby-pairing-code').innerText()).replace(/^Code:\s*/, '').trim();
        const confirmCode = (await p.getByTestId('nearby-pairing-check-code').innerText({ timeout: 10000 }).catch(async () => {
          console.log('no pairing check; panel text:', (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1500));
          return '';
        })).replace(/^Code:\s*/, '').trim();
        matchingCode = inviteCode === confirmCode;
      }
    }
  }
} catch (error) {
  errors.push(String(error && error.message ? error.message : error).slice(0, 400));
  console.error('nearby UI test error:', errors[errors.length - 1]);
  try {
    const body = (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1200);
    console.log('page text at failure:', body);
  } catch { /* page may be gone */ }
} finally {
  try { await p.screenshot({ path: shotPath }); console.log('screenshot:', shotPath); } catch (error) { console.error('screenshot failed:', String(error).slice(0, 200)); }
  console.log(JSON.stringify({ settingsOpen, found, toggled, qr, matchingCode, errors }));
  const ok = settingsOpen && found && toggled && qr && matchingCode && !errors.length;
  console.log(ok ? 'NEARBY UI TEST PASSED' : 'NEARBY UI TEST FAILED');
  process.exitCode = ok ? 0 : 1;
  await b.close();
}
