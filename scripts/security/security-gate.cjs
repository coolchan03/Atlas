#!/usr/bin/env node
'use strict';
/**
 * Dependency security release gate (audit F25).
 *
 * Reads fresh npm audit JSON reports and docs/security/security-exceptions.json. High and critical advisories fail
 * unless an exception matches the package, exact severity and environment (production or development), has a
 * rationale and owner, and has not expired. Moderate and low advisories are reported but do not block.
 *
 * Usage:
 *   node scripts/security/security-gate.cjs --audit <all-deps-audit.json> [--prod <omit-dev-audit.json>]
 *     [--exceptions docs/security/security-exceptions.json] [--as-of YYYY-MM-DD] [--json]
 *
 * When --prod is omitted every advisory is treated as production (stricter). Missing or invalid reports fail.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULT_EXCEPTIONS = path.join(ROOT, 'docs/security/security-exceptions.json');
const BLOCKING = new Set(['high', 'critical']);
const ENVIRONMENTS = new Set(['production', 'development', 'all']);
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function readJsonFile(file, label) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')), error: '' };
  } catch (error) {
    return { value: null, error: `${label} could not be read from ${file}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** End of the given UTC calendar day; NaN for a bad date. */
function dayEnd(value) {
  const match = DATE_ONLY.exec(String(value || ''));
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
}

function asOfEnd(value) {
  if (!value) return dayEnd(today());
  const end = dayEnd(value);
  return Number.isFinite(end) ? end : Number.NaN;
}

function validAudit(report) {
  return Boolean(report && typeof report === 'object' && report.vulnerabilities && typeof report.vulnerabilities === 'object' && !Array.isArray(report.vulnerabilities));
}

function severityList(report) {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
  for (const vuln of Object.values(report.vulnerabilities || {})) {
    if (vuln && typeof vuln.severity === 'string' && vuln.severity in counts) counts[vuln.severity] += 1;
  }
  return counts;
}

function packageNames(exception) {
  if (Array.isArray(exception.packages)) return exception.packages.filter((item) => typeof item === 'string' && item);
  return typeof exception.package === 'string' && exception.package ? [exception.package] : [];
}

function normalizeExceptions(raw) {
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.exceptions) ? raw.exceptions : null);
  if (!list) return { list: [], error: 'The exceptions file must be an array or an object with an exceptions array.' };
  return { list, error: '' };
}

/** Checks the shape of each exception once; returned errors are part of the gate result. */
function validateExceptions(list, asOf) {
  const errors = [];
  const seen = new Set();
  for (const [index, exception] of list.entries()) {
    const id = exception && exception.id ? exception.id : `exception[${index}]`;
    if (!exception || typeof exception !== 'object') { errors.push(`${id}: entry is not an object.`); continue; }
    const names = packageNames(exception);
    if (!names.length) errors.push(`${id}: package or packages is required.`);
    if (!BLOCKING.has(exception.severity)) errors.push(`${id}: severity must be high or critical.`);
    if (!ENVIRONMENTS.has(exception.environment)) errors.push(`${id}: environment must be production, development or all.`);
    if (typeof exception.rationale !== 'string' || exception.rationale.trim().length < 20) errors.push(`${id}: a clear rationale (20+ characters) is required.`);
    if (typeof exception.owner !== 'string' || !exception.owner.trim()) errors.push(`${id}: an owner is required.`);
    const expires = dayEnd(exception.expires);
    if (!Number.isFinite(expires)) errors.push(`${id}: expires must be a YYYY-MM-DD date.`);
    else if (expires < asOf) errors.push(`${id}: exception expired on ${exception.expires}.`);
    for (const name of names) {
      const key = `${name}|${exception.severity}|${exception.environment}`;
      if (seen.has(key)) errors.push(`${id}: duplicate exception for ${name} (${exception.severity}, ${exception.environment}).`);
      seen.add(key);
    }
  }
  return errors;
}

function exceptionMatches(exception, target) {
  if (!exception || exception.severity !== target.severity) return false;
  const names = packageNames(exception);
  if (!names.includes(target.package)) return false;
  return exception.environment === target.environment || exception.environment === 'all';
}

function environmentOf(name, prodAudit) {
  if (!prodAudit) return 'production';
  return prodAudit.vulnerabilities && prodAudit.vulnerabilities[name] ? 'production' : 'development';
}

function fixText(fixAvailable) {
  if (fixAvailable === true) return 'available via npm audit fix';
  if (fixAvailable === false) return 'no fix available';
  if (fixAvailable && typeof fixAvailable === 'object') return `available: ${fixAvailable.name}@${fixAvailable.version}${fixAvailable.isSemVerMajor ? ' (major)' : ''}`;
  return 'unknown';
}

/** Evaluates the gate on parsed reports and exceptions. Pure; tests pass fixtures and an as-of date. */
function evaluateGate(input) {
  const errors = [];
  const warnings = [];
  const allowed = [];
  const blocking = [];
  const asOf = asOfEnd(input.asOf);
  if (!Number.isFinite(asOf)) return { ok: false, errors: ['--as-of must be a YYYY-MM-DD date.'], warnings, summary: { counts: {}, blocking: 0, excepted: 0 } };
  if (!validAudit(input.audit)) errors.push('The all-dependencies audit report is missing a vulnerabilities object. Run: npm audit --json');
  if (input.prodAudit !== undefined && input.prodAudit !== null && !validAudit(input.prodAudit)) errors.push('The production audit report is missing a vulnerabilities object. Run: npm audit --json --omit=dev');
  const normalized = normalizeExceptions(input.exceptions);
  if (normalized.error) errors.push(normalized.error);
  const exceptions = normalized.list;
  errors.push(...validateExceptions(exceptions, asOf));
  if (errors.length) return { ok: false, errors, warnings, summary: { counts: {}, blocking: 0, excepted: 0 } };

  const prod = input.prodAudit && validAudit(input.prodAudit) ? input.prodAudit : null;
  const counts = severityList(input.audit);
  const used = new Set();
  for (const [name, vuln] of Object.entries(input.audit.vulnerabilities)) {
    if (!vuln || !BLOCKING.has(vuln.severity)) continue;
    const environment = environmentOf(name, prod);
    const matchIndex = exceptions.findIndex((exception) => exceptionMatches(exception, { package: name, environment, severity: vuln.severity }));
    if (matchIndex >= 0) {
      used.add(matchIndex);
      allowed.push({ package: name, severity: vuln.severity, environment, exception: exceptions[matchIndex].id || '(no id)' });
      continue;
    }
    blocking.push({ package: name, severity: vuln.severity, environment, fix: fixText(vuln.fixAvailable) });
    errors.push(`Unexplained ${vuln.severity} ${environment} advisory: ${name} (${fixText(vuln.fixAvailable)}). Add a justified, time-limited exception only after review.`);
  }
  for (const [index, exception] of exceptions.entries()) {
    const exceptionId = exception.id || `exception[${index}]`;
    if (!used.has(index)) warnings.push(`Exception ${exceptionId} matches no current ${exception.severity} ${exception.environment} advisory; remove it when the risk is gone.`);
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    allowed,
    blocking,
    summary: {
      counts,
      productionCounts: prod ? severityList(prod) : severityList(input.audit),
      blocking: blocking.length,
      excepted: allowed.length,
      exceptions: exceptions.length,
      asOf: today(new Date(asOf)),
    },
  };
}

function reportLines(result) {
  const lines = [];
  const s = result.summary;
  const counts = s.counts || {};
  lines.push(`Security gate ${result.ok ? 'passed' : 'blocked'} (as of ${s.asOf || 'unknown'}): ${counts.critical || 0} critical, ${counts.high || 0} high, ${counts.moderate || 0} moderate, ${counts.low || 0} low across all dependencies.`);
  if (result.ok) lines.push(`High/critical advisories: ${s.excepted || 0} documented exception(s), ${s.blocking || 0} unexplained. Moderate and low advisories do not block.`);
  for (const item of result.allowed || []) lines.push(`  ALLOWED ${item.severity} ${item.environment}: ${item.package} -> ${item.exception}`);
  for (const item of result.blocking || []) lines.push(`  BLOCKED ${item.severity} ${item.environment}: ${item.package} (${item.fix})`);
  return lines;
}

function parseArgs(argv) {
  const args = { audit: '', prod: '', exceptions: DEFAULT_EXCEPTIONS, asOf: '', json: false };
  const map = { '--audit': 'audit', '--prod': 'prod', '--exceptions': 'exceptions', '--as-of': 'asOf' };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--json') { args.json = true; continue; }
    const eq = key.indexOf('=');
    const name = eq > 0 ? key.slice(0, eq) : key;
    const field = map[name];
    if (!field) continue;
    const value = eq > 0 ? key.slice(eq + 1) : (argv[++i] || '');
    args[field] = field === 'exceptions' ? path.resolve(value) : (field === 'asOf' ? value : path.resolve(value || ''));
  }
  if (!args.audit) {
    const failure = { ok: false, errors: ['--audit <all-deps-audit.json> is required.'], warnings: [], summary: { counts: {}, blocking: 0, excepted: 0 } };
    return { args, failure };
  }
  return { args, failure: null };
}

function main(argv) {
  const { args, failure } = parseArgs(argv);
  let result;
  if (failure) {
    result = failure;
  } else {
    const audit = readJsonFile(args.audit, 'all-dependencies audit report');
    const prodRead = args.prod ? readJsonFile(args.prod, 'production audit report') : { value: null, error: '' };
    const exceptionsRead = readJsonFile(args.exceptions, 'exceptions file');
    const inputErrors = [audit.error, prodRead.error, exceptionsRead.error].filter(Boolean);
    if (inputErrors.length) {
      result = { ok: false, errors: inputErrors, warnings: [], summary: { counts: {}, blocking: 0, excepted: 0 } };
    } else {
      result = evaluateGate({ audit: audit.value, prodAudit: args.prod ? prodRead.value : undefined, exceptions: exceptionsRead.value, asOf: args.asOf });
    }
  }
  for (const warning of result.warnings || []) console.error(`WARNING: ${warning}`);
  for (const error of result.errors || []) console.error(`ERROR: ${error}`);
  if (args.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else process.stdout.write(`${reportLines(result).join('\n')}\n`);
  if (!result.ok) process.exit(1);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { asOfEnd, dayEnd, environmentOf, evaluateGate, exceptionMatches, parseArgs, reportLines, severityList, validateExceptions };
