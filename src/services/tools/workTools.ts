/**
 * Runs the accounting, research and coding helper tools. Each branch hands the arguments to a pure module and
 * formats its answer as plain text for the model. Nothing here reads files, the network or the stores.
 */
import { parseReceipt } from '../../accounting/receiptParse';
import { checkExpense } from '../../accounting/expensePolicy';
import { contractorReport, ContractorPayment } from '../../accounting/contractorPayments';
import { invoiceTotal } from '../../accounting/invoicePdf';
import { triageLog } from '../../diagnostics/logTriage';
import { checkDocsDrift, type Claim, type Fact } from '../../diagnostics/docsDrift';
import { reviewSkill } from '../../skills/skillReview';
import { formatSkillValidation, reviewSkillDeep } from '../../skills/skillValidation';
import { extractReceiptFromImage, formatReceiptExtraction, getReceiptReader, type ReceiptImageInput } from './receiptOcr';
import { createDeviceReceiptReader } from './receiptDeviceReader';
import { formatReconciliation, parseBankRows, parseLedgerEntries, reconcileLedger } from '../../accounting/bankStatements/reconcileLedger';
import { reviewDiff as prReviewDiff } from '../../coding/prChecklist';
import { cleanMechanical, styleReportText } from '../../writing/aiPatterns';
import { planWorktree, BranchKind } from '../../coding/worktreePlan';
import { buildReplicationPlan, PaperForReplication, ReportedNumber } from '../../researchDraft/replicationPlan';
import { buildLiteratureTable, LiteratureEntry } from '../../researchDraft/literatureTable';
import { listTaxYear, gapSummary, TAX_DOC_KINDS, TaxDoc, TaxDocKind } from '../../accounting/taxYearFolder';
import { MONTH_END_STEPS, currentStatus, autoStepsBeforeNextCheck } from '../../accounting/monthEndChecklist';
import { WORK_TOOL_SPECS } from './workToolSpecs';
import { DRAFTING_TOOL_IDS, runDraftingTool } from './draftingTools';

/** The ids the dispatcher answers. Taken from the tool specs, so a tool is defined in one place. */
export const WORK_TOOL_IDS = new Set(WORK_TOOL_SPECS.map((spec) => spec.id));

const money = (cents: number): string => (cents / 100).toFixed(2);

/** A whole number of cents from a tool argument, or NaN when it is not one. */
const wholeCents = (value: unknown): number => {
  const text = String(value ?? '').trim();
  return /^\d+$/.test(text) ? Number(text) : NaN;
};

function readReceipt(text: string): string {
  const r = parseReceipt(text);
  const lines = [
    `Vendor: ${r.vendor ?? 'not found'}`,
    `Date: ${r.date ?? 'not found'}`,
    `Total: ${r.totalCents === undefined ? 'not found' : money(r.totalCents)}`,
    `Tax: ${r.taxCents === undefined ? 'not printed' : money(r.taxCents)}`,
    `Category: ${r.category ?? 'not guessed'}`,
  ];
  if (r.missing.length) lines.push(`Missing: ${r.missing.join(', ')}. Ask the person for these.`);
  return lines.join('\n');
}

function checkExpenseTool(args: Record<string, unknown>): string {
  const amount = wholeCents(args.amount_cents);
  const limit = wholeCents(args.receipt_limit_cents);
  if (Number.isNaN(amount) || Number.isNaN(limit)) throw new Error('Amounts must be whole cents.');
  const hasReceipt = String(args.has_receipt ?? '').trim().toLowerCase() === 'true';
  const flags = checkExpense({ id: 'expense', amount, hasReceipt }, { receiptRequiredAbove: limit });
  if (!flags.length) return 'Within policy: no flag for this expense.';
  return `Flagged: a receipt is required for ${money(amount)} (limit ${money(limit)}) and none is kept.`;
}

/** Parses the payments JSON the model sends. Each entry must carry a payee, whole cents and a date. */
function parsePayments(raw: unknown): ContractorPayment[] {
  let list: unknown;
  try { list = JSON.parse(String(raw ?? '')); } catch { throw new Error('Payments must be a JSON array.'); }
  if (!Array.isArray(list)) throw new Error('Payments must be a JSON array.');
  return list.map((p) => {
    const e = p as Record<string, unknown>;
    if (typeof e.payee !== 'string' || typeof e.date !== 'string' || typeof e.amount_cents !== 'number') {
      throw new Error('Each payment needs payee, amount_cents and date.');
    }
    return { payee: e.payee, amountCents: e.amount_cents, date: e.date };
  });
}

function contractorTool(args: Record<string, unknown>): string {
  const year = Number(args.year);
  const threshold = wholeCents(args.threshold_cents);
  if (!Number.isInteger(year)) throw new Error('Year must be a whole number, e.g. 2026.');
  if (Number.isNaN(threshold)) throw new Error('Threshold must be whole cents.');
  const report = contractorReport(parsePayments(args.payments), year, threshold);
  if (!report.payees.length) return `No payments dated in ${year}.`;
  const lines = report.payees.map((p) => `${p.payee}: ${money(p.totalCents)} in ${p.count} payment(s)${p.flagged ? ' (at or over the threshold)' : ''}`);
  if (report.outsideYear) lines.push(`${report.outsideYear} payment(s) outside ${year} left out.`);
  return lines.join('\n');
}

function monthEndTool(args: Record<string, unknown>): string {
  const completed = String(args.completed ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const known = new Set(MONTH_END_STEPS.map((s) => s.id));
  const unknown = completed.filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`Unknown step id: ${unknown.join(', ')}`);
  const state = { completed };
  const status = currentStatus(MONTH_END_STEPS, state);
  if (status.kind === 'done') return 'Month-end checklist: every step is done.';
  const autoNow = autoStepsBeforeNextCheck(MONTH_END_STEPS, state).map((s) => s.title);
  const lines = [];
  if (autoNow.length) lines.push(`Automatic steps that can run now: ${autoNow.join('; ')}.`);
  lines.push(status.kind === 'waiting'
    ? `Stopped for a person: "${status.step.title}". Ask them to approve it before the close goes on.`
    : `Next step: "${status.step.title}".`);
  return lines.join('\n');
}

/** Parses "name|kind|year" lines. A line with an unknown kind or year is refused, so a typo is not counted as a gap. */
function parseTaxDocs(raw: unknown): TaxDoc[] {
  return String(raw ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const [name, kind, year] = line.split('|').map((part) => part.trim());
    const yearNumber = Number(year);
    if (!name || !Number.isInteger(yearNumber) || !(TAX_DOC_KINDS as readonly string[]).includes(kind)) {
      throw new Error(`Bad file line "${line}". Use name|kind|year.`);
    }
    return { name, kind: kind as TaxDocKind, taxYear: yearNumber };
  });
}

function taxYearTool(args: Record<string, unknown>): string {
  const year = Number(args.year);
  if (!Number.isInteger(year)) throw new Error('Year must be a whole number, e.g. 2026.');
  const listing = listTaxYear(parseTaxDocs(args.files), year);
  const lines = [gapSummary(listing)];
  if (listing.otherYears.length) lines.push(`${listing.otherYears.length} file(s) belong to other years and are not counted.`);
  return lines.join('\n');
}

/** Parses the claim entries. Each needs a source, a claim key, a claim, a position and a quote. */
function parseEntries(raw: unknown): LiteratureEntry[] {
  let list: unknown;
  try { list = JSON.parse(String(raw ?? '')); } catch { throw new Error('Entries must be a JSON array.'); }
  if (!Array.isArray(list)) throw new Error('Entries must be a JSON array.');
  return list.map((item) => {
    const e = item as Record<string, unknown>;
    const fields = ['sourceId', 'claimKey', 'claim', 'value', 'quote'] as const;
    for (const f of fields) {
      if (typeof e[f] !== 'string' || !(e[f] as string).trim()) throw new Error(`Each entry needs a non-empty ${f}.`);
    }
    return e as unknown as LiteratureEntry;
  });
}

function literatureTool(args: Record<string, unknown>): string {
  const table = buildLiteratureTable(parseEntries(args.entries));
  if (!table.rows.length) return 'No claims to tabulate.';
  const lines = [`Sources: ${table.sources.join(', ')}`];
  for (const row of table.rows) {
    const positions = row.positions.map((p) => `${p.sourceId}: ${p.value} ("${p.quotes[0] ?? ''}")`).join('; ');
    lines.push(`${row.claimKey} [${row.status}] ${row.claim}: ${positions}`);
  }
  return lines.join('\n');
}

function replicationTool(args: Record<string, unknown>): string {
  const title = String(args.title ?? '').trim();
  const codeUrl = String(args.code_url ?? '').trim();
  if (!title || !codeUrl) throw new Error('A title and a code link are needed.');
  let list: unknown;
  try { list = JSON.parse(String(args.reported_numbers ?? '')); } catch { throw new Error('Reported numbers must be a JSON array.'); }
  if (!Array.isArray(list)) throw new Error('Reported numbers must be a JSON array.');
  const numbers = list as ReportedNumber[];
  const paper: PaperForReplication = { title, codeUrl, reportedNumbers: numbers };
  const plan = buildReplicationPlan(paper);
  const lines = ['Steps (not run yet; review first):', ...plan.steps.map((s, i) => `${i + 1}. ${s}`)];
  for (const c of plan.comparisons) lines.push(`Compare ${c.label}: ${c.reportedValue} (${c.source})${c.status === 'missing-source' ? ' [no source table]' : ''}`);
  return lines.join('\n');
}

const BRANCH_KINDS: readonly BranchKind[] = ['feat', 'fix', 'chore', 'docs', 'test'];

function worktreeTool(args: Record<string, unknown>): string {
  const repoRoot = String(args.repo_root ?? '').trim();
  const title = String(args.title ?? '');
  const kind = String(args.kind ?? 'feat').trim() || 'feat';
  if (!repoRoot) throw new Error('The repository path is needed.');
  if (!(BRANCH_KINDS as readonly string[]).includes(kind)) throw new Error(`Kind must be one of ${BRANCH_KINDS.join(', ')}.`);
  const plan = planWorktree(repoRoot, title, kind as BranchKind);
  return [`Branch: ${plan.branch}`, `Folder: ${plan.path}`, `Run: ${plan.command}`, 'Not run yet. The main checkout is not changed.'].join('\n');
}

/** Line count per file from a JSON object of path to file text. Empty when no files are given. */
function lineCountsFrom(raw: unknown): Record<string, number> {
  const text = String(raw ?? '').trim();
  if (!text) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error('Files must be a JSON object of path to file text.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Files must be a JSON object of path to file text.');
  return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).map(([path, body]) => [path, String(body ?? '').split('\n').length]));
}

function writingStyleTool(args: Record<string, unknown>): string {
  const text = String(args.text ?? '');
  if (!text.trim()) return 'Give the draft text to check.';
  const report = styleReportText(text);
  return args.fix === true || args.fix === 'true' ? `${report}\n\nWith the mechanical fixes applied:\n${cleanMechanical(text)}` : report;
}

function prChecklistTool(args: Record<string, unknown>): string {
  const diff = String(args.diff ?? '');
  if (!diff.trim()) throw new Error('A diff is needed.');
  const results = prReviewDiff(diff, lineCountsFrom(args.files));
  return results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}: ${r.reason}`).join('\n');
}

function reviewSkillTool(text: string): string {
  if (!text.trim()) throw new Error('The skill text is needed.');
  return reviewSkill(text).map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.id}: ${c.reason}`).join('\n');
}

/** Deep review used by the review_skill tool (audit C02): format checks plus dependencies, permissions and smoke test. */
export async function runReviewSkillDeepTool(text: string): Promise<string> {
  if (!text.trim()) throw new Error('The skill text is needed.');
  return formatSkillValidation(await reviewSkillDeep(text));
}

/** Builds the receipt image input from the tool arguments: an image path, a data link or base64 data. */
export function receiptImageInput(args: Record<string, unknown>): ReceiptImageInput {
  const raw = typeof args.image === 'string' ? args.image.trim() : '';
  const data = typeof args.image_base64 === 'string' ? args.image_base64.trim() : '';
  const input: ReceiptImageInput = {};
  if (data) input.base64 = data.replace(/^data:[^,]*,/, '');
  else if (raw.startsWith('data:')) {
    const m = raw.match(/^data:([^;,]+)?(?:;base64)?,(.*)$/s);
    input.mimeType = m?.[1];
    input.base64 = m?.[2] ?? '';
  } else if (raw) input.uri = raw;
  if (typeof args.mime_type === 'string' && args.mime_type.trim()) input.mimeType = args.mime_type.trim();
  if (typeof args.file_name === 'string' && args.file_name.trim()) input.fileName = args.file_name.trim();
  return input;
}

/** Reads a receipt photo through the installed OCR/vision reader; fails plainly when no reader is available. */
export async function runReceiptImageTool(args: Record<string, unknown>): Promise<string> {
  const input = receiptImageInput(args);
  const reader = getReceiptReader() ?? createDeviceReceiptReader();
  return formatReceiptExtraction(await extractReceiptFromImage(input, { reader }));
}

function triageTool(tail: string): string {
  const hit = triageLog(tail);
  if (!hit) return 'No error line found in this log.';
  const line = hit.line ? `:${hit.line}` : '';
  const where = hit.file ? ` at ${hit.file}${line}` : '';
  return `First error${where}: ${hit.message}`;
}

function invoiceTotalTool(raw: unknown): string {
  let list: unknown;
  try { list = JSON.parse(String(raw ?? '')); } catch { throw new Error('Lines must be a JSON array.'); }
  if (!Array.isArray(list) || !list.length) throw new Error('Lines must be a non-empty JSON array.');
  const lines = list.map((item) => {
    const e = item as Record<string, unknown>;
    if (typeof e.description !== 'string' || typeof e.amount !== 'string') throw new Error('Each line needs a description and an amount.');
    return { description: e.description, accountId: '', amount: e.amount, taxAmount: typeof e.taxAmount === 'string' ? e.taxAmount : undefined };
  });
  return `Total: ${invoiceTotal(lines)}`;
}

/** Parses a JSON list of {key, value} entries (claims also carry where). Each entry needs a key and a value. */
function parseDocsList(raw: unknown, name: string): Array<{ key: string; value: string; where?: string }> {
  let list: unknown;
  try { list = JSON.parse(String(raw ?? '')); } catch { throw new Error(`${name} must be a JSON array.`); }
  if (!Array.isArray(list)) throw new Error(`${name} must be a JSON array.`);
  return list.map((item) => {
    const e = item as Record<string, unknown>;
    if (typeof e.key !== 'string' || typeof e.value !== 'string') throw new Error(`Each ${name.slice(0, -1)} needs a key and a value.`);
    return { key: e.key, value: e.value, where: typeof e.where === 'string' ? e.where : undefined };
  });
}

function docsDriftTool(args: Record<string, unknown>): string {
  const claims = parseDocsList(args.claims, 'claims').map((c): Claim => ({ key: c.key, value: c.value, where: c.where ?? 'docs' }));
  const facts = parseDocsList(args.facts, 'facts').map((f): Fact => ({ key: f.key, value: f.value }));
  const items = checkDocsDrift(claims, facts);
  if (!items.length) return 'No drift: every claim matches its source fact.';
  return items.map((i) => (i.kind === 'mismatch'
    ? `MISMATCH ${i.key} (${i.where}): docs say "${i.claimed}", source says "${i.actual}"`
    : `UNVERIFIED ${i.key} (${i.where}): docs say "${i.claimed}", no source fact was given`)).join('\n');
}

function reconciliationTool(args: Record<string, unknown>): string {
  const bank = parseBankRows(args.bank_rows ?? args.statement_rows);
  const ledger = parseLedgerEntries(args.ledger);
  const rules = Array.isArray(args.account_rules)
    ? (args.account_rules as Array<Record<string, unknown>>).map((rule) => ({ match: String(rule.match ?? ''), account: String(rule.account ?? '') })).filter((rule) => rule.match && rule.account)
    : [];
  const window = Number(args.date_window_days);
  const result = reconcileLedger(bank, ledger, {
    fileName: typeof args.file_name === 'string' ? args.file_name : undefined,
    dateWindowDays: Number.isFinite(window) ? window : undefined,
    accountRules: rules,
  });
  return formatReconciliation(result);
}

export function runWorkTool(name: string, args: Record<string, unknown>): string {
  if (DRAFTING_TOOL_IDS.has(name)) return runDraftingTool(name, args);
  const text = typeof args.text === 'string' ? args.text : '';
  if (name === 'read_receipt') return readReceipt(text);
  if (name === 'check_expense') return checkExpenseTool(args);
  if (name === 'contractor_report') return contractorTool(args);
  if (name === 'month_end_status') return monthEndTool(args);
  if (name === 'tax_year_gaps') return taxYearTool(args);
  if (name === 'literature_table') return literatureTool(args);
  if (name === 'replication_plan') return replicationTool(args);
  if (name === 'plan_worktree') return worktreeTool(args);
  if (name === 'pr_checklist') return prChecklistTool(args);
  if (name === 'check_writing_style') return writingStyleTool(args);
  if (name === 'review_skill') return reviewSkillTool(text);
  if (name === 'statement_reconcile') return reconciliationTool(args);
  if (name === 'invoice_total') return invoiceTotalTool(args.lines);
  if (name === 'triage_log') return triageTool(String(args.tail ?? ''));
  if (name === 'check_docs_drift') return docsDriftTool(args);
  throw new Error(`Unknown work tool: ${name}`);
}
