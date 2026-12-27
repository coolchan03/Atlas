// react-native-zip-archive over fflate, reading and writing the virtual file system.
import { zipSync, unzipSync, strToU8 } from 'fflate';
import { fs, norm, dirName } from '../host/fs';

async function collect(dir: string, base: string, out: Record<string, Uint8Array>) {
  for (const e of await fs().readdir(dir)) {
    if (e.isDirectory) await collect(e.path, `${base}${e.name}/`, out);
    else out[`${base}${e.name}`] = await fs().readFile(e.path);
  }
}
export async function zip(source: string | string[], target: string) {
  const out: Record<string, Uint8Array> = {};
  for (const s of Array.isArray(source) ? source : [source]) {
    const st = await fs().stat(s);
    if (st.isDirectory) await collect(norm(s), '', out);
    else out[st.name] = await fs().readFile(s);
  }
  await fs().mkdir(dirName(target));
  await fs().writeFile(target, zipSync(out, { level: 6 }));
  return norm(target);
}
export const zipFiles = zip;

/** A zip entry as a relative path inside the target folder, or null for an empty one; throws when it tries to leave it. */
export function safeZipEntry(name: string): string | null {
  const clean = String(name).replace(/\\/g, '/');
  if (clean.startsWith('/')) throw new Error('The zip has an unsafe file name.');
  const parts = clean.split('/');
  if (parts.some((part) => part === '..' || /^[A-Za-z]:/.test(part))) throw new Error('The zip has an unsafe file name.');
  const kept = parts.filter((part) => part && part !== '.');
  return kept.length ? kept.join('/') : null;
}

export async function unzip(source: string, target: string, _charset?: string) {
  // fflate unzips in memory; large model archives are streamed by the app's own zipDirectory reader.
  const files = unzipSync(await fs().readFile(source));
  const root = norm(target);
  await fs().mkdir(root);
  for (const [name, data] of Object.entries(files)) {
    const rel = safeZipEntry(name);
    if (!rel) continue;
    const dest = `${root}/${rel}`;
    if (/[\\/]$/.test(name)) {
      await fs().mkdir(dest);
      continue;
    }
    await fs().mkdir(dirName(dest));
    await fs().writeFile(dest, data);
  }
  return root;
}
export const unzipAssets = async () => { throw new Error('unzipAssets is not available on the web'); };
export const isPasswordProtected = async () => false;
export const subscribe = () => ({ remove: () => undefined });
void strToU8;
