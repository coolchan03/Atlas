// Builds the Python that comes inside the Windows app for the optional AirLLM engine: python.org's "embeddable" Python for Windows, pip, and AirLLM
// with its requirements (PyTorch, transformers ...) installed into it, in resources/airllm-python. Nothing is installed on the machine that
// runs this, and nothing is downloaded by the person who installs Atlas: it is all in the installer.
//   node scripts/fetch-airllm.mjs                 (Windows only: it runs the Python it downloads)
//   PY_VERSION=3.12.8  AIRLLM_TORCH_INDEX=https://download.pytorch.org/whl/cu124   (a CUDA build of PyTorch, several GB bigger)
// PyPI's Windows PyTorch is the CPU build, which is what the default gets.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { embedUrl, patchPth } from './airllmPaths.mjs';

async function download(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'atlas-build' } });
  if (!res.ok) throw new Error(`Could not download ${url} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

function run(python, args, label, { optional = false } = {}) {
  console.log(`> ${label}`);
  const r = spawnSync(python, args, { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) {
    if (optional) { console.log(`(skipped: ${label} did not work)`); return false; }
    throw new Error(`${label} failed (exit code ${r.status})`);
  }
  return true;
}

async function main() {
  if (process.platform !== 'win32') throw new Error('This builds the Windows Python, so it runs on Windows only.');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const out = path.join(here, '..', 'resources', 'airllm-python');
  const version = process.env.PY_VERSION || '3.12.8';
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  console.log(`Python ${version} (embeddable)`);
  const files = unzipSync(new Uint8Array(await download(embedUrl(version))));
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    const target = path.join(out, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  const pth = fs.readdirSync(out).find((n) => /^python\d+\._pth$/.test(n));
  if (!pth) throw new Error('The embeddable Python has no ._pth file.');
  fs.writeFileSync(path.join(out, pth), patchPth(fs.readFileSync(path.join(out, pth), 'utf8')));
  fs.mkdirSync(path.join(out, 'Lib', 'site-packages'), { recursive: true });

  const python = path.join(out, 'python.exe');
  fs.writeFileSync(path.join(out, 'get-pip.py'), await download('https://bootstrap.pypa.io/get-pip.py'));
  run(python, [path.join(out, 'get-pip.py'), '--no-warn-script-location', '--no-cache-dir'], 'install pip');
  fs.rmSync(path.join(out, 'get-pip.py'));

  const index = process.env.AIRLLM_TORCH_INDEX;
  run(python, ['-m', 'pip', 'install', '--no-warn-script-location', '--no-cache-dir', '--no-compile', ...(index ? ['--index-url', index, '--extra-index-url', 'https://pypi.org/simple'] : []), 'airllm'], 'install AirLLM and PyTorch');
  // Only for the 4-bit and 8-bit compression option; the app works without it.
  run(python, ['-m', 'pip', 'install', '--no-warn-script-location', '--no-cache-dir', '--no-compile', 'bitsandbytes'], 'install bitsandbytes (optional)', { optional: true });

  run(python, ['-c', 'import airllm, torch, transformers; print("AirLLM ok; PyTorch", torch.__version__, "CUDA", torch.cuda.is_available())'], 'check the install');
  // Pip and its caches are only needed to build this folder.
  for (const junk of ['Scripts', path.join('Lib', 'site-packages', 'pip'), path.join('Lib', 'site-packages', 'setuptools'), path.join('Lib', 'site-packages', 'wheel')]) fs.rmSync(path.join(out, junk), { recursive: true, force: true });
  console.log('AirLLM Python ready in', out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });
