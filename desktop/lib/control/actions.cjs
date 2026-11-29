'use strict';
// Does what the AI asked, after the policy has said yes. Electron and the process spawner are passed in, so the same code is tested
// on any computer with stand-ins and runs for real in the Windows app.
const nodeSpawn = require('node:child_process').spawn;
const fs = require('node:fs');
const path = require('node:path');
const { capOutput, checkArgs } = require('./policy.cjs');
const { SCRIPTS, escapeForSendKeys, keysToSequence } = require('./scripts.cjs');
const { createBrowser } = require('./browser.cjs');

function create({ electron, policy, dataDir, virtualFor = (p) => p, spawn = nodeSpawn, platform = process.platform }) {
  const win = platform === 'win32';
  const browser = createBrowser({ electron, policy, dataDir, virtualFor });

  /** Runs a child process with a time limit; kills the whole tree on timeout or when the stop shortcut is pressed. */
  function run(file, args, { cwd, env, timeoutMs = 30000 } = {}) {
    return new Promise((resolve) => {
      let child;
      try { child = spawn(file, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { resolve({ code: -1, stdout: '', stderr: String(e.message || e), stopped: 'failed to start' }); return; }
      let [stdout, stderr, stopped] = ['', '', ''];
      const kill = (why) => { stopped = why; try { if (win) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); else child.kill('SIGKILL'); } catch { /* gone */ } };
      const timer = setTimeout(() => kill(`timed out after ${timeoutMs / 1000} seconds`), timeoutMs);
      const off = policy.onHalt(() => kill('stopped with the stop shortcut'));
      child.stdout.on('data', (d) => { if (stdout.length < 200000) stdout += d; });
      child.stderr.on('data', (d) => { if (stderr.length < 200000) stderr += d; });
      const done = (code) => { clearTimeout(timer); off(); resolve({ code, stdout: capOutput(stdout.trim()), stderr: capOutput(stderr.trim(), 3000), ...(stopped ? { stopped } : {}) }); };
      child.on('error', (e) => { stderr += String(e.message || e); done(-1); });
      child.on('close', (code) => done(code));
    });
  }

  const powershell = (script, args, timeoutMs = 20000) => run(win ? 'powershell.exe' : 'pwsh', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { env: { ATLAS_ARGS: JSON.stringify(args ?? {}) }, timeoutMs });
  const parsed = (r) => { if (r.code !== 0) throw new Error(r.stderr || r.stdout || `exit code ${r.code}`); try { return JSON.parse(r.stdout || 'null'); } catch { return { output: r.stdout }; } };
  const needWindows = () => { if (!win) throw new Error('This action works in the Windows app only.'); };

  const handlers = {
    'shell.run': async (a) => {
      const timeoutMs = a.timeoutMs ?? 30000;
      const r = a.shell === 'cmd' ? await run(win ? 'cmd.exe' : '/bin/sh', win ? ['/d', '/s', '/c', a.command] : ['-c', a.command], { cwd: a.cwd, timeoutMs })
        : win ? await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', a.command], { cwd: a.cwd, timeoutMs })
          : await run('/bin/sh', ['-c', a.command], { cwd: a.cwd, timeoutMs });
      return r;
    },
    'screen.capture': async () => {
      const display = electron.screen.getPrimaryDisplay();
      const { width, height } = display.size;
      const scale = display.scaleFactor || 1;
      const sources = await electron.desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) } });
      const shot = sources[0]?.thumbnail;
      if (!shot || shot.isEmpty()) throw new Error('The screen could not be captured.');
      const dir = path.join(dataDir, 'screenshots');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `screen-${Date.now()}.png`);
      fs.writeFileSync(file, shot.toPNG());
      return { path: virtualFor(file), width, height, note: 'Mouse coordinates are in screen pixels, 0,0 at the top left. A picture needs a model that can see images.' };
    },
    'windows.list': async () => { needWindows(); return parsed(await powershell(SCRIPTS['windows.list'])) ?? []; },
    'windows.focus': async (a) => { needWindows(); return parsed(await powershell(SCRIPTS['windows.focus'], a)); },
    'mouse.position': async () => { needWindows(); return parsed(await powershell(SCRIPTS['mouse.position'])); },
    'mouse.move': async (a) => { needWindows(); return parsed(await powershell(SCRIPTS['mouse.move'], a)); },
    'mouse.click': async (a) => { needWindows(); return parsed(await powershell(SCRIPTS['mouse.click'], a)); },
    'mouse.scroll': async (a) => { needWindows(); return parsed(await powershell(SCRIPTS['mouse.scroll'], a)); },
    'keys.type': async (a) => { needWindows(); return parsed(await powershell(SCRIPTS['keys.send'], { sequence: escapeForSendKeys(a.text) })); },
    'keys.press': async (a) => { needWindows(); const s = keysToSequence(a.keys); if (s.error) throw new Error(s.error); return parsed(await powershell(SCRIPTS['keys.send'], s)); },
    'clipboard.read': async () => ({ text: capOutput(electron.clipboard.readText(), 20000) }),
    'clipboard.write': async (a) => { electron.clipboard.writeText(a.text); return { written: a.text.length }; },
    'open.target': async (a) => {
      if (/^https?:\/\//i.test(a.target)) { await electron.shell.openExternal(a.target); return { opened: a.target }; }
      if (/^[a-z][a-z0-9+.-]*:/i.test(a.target) && !/^[a-z]:[\\/]/i.test(a.target)) throw new Error('Only web addresses and file or folder paths can be opened.');
      const err = await electron.shell.openPath(a.target);
      if (err) throw new Error(err);
      return { opened: a.target };
    },
    'browser.open': (a) => browser.open(a), 'browser.read': () => browser.read(), 'browser.screenshot': () => browser.screenshot(),
    'browser.click': (a) => browser.click(a), 'browser.type': (a) => browser.type(a), 'browser.close': () => browser.close(),
  };

  /** The one entry point: check the arguments, ask the policy, run. Never throws. */
  async function call(action, args = {}) {
    const bad = checkArgs(action, args);
    if (bad) return { ok: false, error: bad };
    const refusal = await policy.authorize(action, args);
    if (refusal) return { ok: false, error: refusal };
    try { return { ok: true, result: await handlers[action](args) }; } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 600) }; }
  }
  return { call, closeAll: () => browser.close().catch(() => {}) };
}

module.exports = { create };
