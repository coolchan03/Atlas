'use strict';
// `ATLAS_SELFTEST=1 electron .` : loads the app, checks the host bridge and the disk file system from inside
// the page, saves a screenshot (ATLAS_SELFTEST_SHOT) and exits 0 / 1. Used by CI and by hand.
const fs = require('node:fs');

/** Runs JavaScript, Python and TypeScript through the app's own runners and reports what came back. */
const SANDBOX_PROBE = `window.__atlasSelftestSandbox = async (a) => {
  const sb = await a.sandbox();
  const cut = (v) => (v === undefined ? undefined : String(v).slice(0, 240));
  const pick = (r) => ({ ok: !!(r && r.ok), output: cut(r && r.output), error: cut(r && (r.error || (r.problems && JSON.stringify(r.problems)))) });
  const attempt = async (run) => { try { return pick(await run()); } catch (e) { return { ok: false, error: cut(e && e.message || e) }; } };
  const res = {};
  res.js = await attempt(() => sb.codeSandbox.run('console.log(6 * 7)'));
  res.python = await attempt(() => sb.pythonSandbox.run('import statistics\\nprint(statistics.mean([40, 44]))'));
  res.pythonPackage = await attempt(() => sb.pythonSandbox.run('import numpy as np\\nprint(int(np.arange(10).sum()))'));
  res.pythonNetwork = await attempt(() => sb.pythonSandbox.run([
    'from js import fetch',
    'try:',
    '    r = await fetch("https://example.com/")',
    '    print("reached", r.status)',
    'except Exception as e:',
    '    print("blocked")',
  ].join('\\n')));
  res.ts = await attempt(async () => {
    const c = await sb.typescriptCompiler.compile('const n: number = 6 * 7;\\nconsole.log(n);');
    return c.ok ? sb.codeSandbox.run(c.js) : c;
  });
  return res;
};
true;`;

/** True when every code runner answered as expected and Python could not reach another site. */
function sandboxOk(s) {
  if (!s) return false;
  return !!(s.js && s.js.ok && /42/.test(s.js.output || '')
    && s.python && s.python.ok && /42/.test(s.python.output || '')
    && s.pythonPackage && s.pythonPackage.ok && /45/.test(s.pythonPackage.output || '')
    && s.pythonNetwork && /blocked/.test(s.pythonNetwork.output || '') && !/reached/.test(s.pythonNetwork.output || '')
    && s.ts && s.ts.ok && /42/.test(s.ts.output || ''));
}

exports.sandboxOk = sandboxOk;
exports.run = (win, app) => {
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message.slice(0, 300)); });
  win.webContents.once('did-finish-load', () => {
    setTimeout(async () => {
      let result = {};
      try {
        if (process.env.ATLAS_SELFTEST_SANDBOX) await win.webContents.executeJavaScript(SANDBOX_PROBE);
        result = await win.webContents.executeJavaScript(`(async () => {
          const h = window.atlasHost;
          const out = { initialUrl: h && h.initialUrl, host: !!h, kind: h && h.kind, isolated: crossOriginIsolated, sab: typeof SharedArrayBuffer !== 'undefined', webgpu: !!navigator.gpu };
          try {
            const a = window.__atlas;
            await a.rnfs.writeFile('/atlas/files/selftest.txt', 'héllo disk');
            out.read = await a.rnfs.readFile('/atlas/files/selftest.txt');
            out.hash = (await a.rnfs.hash('/atlas/files/selftest.txt', 'sha256')).slice(0, 12);
            out.fsKind = a.fs().kind;
            const d = a.openDatabase('selftest' + Date.now());
            d.executeSync('create virtual table x using fts5(c)'); d.executeSync('insert into x values(?)', ['hello world']);
            out.fts = d.executeSync("select c from x where x match 'hello'").rows.length;
            if (${process.env.ATLAS_SELFTEST_LLM ? 'true' : 'false'}) {
              const dl = a.rnfs.downloadFile({ fromUrl: 'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf', toFile: '/atlas/files/models/selftest.gguf' });
              await dl.promise;
              const { initLlama } = await a.llama();
              const c = await initLlama({ model: '/atlas/files/models/selftest.gguf', n_ctx: 1024, n_threads: 3 });
              const r = await c.completion({ messages: [{ role: 'user', content: 'Say hello in five words.' }], n_predict: 16, temperature: 0.2 });
              out.llm = { engine: c.androidLib, reply: r.content, gpu: c.gpu, devices: c.devices };
              await c.release();
            }
            if (${process.env.ATLAS_SELFTEST_IMAGE ? 'true' : 'false'}) {
              // Image generation through the app's own LocalDreamModule: import a tiny checkpoint, load it, make a picture.
              const L = a.NativeModules.LocalDreamModule;
              const enc = new TextEncoder();
              const header = enc.encode(JSON.stringify({ 'model.diffusion_model.w': { dtype: 'F16', shape: [1], data_offsets: [0, 2] } }));
              const bytes = new Uint8Array(8 + header.length + 2);
              new DataView(bytes.buffer).setBigUint64(0, BigInt(header.length), true);
              bytes.set(header, 8);
              await a.fs().mkdir('/atlas/files/tmp');
              await a.fs().writeFile('/atlas/files/tmp/tiny-turbo.safetensors', bytes);
              const info = await L.inspectAtlasImageFile({ uri: '/atlas/files/tmp/tiny-turbo.safetensors', fileName: 'tiny-turbo.safetensors' });
              const imp = await L.importAtlasImageFile({ uri: '/atlas/files/tmp/tiny-turbo.safetensors', modelDir: '/atlas/files/image_models/selftest', fileName: 'tiny-turbo.safetensors' });
              await L.loadModel({ modelPath: imp.modelDir, backend: 'sdcpp', threads: 2 });
              const gpu = await L.getAtlasImageGpuDiagnostics();
              const steps = [];
              const sub = a.bus.addListener('LocalDreamProgress', (e) => steps.push(e.step));
              const img = await L.generateImage({ prompt: 'a red house', steps: 4, width: 256, height: 256, seed: 3, computeBackend: gpu.enumerated ? 'vulkan' : 'cpu' });
              sub.remove();
              const list = await L.getGeneratedImages();
              out.image = { family: info.family, variant: imp.variant, gpu: gpu.enumerated, steps, width: img.width, height: img.height, size: (await a.fs().stat(img.imagePath)).size, listed: list.length, loaded: await L.getLoadedBackend() };
              // A catalog download is a bare checkpoint in a folder: the first load adopts it (manifest, model.<ext>, ready marker).
              await a.fs().mkdir('/atlas/files/image_models/sdcpp_sd_turbo_demo');
              await a.fs().writeFile('/atlas/files/image_models/sdcpp_sd_turbo_demo/downloaded.safetensors', bytes);
              await L.loadModel({ modelPath: '/atlas/files/image_models/sdcpp_sd_turbo_demo', backend: 'sdcpp' });
              out.image.adopted = (await a.fs().exists('/atlas/files/image_models/sdcpp_sd_turbo_demo/atlas-image.json')) && (await a.fs().exists('/atlas/files/image_models/sdcpp_sd_turbo_demo/model.safetensors'));
              await L.deleteGeneratedImage(img.id);
              await L.unloadModel();
            }
            if (${process.env.ATLAS_SELFTEST_NEARBY ? 'true' : 'false'}) {
              // Offline device sync: the app sees the module, the shell listens, and nothing is paired yet.
              const N = a.NativeModules.AtlasNearbySync;
              const info = await N.start();
              out.nearby = { module: !!N, deviceId: String(info.deviceId || '').length, port: info.port, peers: (await N.peers()).length };
              await N.stop();
            }
            if (${process.env.ATLAS_SELFTEST_SANDBOX ? 'true' : 'false'}) {
              // The app's real code runners, through the same hidden pages run_code uses: each must answer, and
              // model-written Python must not reach a site other than its engine's CDN.
              out.sandbox = await window.__atlasSelftestSandbox(a);
            }
            out.llama = await h.llama.capabilities();
            out.system = await h.system();
          } catch (e) { out.error = String(e && e.stack || e); }
          await new Promise((r) => setTimeout(r, 1500));
          out.imported = Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes('local_import'));
          out.text = document.body.innerText.slice(0, 600).replace(/\\n+/g, ' | ');
          return out;
        })()`);
      } catch (e) { result = { error: String(e) }; }
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.ATLAS_SELFTEST_SHOT || '/tmp/atlas-desktop.png', img.toPNG());
      } catch { /* optional */ }
      console.log('SELFTEST ' + JSON.stringify(result));
      if (errors.length) console.log('CONSOLE ERRORS ' + JSON.stringify(errors.slice(0, 8)));
      const imageOk = !process.env.ATLAS_SELFTEST_IMAGE || (result.image && result.image.family === 'sd15' && result.image.width === 256 && result.image.size > 100 && result.image.steps.join() === '1,2,3,4' && result.image.listed === 1 && result.image.adopted === true);
      const nearbyOk = !process.env.ATLAS_SELFTEST_NEARBY || (result.nearby && result.nearby.module && result.nearby.deviceId === 32 && result.nearby.port === 47839 && result.nearby.peers === 0);
      const sandboxOkay = !process.env.ATLAS_SELFTEST_SANDBOX || sandboxOk(result.sandbox);
      const ok = sandboxOkay && nearbyOk && imageOk && result.host && result.read === 'héllo disk' && result.fts === 1 && !result.error && (result.initialUrl || /Skip|YOURS|Atlas/i.test(result.text || ''));
      console.log(ok ? 'SELFTEST PASSED' : 'SELFTEST FAILED');
      if (!ok && process.env.GITHUB_ACTIONS === 'true') {
        // Put the reason in the check annotation so a failed CI run can be read without the full job log.
        const detail = JSON.stringify({ error: result.error, host: result.host, read: result.read, fts: result.fts, sandbox: result.sandbox, console: errors.slice(0, 4), text: result.text }).slice(0, 6000);
        console.log(`::error title=Desktop self-test failed::${detail.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
      }
      app.exit(ok ? 0 : 1);
    }, 6000);
  });
};
