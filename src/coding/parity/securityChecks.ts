/** Pure security checks for diffs and files: secrets, risky code patterns, dependency audit results and a merge gate. */
import { redactForSharing } from '../../utils/explainError';
import { boundText } from './util';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low';
export type FindingCategory = 'secret' | 'dangerous-code' | 'dependency';

export interface SecurityFinding {
  id: string;
  category: FindingCategory;
  severity: FindingSeverity;
  rule: string;
  path?: string;
  line?: number;
  message: string;
  excerpt?: string;
}

export interface SecurityScanResult {
  findings: SecurityFinding[];
  scannedFiles: number;
  truncated: boolean;
}

export interface DependencyAuditSummary {
  ok: boolean;
  total: number;
  critical: number;
  high: number;
  moderate: number;
  low: number;
  info: number;
  packages: Array<{ name: string; severity: FindingSeverity }>;
  error?: string;
}

export interface SecurityGateReport {
  passed: boolean;
  findings: SecurityFinding[];
  counts: Record<FindingSeverity, number>;
  blockedReasons: string[];
  summary: string;
  truncated?: boolean;
}

interface LineRule {
  rule: string;
  severity: FindingSeverity;
  pattern: RegExp;
  message: string;
  category: FindingCategory;
  needsChildProcess?: boolean;
}

const SECRET_RULES: readonly LineRule[] = [
  { rule: 'private-key', severity: 'critical', category: 'secret', pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/, message: 'A private key is present in the change.' },
  { rule: 'aws-access-key', severity: 'high', category: 'secret', pattern: /\bAKIA[0-9A-Z]{16}\b/, message: 'An AWS access key id is present.' },
  { rule: 'github-token', severity: 'high', category: 'secret', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/, message: 'A GitHub token is present.' },
  { rule: 'slack-token', severity: 'high', category: 'secret', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, message: 'A Slack token is present.' },
  { rule: 'provider-key', severity: 'high', category: 'secret', pattern: /\b(?:sk|sk-ant)-[A-Za-z0-9_-]{20,}\b/, message: 'An API provider key is present.' },
  { rule: 'google-api-key', severity: 'high', category: 'secret', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/, message: 'A Google API key is present.' },
  { rule: 'bearer-token', severity: 'high', category: 'secret', pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/, message: 'A bearer token is present.' },
];

const DANGEROUS_RULES: readonly LineRule[] = [
  { rule: 'eval', severity: 'high', category: 'dangerous-code', pattern: /\beval\s*\(/, message: 'Dynamic code evaluation can run untrusted input.' },
  { rule: 'new-function', severity: 'high', category: 'dangerous-code', pattern: /\bnew\s+Function\s*\(/, message: 'Building a function from text can run untrusted input.' },
  { rule: 'shell-true', severity: 'high', category: 'dangerous-code', pattern: /\bshell\s*:\s*true\b/, message: 'Spawning a process through a shell can allow command injection.' },
  { rule: 'child-process-exec', severity: 'high', category: 'dangerous-code', pattern: /\b(?:exec|execSync)\s*\(/, message: 'Shell execution through child_process needs safe argv and input checks.', needsChildProcess: true },
  { rule: 'insecure-tls', severity: 'high', category: 'dangerous-code', pattern: /rejectUnauthorized\s*:\s*false/, message: 'TLS certificate checking is disabled.' },
  { rule: 'insecure-tls-env', severity: 'high', category: 'dangerous-code', pattern: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/, message: 'TLS certificate checking is disabled by environment.' },
  { rule: 'hardcoded-credential', severity: 'high', category: 'dangerous-code', pattern: /\b[\w.]*(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"][^'"\s]{4,}['"]/i, message: 'A credential appears to be hardcoded.' },
  { rule: 'insecure-http', severity: 'medium', category: 'dangerous-code', pattern: /\b(?:fetch|axios\.(?:get|post|put|delete))\s*\(\s*['"]http:\/\//, message: 'A network request uses plain HTTP instead of HTTPS.' },
];

const MAX_FILE_CHARS = 200_000;
const MAX_FINDINGS = 200;
const MAX_LINE_CHARS = 240;

function isProbablyBinary(text: string): boolean {
  return text.includes('\u0000');
}

/** Masks secret patterns and hardcoded credential assignments before text is shown or shared. */
export function maskSecretsAndCredentials(text: string): string {
  let out = text;
  for (const rule of [...SECRET_RULES, ...DANGEROUS_RULES.filter((entry) => entry.rule === 'hardcoded-credential')]) {
    const flags = rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`;
    out = out.replace(new RegExp(rule.pattern.source, flags), '[redacted]');
  }
  return redactForSharing(out);
}

function excerptFor(line: string): string {
  return boundText(maskSecretsAndCredentials(line.trim()), MAX_LINE_CHARS).text;
}

function scanFile(file: { path: string; content: string }, context: { findings: SecurityFinding[]; truncated: boolean }): void {
  if (isProbablyBinary(file.content)) return;
  const clipped = file.content.length > MAX_FILE_CHARS;
  if (clipped) context.truncated = true;
  const text = clipped ? file.content.slice(0, MAX_FILE_CHARS) : file.content;
  const hasChildProcess = /\bchild_process\b/.test(text);
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length && context.findings.length < MAX_FINDINGS; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    for (const rule of [...SECRET_RULES, ...DANGEROUS_RULES]) {
      if (rule.needsChildProcess && !hasChildProcess) continue;
      if (!rule.pattern.test(line)) continue;
      context.findings.push({
        id: `${file.path}:${index + 1}:${rule.rule}`, category: rule.category, severity: rule.severity,
        rule: rule.rule, path: file.path, line: index + 1, message: rule.message,
        excerpt: excerptFor(line),
      });
      if (context.findings.length >= MAX_FINDINGS) { context.truncated = true; break; }
    }
  }
}

/** Scans text files for secrets and dangerous patterns. Findings never include the matched secret value. */
export function scanCodeChanges(files: ReadonlyArray<{ path: string; content: string }>): SecurityScanResult {
  const findings: SecurityFinding[] = [];
  const context = { findings, truncated: false };
  const seen = new Set<string>();
  let scannedFiles = 0;
  if (files.length > 200) context.truncated = true;
  for (const file of files.slice(0, 200)) {
    if (typeof file.path !== 'string' || typeof file.content !== 'string') continue;
    scannedFiles += 1;
    const before = findings.length;
    scanFile({ path: boundText(file.path, 240).text, content: file.content }, context);
    for (let i = before; i < findings.length; i += 1) {
      if (seen.has(findings[i].id)) { findings.splice(i, 1); i -= 1; } else seen.add(findings[i].id);
    }
    if (findings.length >= MAX_FINDINGS) { context.truncated = true; break; }
  }
  return { findings, scannedFiles, truncated: context.truncated };
}

function normalizeSeverity(value: unknown): FindingSeverity {
  const raw = String(value ?? '').toLowerCase();
  if (raw === 'critical') return 'critical';
  if (raw === 'high') return 'high';
  if (raw === 'moderate' || raw === 'medium') return 'medium';
  return 'low';
}

interface RawAuditEntry { name: string; severity: FindingSeverity }

function auditEntries(parsed: unknown): RawAuditEntry[] | null {
  if (Array.isArray(parsed)) {
    return parsed.filter((item) => item && typeof item === 'object').map((item, index) => {
      const entry = item as Record<string, unknown>;
      return { name: String(entry.name ?? entry.package ?? entry.id ?? `package-${index + 1}`).slice(0, 120), severity: normalizeSeverity(entry.severity) };
    });
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  const fromMap = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return Object.entries(value as Record<string, unknown>).map(([name, raw]) => {
      const entry = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
      return { name: String(entry.name ?? name).slice(0, 120), severity: normalizeSeverity(entry.severity) };
    });
  };
  return fromMap(obj.vulnerabilities) ?? fromMap(obj.advisories);
}

/** Reads npm audit (v1/v2) or simple list formats into bounded counts. Invalid input fails closed. */
export function parseDependencyAudit(input: string | unknown): DependencyAuditSummary {
  let parsed: unknown = input;
  if (typeof input === 'string') {
    if (!input.trim() || input.length > 2_000_000) return failedAudit('The dependency audit result is empty or too large.');
    try { parsed = JSON.parse(input); } catch { return failedAudit('The dependency audit result is not valid JSON.'); }
  }
  const entries = auditEntries(parsed);
  if (!entries) return failedAudit('The dependency audit result format is not supported.');
  const counts = { critical: 0, high: 0, moderate: 0, low: 0, info: 0 };
  for (const entry of entries) {
    if (entry.severity === 'critical') counts.critical += 1;
    else if (entry.severity === 'high') counts.high += 1;
    else if (entry.severity === 'medium') counts.moderate += 1;
    else counts.low += 1;
  }
  const packages = entries
    .filter((entry) => entry.severity === 'critical' || entry.severity === 'high')
    .slice(0, 100)
    .map((entry) => ({ name: entry.name, severity: entry.severity }));
  return { ok: true, total: entries.length, ...counts, packages };
}

function failedAudit(error: string): DependencyAuditSummary {
  return { ok: false, total: 0, critical: 0, high: 0, moderate: 0, low: 0, info: 0, packages: [], error };
}

export interface SecurityGateInput {
  files?: ReadonlyArray<{ path: string; content: string }>;
  diff?: string;
  dependencyAudit?: string | unknown;
  blockOn?: FindingSeverity[];
}

function countFindings(findings: SecurityFinding[]): Record<FindingSeverity, number> {
  const counts: Record<FindingSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

function scanGateInputs(input: SecurityGateInput): { findings: SecurityFinding[]; truncated: boolean } {
  const findings: SecurityFinding[] = [];
  let truncated = false;
  if (input.files?.length) {
    const scan = scanCodeChanges(input.files);
    findings.push(...scan.findings);
    truncated = truncated || scan.truncated;
  }
  if (input.diff) {
    const scan = scanCodeChanges([{ path: 'changes.diff', content: input.diff }]);
    findings.push(...scan.findings);
    truncated = truncated || scan.truncated;
  }
  return { findings, truncated };
}

interface DependencyGateResult { findings: SecurityFinding[]; blockedReasons: string[]; summary: string }

function auditGate(input: SecurityGateInput['dependencyAudit'], blockOn: FindingSeverity[]): DependencyGateResult | null {
  if (input === undefined) return null;
  const audit = parseDependencyAudit(input);
  if (!audit.ok) {
    return {
      findings: [{ id: 'dependency-audit:unreadable', category: 'dependency', severity: 'high', rule: 'audit-unreadable', message: 'The dependency audit result could not be read.' }],
      blockedReasons: [audit.error ?? 'The dependency audit result could not be read.'],
      summary: '',
    };
  }
  const findings = audit.packages.map((entry) => ({
    id: `dependency:${entry.name}:${entry.severity}`, category: 'dependency' as const, severity: entry.severity,
    rule: 'vulnerable-dependency', message: `Package ${entry.name} has a ${entry.severity} vulnerability.`,
  }));
  const blockedReasons: string[] = [];
  const blockedCounts: Array<[FindingSeverity, number, (count: number) => string]> = [
    ['critical', audit.critical, (count) => `${count} critical dependency vulnerability${count === 1 ? '' : 'ies'} found.`],
    ['high', audit.high, (count) => `${count} high dependency vulnerabilit${count === 1 ? 'y' : 'ies'} found.`],
    ['medium', audit.moderate, (count) => `${count} moderate dependency vulnerabilities found.`],
  ];
  for (const [severity, count, describe] of blockedCounts) {
    if (blockOn.includes(severity) && count > 0) blockedReasons.push(describe(count));
  }
  return {
    findings, blockedReasons,
    summary: `Dependency audit: ${audit.total} total, ${audit.critical} critical, ${audit.high} high, ${audit.moderate} moderate, ${audit.low} low.`,
  };
}

/** Merge-blocking gate: default blocks critical and high findings and any unreadable dependency audit. */
export function runSecurityGate(input: SecurityGateInput): SecurityGateReport {
  const blockOn: FindingSeverity[] = input.blockOn?.length ? input.blockOn : ['critical', 'high'];
  const scan = scanGateInputs(input);
  const findings = scan.findings;
  const audit = auditGate(input.dependencyAudit, blockOn);
  const blockedReasons = [...(scan.truncated ? ['The security scan was incomplete because some files or findings were not checked.'] : []), ...(audit?.blockedReasons ?? [])];
  if (audit) findings.push(...audit.findings);
  const blockingFindings = findings.filter((finding) => blockOn.includes(finding.severity));
  if (blockingFindings.length) {
    const high = findings.filter((finding) => finding.severity === 'critical' || finding.severity === 'high').length;
    blockedReasons.push(`${blockingFindings.length} blocking code finding${blockingFindings.length === 1 ? '' : 's'} (${high} high or critical).`);
  }
  const uniqueReasons = Array.from(new Set(blockedReasons));
  const counts = countFindings(findings);
  const passed = uniqueReasons.length === 0;
  const summary = [
    passed ? 'Security check passed.' : 'Security check blocked the merge.',
    `Findings: ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low.`,
    scan.truncated ? 'Scan was incomplete; widening the file limit or fixing findings is required.' : '',
    audit?.summary ?? '',
    uniqueReasons.length ? `Blocked: ${uniqueReasons.join(' ')}` : '',
  ].filter(Boolean).join(' ');
  return { passed, findings, counts, blockedReasons: uniqueReasons, summary: boundText(summary, 2000).text, truncated: scan.truncated };
}
