/**
 * Privacy-first support reports (audit E11 / H25).
 *
 * A report holds only what is needed to reproduce a failure: a stable error ID, the stage and task kind, the app
 * build, the device and model in use, sanitized stage lines, and the sanitized error text. Chat text, documents,
 * file paths, emails, credentials and long numbers never enter it. Building and previewing are local; exporting
 * (sharing) requires the person to turn diagnostics on first. The local journal is capped and never synced or backed up.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from 'js-sha256';
import { explainError, redactForSharing } from '../../utils/explainError';

export const SUPPORT_CONSENT_KEY = 'atlas-diagnostics-consent';
export const SUPPORT_JOURNAL_KEY = 'atlas-support-journal';
export const SUPPORT_JOURNAL_LIMIT = 40;
export const SUPPORT_ERROR_PREFIX = 'ATL';
export const SUPPORT_CONSENT_TEXT = 'Support reports are off. Turn on diagnostics sharing in Settings before exporting a report.';
const MAX_MESSAGE_CHARS = 500;
const MAX_LINE_CHARS = 200;
const MAX_STAGE_LINES = 12;

export interface SupportContext {
  appVersion: string;
  build?: string;
  platform: string;
  osVersion?: string;
  deviceModel?: string;
  model?: string | null;
  backend?: string | null;
  stage?: string;
  taskKind?: string;
  /** Phase names from the latest run, oldest first, for example ["planning", "tool:web_search"]. */
  recentStages?: string[];
}

export interface SupportReportInput {
  error: unknown;
  what: string;
  context: SupportContext;
  /** Recent tool or task activity lines. They are sanitized and shortened; do not pass chat text. */
  recentActivity?: string[];
  at?: number;
}

export interface SupportReport {
  /** Stable ID for this kind of error, for example ATL-1A2B3C4D. */
  id: string;
  at: number;
  what: string;
  kind: string;
  cause?: string;
  next: string;
  message: string;
  stages: string[];
  activity: string[];
  context: SupportContext;
  /** The full text shown in the local preview and exported only after consent. */
  text: string;
}

/** Sanitized journal entry: enough to find what failed, with nothing tied to a person or a private file. */
export interface SupportJournalEntry {
  id: string;
  at: number;
  what: string;
  kind: string;
  message: string;
  stage?: string;
  platform: string;
  appVersion: string;
  model?: string | null;
  backend?: string | null;
}

/** Reads the secret values stored on this device, so even a key without a usual shape is masked on export. */
async function storedSecrets(): Promise<string[]> {
  try {
    const mod = require('../../secrets/knownSecrets') as { knownSecretValues?: () => Promise<string[]> };
    const values = await mod.knownSecretValues?.();
    return Array.isArray(values) ? values.filter((value) => typeof value === 'string' && value.length >= 4) : [];
  } catch {
    return [];
  }
}

async function maskStoredSecrets(text: string): Promise<string> {
  const secrets = await storedSecrets();
  return secrets.length ? redactForSharing(text, secrets) : text;
}

/** Masks credentials, emails, paths, coordinates and phone-length numbers, then shortens to one line. */
export function sanitizeSupportText(text: unknown, maxChars = MAX_MESSAGE_CHARS, secrets: string[] = []): string {
  const raw = typeof text === 'string' ? text : String((text as { message?: unknown })?.message ?? text ?? '');
  const clean = redactForSharing(raw, secrets).replace(/\s+/g, ' ').trim();
  return clean.length > maxChars ? `${clean.slice(0, maxChars - 1)}…` : clean;
}

const errorName = (error: unknown): string => (
  error && typeof error === 'object' && 'name' in error && typeof (error as { name?: unknown }).name === 'string'
    ? (error as { name: string }).name
    : 'Error'
);

/**
 * A short, stable ID for an error type. Numbers, addresses, paths and emails are replaced before hashing, so two
 * failures of the same kind get the same ID even when the values differ, and support can search logs by it.
 */
export function errorId(error: unknown): string {
  const message = String((error as { message?: unknown })?.message ?? error ?? '');
  const pattern = message.toLowerCase()
    .replace(/https?:\/\/\S+/g, '[url]')
    .replace(/[a-z]:\\\S+|\/\S+/g, '[path]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\d+/g, '[n]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
  return `${SUPPORT_ERROR_PREFIX}-${sha256(`${errorName(error)}:${pattern}`).slice(0, 8).toUpperCase()}`;
}

const cleanContext = (context: SupportContext): SupportContext => {
  const out: SupportContext = {
    appVersion: sanitizeSupportText(context.appVersion, 60),
    platform: sanitizeSupportText(context.platform, 40),
  };
  if (context.build) out.build = sanitizeSupportText(context.build, 40);
  if (context.osVersion) out.osVersion = sanitizeSupportText(context.osVersion, 80);
  if (context.deviceModel) out.deviceModel = sanitizeSupportText(context.deviceModel, 80);
  if (context.model !== undefined && context.model !== null) out.model = sanitizeSupportText(context.model, 120);
  if (context.backend) out.backend = sanitizeSupportText(context.backend, 80);
  if (context.stage) out.stage = sanitizeSupportText(context.stage, 80);
  if (context.taskKind) out.taskKind = sanitizeSupportText(context.taskKind, 80);
  if (context.recentStages?.length) {
    out.recentStages = context.recentStages.slice(-MAX_STAGE_LINES).map((line) => sanitizeSupportText(line, MAX_LINE_CHARS));
  }
  return out;
};

function explanationText(explanation: { what: string; cause?: string; next: string }): string[] {
  const lines = [`What failed: ${sanitizeSupportText(explanation.what, 120)}`];
  if (explanation.cause) lines.push(`Likely cause: ${sanitizeSupportText(explanation.cause, 200)}`);
  lines.push(`Next step: ${sanitizeSupportText(explanation.next, 240)}`);
  return lines;
}

function formatReport(report: Omit<SupportReport, 'text'>): string {
  const { context } = report;
  const lines = [
    `Atlantis support report ${report.id}`,
    `When: ${new Date(report.at).toISOString()}`,
    ...explanationText(report),
    `Error: ${report.message || 'no error message'}`,
    `Category: ${report.kind}`,
    `App: ${context.appVersion}${context.build ? ` (build ${context.build})` : ''}`,
    `Device: ${[context.platform, context.osVersion, context.deviceModel].filter(Boolean).join(', ')}`,
  ];
  if (context.model || context.backend) lines.push(`Model: ${context.model ?? 'none selected'}${context.backend ? ` on ${context.backend}` : ''}`);
  if (context.stage || context.taskKind) lines.push(`Stage: ${[context.taskKind, context.stage].filter(Boolean).join(' / ')}`);
  if (report.stages.length) lines.push(`Phases: ${report.stages.join(' -> ')}`);
  if (report.activity.length) lines.push('Recent activity:', ...report.activity.map((line) => `  ${line}`));
  lines.push('Privacy: no chat text, documents, file paths, emails or credentials are included.');
  return lines.join('\n');
}

/** Builds a report from one failure. Pure apart from reading known secret values, so it is tested directly. */
export function buildSupportReport(input: SupportReportInput): SupportReport {
  const at = input.at ?? Date.now();
  const explanation = explainError(input.error, input.what);
  const context = cleanContext(input.context);
  const recentActivity = (input.recentActivity ?? []).slice(-MAX_STAGE_LINES)
    .map((line) => sanitizeSupportText(line, MAX_LINE_CHARS)).filter(Boolean);
  const base: Omit<SupportReport, 'text'> = {
    id: errorId(input.error),
    at,
    what: sanitizeSupportText(explanation.what, 120),
    kind: explanation.kind,
    ...(explanation.cause ? { cause: sanitizeSupportText(explanation.cause, 200) } : {}),
    next: sanitizeSupportText(explanation.next, 240),
    message: sanitizeSupportText(input.error, MAX_MESSAGE_CHARS),
    stages: context.recentStages ?? [],
    activity: recentActivity,
    context,
  };
  return { ...base, text: formatReport(base) };
}

/** The local preview: shown before anything is shared, and never trimmed of the error ID. */
export const supportReportPreview = (report: SupportReport): string => report.text;

/** Diagnostics sharing is off until the person turns it on. */
export async function getDiagnosticsConsent(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(SUPPORT_CONSENT_KEY)) === 'yes'; } catch { return false; }
}

export async function setDiagnosticsConsent(allow: boolean): Promise<void> {
  if (allow) await AsyncStorage.setItem(SUPPORT_CONSENT_KEY, 'yes');
  else await AsyncStorage.removeItem(SUPPORT_CONSENT_KEY);
}

/**
 * Returns the report text for export or sharing. Without the person's explicit consent (passed here or saved
 * earlier through setDiagnosticsConsent) this fails and shares nothing.
 */
export async function exportSupportReport(report: SupportReport, options: { consent?: boolean } = {}): Promise<string> {
  const allowed = options.consent ?? (await getDiagnosticsConsent());
  if (!allowed) throw new Error(SUPPORT_CONSENT_TEXT);
  return maskStoredSecrets(supportReportPreview(report));
}

const journalEntry = (report: SupportReport): SupportJournalEntry => ({
  id: report.id,
  at: report.at,
  what: report.what,
  kind: report.kind,
  message: report.message,
  ...(report.context.stage ? { stage: report.context.stage } : {}),
  platform: report.context.platform,
  appVersion: report.context.appVersion,
  ...(report.context.model !== undefined ? { model: report.context.model ?? null } : {}),
  ...(report.context.backend ? { backend: report.context.backend } : {}),
});

/** Keeps the newest journal entries up to the cap. Never throws, so diagnostics cannot break a task. */
export function pushSupportJournal(list: SupportJournalEntry[], entry: SupportJournalEntry): SupportJournalEntry[] {
  return [entry, ...list].slice(0, SUPPORT_JOURNAL_LIMIT);
}

/** Records one sanitized failure locally and returns the full report for preview. Nothing leaves the device. */
export async function recordSupportError(input: SupportReportInput): Promise<SupportReport> {
  const report = buildSupportReport(input);
  report.text = await maskStoredSecrets(report.text);
  try {
    // A damaged journal is replaced by a fresh one; it must not stop this failure from being recorded.
    let list: SupportJournalEntry[] = [];
    try {
      const saved = await AsyncStorage.getItem(SUPPORT_JOURNAL_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      list = Array.isArray(parsed) ? (parsed as SupportJournalEntry[]).filter((e) => e && typeof e.id === 'string') : [];
    } catch {
      list = [];
    }
    await AsyncStorage.setItem(SUPPORT_JOURNAL_KEY, JSON.stringify(pushSupportJournal(list, journalEntry(report))));
  } catch {
    // A full journal must not stop the task that failed.
  }
  return report;
}

/** The sanitized local journal, newest first. */
export async function recentSupportErrors(): Promise<SupportJournalEntry[]> {
  try {
    const saved = await AsyncStorage.getItem(SUPPORT_JOURNAL_KEY);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? (parsed as SupportJournalEntry[]).slice(0, SUPPORT_JOURNAL_LIMIT) : [];
  } catch {
    return [];
  }
}

export async function clearSupportErrors(): Promise<void> {
  await AsyncStorage.removeItem(SUPPORT_JOURNAL_KEY).catch(() => undefined);
}
