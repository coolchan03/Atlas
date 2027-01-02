/** Security checks: secret and risky-pattern scanning, dependency audit parsing and the merge-blocking gate. */
import {
  parseDependencyAudit, runSecurityGate, scanCodeChanges,
} from '../../../src/coding/parity/securityChecks';

const AWS = 'AKIAIOSFODNN7EXAMPLE';
const GITHUB = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
const SLACK = 'xoxb-1234567890-abcdefghij';
const PROVIDER = 'sk-proj-abcdefghijklmnopqrstuvwx';

it('finds secrets in files without returning the secret value', () => {
  const files = [
    { path: 'keys.txt', content: `-----BEGIN PRIVATE KEY-----\nabc\n${AWS}\n${GITHUB}\n${SLACK}\n${PROVIDER}\nAuthorization: Bearer abcdefghijklmnopqrstuvwxyz012345\n` },
  ];
  const result = scanCodeChanges(files);
  expect(result.findings.map((finding) => finding.rule)).toEqual(expect.arrayContaining([
    'private-key', 'aws-access-key', 'github-token', 'slack-token', 'provider-key', 'bearer-token',
  ]));
  expect(result.findings.every((finding) => finding.category === 'secret')).toBe(true);
  expect(result.findings.every((finding) => finding.severity === 'critical' || finding.severity === 'high')).toBe(true);
  const dumped = JSON.stringify(result);
  for (const secret of [AWS, GITHUB, SLACK, PROVIDER, 'abcdefghijklmnopqrstuvwxyz012345']) {
    expect(dumped).not.toContain(secret);
  }
  expect(dumped).toContain('[redacted]');
});

it('finds dangerous code patterns and skips binaries', () => {
  const content = [
    'eval(userInput);',
    'const fn = new Function(body);',
    'spawn(cmd, { shell: true });',
    "const { exec } = require('child_process');",
    'exec(userInput);',
    'const agent = new https.Agent({ rejectUnauthorized: false });',
    "process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';",
    "const password = 'hunter2-secret';",
    "fetch('http://example.com/data');",
  ].join('\n');
  const result = scanCodeChanges([{ path: 'src/a.js', content }, { path: 'image.png', content: 'abc\u0000def' }]);
  expect(result.scannedFiles).toBe(2);
  expect(result.findings.map((finding) => finding.rule)).toEqual(expect.arrayContaining([
    'eval', 'new-function', 'shell-true', 'child-process-exec', 'insecure-tls', 'insecure-tls-env', 'hardcoded-credential', 'insecure-http',
  ]));
  expect(result.findings.filter((finding) => finding.severity === 'high').length).toBeGreaterThanOrEqual(6);
  expect(JSON.stringify(result)).not.toContain('hunter2-secret');
  const noChildProcess = scanCodeChanges([{ path: 'regex.js', content: 'const m = /x/.exec(text);' }]);
  expect(noChildProcess.findings.some((finding) => finding.rule === 'child-process-exec')).toBe(false);
  const binary = scanCodeChanges([{ path: 'image.png', content: `${AWS}\u0000` }]);
  expect(binary.findings).toEqual([]);
});

it('bounds findings, deduplicates repeated files and clips very large files', () => {
  const lines = Array.from({ length: 300 }, (_, i) => `const password = 'secret-${i}';`).join('\n');
  const big = scanCodeChanges([{ path: 'big.js', content: lines }]);
  expect(big.findings.length).toBeLessThanOrEqual(200);
  expect(big.truncated).toBe(true);
  const same = scanCodeChanges([{ path: 'a.js', content: 'eval(x);' }, { path: 'a.js', content: 'eval(x);' }]);
  expect(same.findings).toHaveLength(1);
  const huge = scanCodeChanges([{ path: 'huge.txt', content: `${'a'.repeat(200_005)}\n${AWS}` }]);
  expect(huge.truncated).toBe(true);
  expect(huge.findings).toEqual([]);
});

it('parses npm audit v1/v2, list results and fails closed on unreadable audits', () => {
  const v2 = JSON.stringify({
    auditReportVersion: 2,
    vulnerabilities: {
      lodash: { name: 'lodash', severity: 'high' },
      minimist: { name: 'minimist', severity: 'critical' },
      foo: { name: 'foo', severity: 'moderate' },
      bar: { name: 'bar', severity: 'low' },
    },
  });
  expect(parseDependencyAudit(v2)).toMatchObject({ ok: true, total: 4, critical: 1, high: 1, moderate: 1, low: 1, info: 0 });
  expect(parseDependencyAudit(v2).packages.map((item) => item.name)).toEqual(expect.arrayContaining(['lodash', 'minimist']));
  expect(parseDependencyAudit({ advisories: { 1: { severity: 'high' }, 2: { severity: 'medium' } } })).toMatchObject({ ok: true, total: 2, high: 1, moderate: 1 });
  expect(parseDependencyAudit([{ package: 'x', severity: 'critical' }, { package: 'y', severity: 'info' }])).toMatchObject({ ok: true, total: 2, critical: 1, low: 1 });
  expect(parseDependencyAudit('not json')).toMatchObject({ ok: false, error: expect.stringContaining('not valid JSON') });
  expect(parseDependencyAudit('')).toMatchObject({ ok: false });
  expect(parseDependencyAudit({ unexpected: true })).toMatchObject({ ok: false });
  expect(parseDependencyAudit('x'.repeat(2_000_001))).toMatchObject({ ok: false, error: expect.stringContaining('too large') });
});

it('gates merges on high/critical findings and dependency results, with configurable thresholds', () => {
  const clean = runSecurityGate({ files: [{ path: 'a.ts', content: 'export const x = 1;' }] });
  expect(clean.passed).toBe(true);
  expect(clean.blockedReasons).toEqual([]);
  expect(clean.summary).toContain('Security check passed');

  const medium = runSecurityGate({ files: [{ path: 'a.ts', content: "fetch('http://example.com');" }] });
  expect(medium.passed).toBe(true);
  expect(medium.counts.medium).toBe(1);
  expect(runSecurityGate({ files: [{ path: 'a.ts', content: "fetch('http://example.com');" }], blockOn: ['medium'] }).passed).toBe(false);

  const secret = runSecurityGate({ diff: `+const k = "${AWS}";` });
  expect(secret.passed).toBe(false);
  expect(secret.counts.high).toBe(1);
  expect(secret.blockedReasons.join(' ')).toContain('blocking code finding');
  expect(JSON.stringify(secret)).not.toContain(AWS);

  const vulnerable = runSecurityGate({ dependencyAudit: JSON.stringify({ vulnerabilities: { pkg: { severity: 'high' } } }) });
  expect(vulnerable.passed).toBe(false);
  expect(vulnerable.blockedReasons.join(' ')).toContain('high dependency vulnerability');
  expect(vulnerable.findings.some((finding) => finding.category === 'dependency')).toBe(true);

  const unreadable = runSecurityGate({ dependencyAudit: 'oops' });
  expect(unreadable.passed).toBe(false);
  expect(unreadable.blockedReasons.join(' ')).toContain('not valid JSON');
  const criticalOnly = runSecurityGate({ files: [{ path: 'a.ts', content: `const k = "${AWS}";` }], blockOn: ['critical'] });
  expect(criticalOnly.passed).toBe(true);
});

it('fails closed when the file limit truncates the scan', () => {
  const files = Array.from({ length: 201 }, (_, index) => ({
    path: `src/f${index}.ts`,
    content: index === 200 ? `const key = "${AWS}";` : 'export const safe = true;',
  }));
  const scan = scanCodeChanges(files);
  expect(scan.scannedFiles).toBe(200);
  expect(scan.truncated).toBe(true);
  expect(scan.findings).toEqual([]);
  const gate = runSecurityGate({ files });
  expect(gate.passed).toBe(false);
  expect(gate.truncated).toBe(true);
  expect(gate.blockedReasons.join(' ')).toContain('incomplete');
  expect(gate.summary).toContain('blocked the merge');
});
