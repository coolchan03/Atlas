/** Dependency security gate (audit F25): documented exceptions, environment split, expiry and committed evidence. */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const repoRoot = path.join(__dirname, '../../..');
const gatePath = path.join(repoRoot, 'scripts/security/security-gate.cjs');
const { evaluateGate, dayEnd, reportLines, validateExceptions } = require('../../../scripts/security/security-gate.cjs');

type Vuln = Record<string, unknown>;
const vuln = (severity: string, extra: Vuln = {}): Vuln => ({
  name: 'pkg', severity, via: [], effects: [], range: '*', nodes: ['node_modules/pkg'], fixAvailable: false, ...extra,
});
const audit = (vulnerabilities: Record<string, Vuln>) => ({
  auditReportVersion: 2, vulnerabilities, metadata: { vulnerabilities: {}, dependencies: {} },
});
const exception = (over: Vuln = {}): Vuln => ({
  id: 'ex-1', packages: ['alpha'], severity: 'high', environment: 'production',
  rationale: 'No fixed release exists for this lockfile yet; reviewed with a bounded mitigation.', owner: 'maintainers',
  expires: '2027-03-31', ...over,
});

describe('dependency security gate (F25)', () => {
  it('passes documented production and development exceptions and classifies by the production report', () => {
    const all = audit({ alpha: vuln('high'), beta: vuln('high'), gamma: vuln('moderate') });
    const prod = audit({ alpha: vuln('high'), gamma: vuln('moderate') });
    const exceptions = { exceptions: [exception(), exception({ id: 'ex-2', packages: ['beta'], environment: 'development' })] };
    const result = evaluateGate({ audit: all, prodAudit: prod, exceptions, asOf: '2026-12-25' });
    expect(result.ok).toBe(true);
    expect(result.allowed).toEqual([
      { package: 'alpha', severity: 'high', environment: 'production', exception: 'ex-1' },
      { package: 'beta', severity: 'high', environment: 'development', exception: 'ex-2' },
    ]);
    expect(result.summary).toMatchObject({ blocking: 0, excepted: 2, exceptions: 2 });
    expect(result.summary.counts).toEqual({ info: 0, low: 0, moderate: 1, high: 2, critical: 0 });
    expect(reportLines(result).join('\n')).toContain('Security gate passed');
  });

  it('fails unexplained high and critical advisories and never lets a high exception explain a critical', () => {
    const all = audit({ alpha: vuln('high'), gamma: vuln('critical') });
    const result = evaluateGate({ audit: all, prodAudit: all, exceptions: { exceptions: [exception({ packages: ['alpha', 'gamma'] })] }, asOf: '2026-12-25' });
    expect(result.ok).toBe(false);
    expect(result.blocking.map((item: { package: string }) => item.package)).toEqual(['gamma']);
    expect(result.errors.join(' ')).toContain('Unexplained critical production advisory: gamma');
    expect(result.errors.join(' ')).not.toContain('http');

    const allowedCritical = evaluateGate({
      audit: all, prodAudit: all,
      exceptions: { exceptions: [exception({ packages: ['alpha'] }), exception({ id: 'crit', packages: ['gamma'], severity: 'critical', environment: 'production' })] },
      asOf: '2026-12-25',
    });
    expect(allowedCritical.ok).toBe(true);
  });

  it('does not apply a production exception to a development-only advisory and uses strict production classification without --prod', () => {
    const all = audit({ alpha: vuln('high'), beta: vuln('high') });
    const prod = audit({ alpha: vuln('high') });
    const wrongEnv = evaluateGate({ audit: all, prodAudit: prod, exceptions: { exceptions: [exception({ packages: ['alpha', 'beta'] })] }, asOf: '2026-12-25' });
    expect(wrongEnv.ok).toBe(false);
    expect(wrongEnv.errors.join(' ')).toContain('Unexplained high development advisory: beta');

    const strict = evaluateGate({ audit: all, exceptions: { exceptions: [exception({ packages: ['alpha'] })] }, asOf: '2026-12-25' });
    expect(strict.ok).toBe(false);
    expect(strict.errors.join(' ')).toContain('Unexplained high production advisory: beta');
  });

  it('rejects expired exceptions on the day after expiry but accepts them through the expiry date', () => {
    const all = audit({ alpha: vuln('high') });
    const expired = evaluateGate({ audit: all, prodAudit: all, exceptions: { exceptions: [exception({ expires: '2026-12-24' })] }, asOf: '2026-12-25' });
    expect(expired.ok).toBe(false);
    expect(expired.errors.join(' ')).toContain('exception expired on 2026-12-24');
    const lastDay = evaluateGate({ audit: all, prodAudit: all, exceptions: { exceptions: [exception({ expires: '2026-12-25' })] }, asOf: '2026-12-25' });
    expect(lastDay.ok).toBe(true);
    expect(dayEnd('2026-12-25')).toBe(Date.UTC(2026, 11, 25, 23, 59, 59, 999));
    expect(Number.isNaN(dayEnd('25-12-2026'))).toBe(true);
  });

  it('requires rationale, owner, valid dates and unique package/severity/environment entries', () => {
    const list = [
      exception({ id: 'short', rationale: 'too short' }),
      exception({ id: 'no-owner', owner: '' }),
      exception({ id: 'bad-date', expires: 'soon' }),
      exception({ id: 'dup' }),
      exception({ id: 'dup2' }),
      exception({ id: 'bad-sev', severity: 'moderate' }),
    ];
    const errors = validateExceptions(list, dayEnd('2026-12-25')).join('\n');
    expect(errors).toContain('short: a clear rationale');
    expect(errors).toContain('no-owner: an owner is required');
    expect(errors).toContain('bad-date: expires must be a YYYY-MM-DD date');
    expect(errors).toContain('dup2: duplicate exception');
    expect(errors).toContain('bad-sev: severity must be high or critical');
  });

  it('warns about stale exceptions and fails closed on missing or damaged audit reports', () => {
    const all = audit({ alpha: vuln('high') });
    const stale = evaluateGate({ audit: all, prodAudit: all, exceptions: { exceptions: [exception(), exception({ id: 'old', packages: ['gone'] })] }, asOf: '2026-12-25' });
    expect(stale.ok).toBe(true);
    expect(stale.warnings.join(' ')).toContain('Exception old matches no current high production advisory');

    const bad = evaluateGate({ audit: { nope: true }, exceptions: { exceptions: [] }, asOf: '2026-12-25' });
    expect(bad.ok).toBe(false);
    expect(bad.errors.join(' ')).toContain('missing a vulnerabilities object');
    const noExceptions = evaluateGate({ audit: all, prodAudit: all, exceptions: [], asOf: '2026-12-25' });
    expect(noExceptions.ok).toBe(false);
    const badDate = evaluateGate({ audit: all, prodAudit: all, exceptions: { exceptions: [exception()] }, asOf: '12/25/2026' });
    expect(badDate.ok).toBe(false);
    expect(badDate.errors.join(' ')).toContain('--as-of');
  });

  it('runs from the command line with exit 0 for excepted highs and exit 1 for unexplained ones', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-security-gate-'));
    const write = (name: string, value: unknown) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, JSON.stringify(value));
      return file;
    };
    try {
      const all = write('all.json', audit({ alpha: vuln('high'), beta: vuln('moderate') }));
      const prod = write('prod.json', audit({ alpha: vuln('high'), beta: vuln('moderate') }));
      const okExceptions = write('ok.json', { exceptions: [exception()] });
      const ok = spawnSync(process.execPath, [gatePath, '--audit', all, '--prod', prod, '--exceptions', okExceptions, '--as-of', '2026-12-25'], { encoding: 'utf8' });
      expect(ok.status).toBe(0);
      expect(ok.stdout).toContain('Security gate passed');
      expect(ok.stdout).toContain('ALLOWED high production: alpha -> ex-1');

      const missing = spawnSync(process.execPath, [gatePath, '--audit', all, '--prod', prod, '--exceptions', write('empty.json', { exceptions: [] }), '--as-of', '2026-12-25'], { encoding: 'utf8' });
      expect(missing.status).toBe(1);
      expect(missing.stderr).toContain('ERROR: Unexplained high production advisory: alpha');
      const noArgs = spawnSync(process.execPath, [gatePath], { encoding: 'utf8' });
      expect(noArgs.status).toBe(1);
      const badFile = spawnSync(process.execPath, [gatePath, '--audit', path.join(dir, 'absent.json')], { encoding: 'utf8' });
      expect(badFile.status).toBe(1);
      expect(badFile.stderr).toContain('could not be read');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('covers the committed audit reports with the committed, unexpired exceptions', () => {
    const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
    const all = read('docs/security/npm-audit-all.json');
    const prod = read('docs/security/npm-audit-production.json');
    const exceptions = read('docs/security/security-exceptions.json');
    const result = evaluateGate({ audit: all, prodAudit: prod, exceptions });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.summary.counts).toEqual({ info: 0, low: 0, moderate: 16, high: 5, critical: 0 });
    expect(result.summary.productionCounts).toEqual({ info: 0, low: 0, moderate: 7, high: 2, critical: 0 });
    const highPackages = (report: { vulnerabilities: Record<string, { severity: string }> }) =>
      Object.keys(report.vulnerabilities).filter((name) => ['high', 'critical'].includes(report.vulnerabilities[name].severity)).sort();
    const productionExceptions = exceptions.exceptions.filter((item: { environment: string }) => item.environment === 'production').flatMap((item: { packages: string[] }) => item.packages).sort();
    expect(productionExceptions).toEqual(highPackages(prod));
    const allExceptions = exceptions.exceptions.flatMap((item: { packages: string[] }) => item.packages).sort();
    expect(allExceptions).toEqual(highPackages(all));
    for (const item of exceptions.exceptions) {
      expect(Date.parse(item.expires)).toBeGreaterThan(Date.now());
      expect(item.rationale.length).toBeGreaterThanOrEqual(20);
      expect(item.owner.length).toBeGreaterThan(0);
    }
    const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/atlas-core-audit.yml'), 'utf8');
    expect(workflow).toContain('scripts/security/security-gate.cjs');
    expect(workflow).toContain('atlas-security-reports');
  });
});
