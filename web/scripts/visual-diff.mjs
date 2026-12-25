// Thin wrapper so the web screenshot job can run the shared screenshot diff with paths relative to web/.
// usage: node scripts/visual-diff.mjs --baseline <dir> --current shots [--out report.json] [--threshold 0.002]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const script = resolve(here, '..', '..', 'scripts', 'visual-diff.cjs');
const result = spawnSync(process.execPath, [script, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(result.status ?? 1);
