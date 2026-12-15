const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const AUTOMATIC_ANALYSIS_MESSAGES = [
  'running manual analysis while Automatic Analysis is enabled',
  'Not authorized or project not found',
];

function localSonarToken() {
  if (process.env.SONAR_TOKEN) return process.env.SONAR_TOKEN;
  try {
    const line = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)
      .find((entry) => /^\s*(?:export\s+)?SONAR_TOKEN\s*=/.test(entry));
    if (!line) return '';
    const value = line.replace(/^\s*(?:export\s+)?SONAR_TOKEN\s*=\s*/, '').trim();
    if (!value) return '';
    return value.replace(/^(?:"(.*)"|'(.*)')$/, (_, doubleQuoted, singleQuoted) => doubleQuoted || singleQuoted);
  } catch (error) { void error; return ''; }
}

function scannerPath(root, platform) {
  const bin = path.join(root, 'node_modules', '.bin');
  const local = path.join(bin, platform === 'win32' ? 'sonar-scanner.cmd' : 'sonar-scanner');
  if (fs.existsSync(local)) return local;
  const extensions = platform === 'win32' ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const extension of extensions) {
      const candidate = path.join(dir, `sonar-scanner${extension}`);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function runSonar({ token, root = ROOT, platform = process.platform, spawn = spawnSync, args = process.argv.slice(2), scanner: scannerOverride }) {
  if (!token) {
    process.stdout.write('SONAR_TOKEN is not set. Skipping Sonar scan.\n');
    return 0;
  }

  const scanner = scannerOverride || scannerPath(root, platform);
  if (!scanner) {
    process.stdout.write('sonar-scanner is not installed. Skipping Sonar scan.\nInstall it with: npm install --save-dev sonar-scanner\n');
    return 0;
  }

  const result = spawn(scanner, args, { cwd: root, encoding: 'utf8', shell: platform === 'win32', windowsHide: true });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  if (result.status === 0) {
    process.stdout.write(output);
    return 0;
  }
  if (AUTOMATIC_ANALYSIS_MESSAGES.some((message) => output.includes(message))) {
    process.stdout.write('Skipping local Sonar scan — analysis runs server-side (SonarCloud Automatic Analysis) on push.\n');
    return 0;
  }
  const failureMessage = result.error && result.error.message;
  process.stderr.write(output || `${failureMessage || 'sonar-scanner failed'}\n`);
  return result.status || 1;
}

if (require.main === module) process.exitCode = runSonar({ token: localSonarToken() });

module.exports = { localSonarToken, runSonar, scannerPath };
