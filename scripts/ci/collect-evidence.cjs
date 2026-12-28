#!/usr/bin/env node
/** Collects sanitized CI evidence even when a job fails: revision, environment, outcome, logs list and file hashes. */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const dirIndex = args.indexOf('--dir');
const dir = path.resolve(dirIndex >= 0 && args[dirIndex + 1] ? args[dirIndex + 1] : 'ci-evidence');
fs.mkdirSync(dir, { recursive: true });

let revision = process.env.GITHUB_SHA || '';
try { if (!revision) revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}

const info = {
  revision,
  runId: process.env.GITHUB_RUN_ID || '',
  runAttempt: process.env.GITHUB_RUN_ATTEMPT || '',
  workflow: process.env.GITHUB_WORKFLOW || '',
  job: process.env.GITHUB_JOB || '',
  runner: process.env.RUNNER_OS ? `${process.env.RUNNER_OS}-${process.env.RUNNER_ARCH || ''}` : `${os.platform()}-${os.arch()}`,
  buildIdentity: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT || '1'}` : 'local',
  testCommand: process.env.EVIDENCE_TEST_COMMAND || '',
  expected: process.env.EVIDENCE_EXPECTED || 'job passes',
  observed: process.env.EVIDENCE_OUTCOME || 'unknown',
  node: process.version,
  generatedAt: new Date().toISOString(),
  logPaths: (process.env.EVIDENCE_LOGS || '').split(',').map((s) => s.trim()).filter(Boolean),
  artifacts: [],
};
for (const candidate of ['security-reports', 'artifacts', 'ci-evidence-inputs']) {
  if (!fs.existsSync(candidate)) continue;
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const rel = path.relative(dir, path.resolve(full)).replace(/\\/g, '/');
        if (rel.startsWith('..')) continue;
        info.artifacts.push({ path: full, bytes: fs.statSync(full).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') });
      }
    }
  };
  walk(candidate);
}
fs.writeFileSync(path.join(dir, 'evidence.json'), JSON.stringify(info, null, 2));
fs.writeFileSync(path.join(dir, 'environment.txt'), [
  `revision=${info.revision}`, `runner=${info.runner}`, `node=${info.node}`, `workflow=${info.workflow}`,
  `job=${info.job}`, `test_command=${info.testCommand}`, `expected=${info.expected}`, `observed=${info.observed}`,
].join('\n') + '\n');
console.log(`Collected CI evidence in ${dir} for outcome "${info.observed}".`);
