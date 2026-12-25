/** Tool definitions for the accounting, research and coding helpers. Behaviour lives in src/services/tools/workTools.ts. */
import { ToolDefinition } from './types';
import { DRAFTING_TOOL_SPECS } from './draftingTools';

const BASE_WORK_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'read_receipt',
    name: 'read_receipt',
    displayName: 'Read receipt',
    icon: 'file-text',
    description: 'Read the vendor, date, total, tax and category from the TEXT of one receipt (typed or pasted). This tool reads text only and cannot read images by itself: a receipt photo is read only through the image or image_base64 parameter by the built-in OCR or vision reader on this device (the device text reader on Android and Windows, or the loaded local vision model). When no OCR or vision reader is available on the build, ask the person to paste the printed receipt text. Never make up text from a photo and never guess a total. Fields that cannot be read are listed as missing; ask the person for them.',
    parameters: {
      text: { type: 'string', description: 'The receipt text (typed or pasted). Leave out when an image is given' },
      image: { type: 'string', description: 'Path or data link of a receipt photo, read by the built-in device OCR when available' },
      image_base64: { type: 'string', description: 'Base64 image data of a receipt photo, read by the built-in device OCR or local vision reader when available' },
      file_name: { type: 'string', description: 'Optional file name of the receipt image' },
    },
  },
  {
    id: 'check_expense',
    name: 'check_expense',
    displayName: 'Check expense policy',
    icon: 'check-square',
    description: 'Check one expense against the person\'s own receipt rule. Flags it when no receipt is kept and the amount is above the limit. Nothing is blocked; the person decides.',
    parameters: {
      amount_cents: { type: 'string', description: 'Amount in whole cents', required: true },
      has_receipt: { type: 'string', description: 'true when a receipt is kept', required: true },
      receipt_limit_cents: { type: 'string', description: 'Amount in whole cents above which a receipt is required', required: true },
    },
  },
  {
    id: 'contractor_report',
    name: 'contractor_report',
    displayName: 'Contractor payments',
    icon: 'users',
    description: 'Total what was paid to each payee in one tax year and flag payees at or over the reporting threshold the person sets. Give payments as a JSON array of {"payee", "amount_cents", "date" (YYYY-MM-DD)}. The threshold is the person\'s own rule; do not assume a legal figure.',
    parameters: {
      payments: { type: 'string', description: 'JSON array of payments', required: true },
      year: { type: 'string', description: 'Tax year, e.g. 2026', required: true },
      threshold_cents: { type: 'string', description: 'Reporting threshold in whole cents', required: true },
    },
  },
  {
    id: 'month_end_status',
    name: 'month_end_status',
    displayName: 'Month-end checklist',
    icon: 'calendar',
    description: 'Say where the month-end close stands. Give the ids of the steps already done (comma separated, in order). It returns the next step and whether a person must approve it before the close can go on. It never approves a step for the person.',
    parameters: {
      completed: { type: 'string', description: 'Comma-separated ids of finished steps, e.g. import,categorise', required: true },
    },
  },
  {
    id: 'tax_year_gaps',
    name: 'tax_year_gaps',
    displayName: 'Tax-year folder gaps',
    icon: 'folder',
    description: 'List which kinds of tax document are missing for one tax year. Give one line per file as name|kind|year. Kinds: income, expense-receipt, bank-statement, invoice, contractor-form, tax-return. It only lists gaps; it never files or moves anything.',
    parameters: {
      year: { type: 'string', description: 'Tax year, e.g. 2026', required: true },
      files: { type: 'string', description: 'One line per file: name|kind|year', required: true },
    },
  },
  {
    id: 'literature_table',
    name: 'literature_table',
    displayName: 'Literature table',
    icon: 'book-open',
    description: 'Build a table of claims from several sources: each claim shows which sources agree, which contradict, and which stand alone. Give entries as a JSON array of {"sourceId", "claimKey", "claim", "value", "quote" (verbatim, with its page)}. Every entry needs a quote; never write a quote or page the sources do not contain.',
    parameters: {
      entries: { type: 'string', description: 'JSON array of claim entries, each with a quote', required: true },
    },
  },
  {
    id: 'replication_plan',
    name: 'replication_plan',
    displayName: 'Replication plan',
    icon: 'repeat',
    description: 'Plan how to reproduce a paper that has released code: the steps and each reported number to compare against, with the table it came from. Nothing is run; the person reviews the plan first. Give the reported numbers as a JSON array of {"id", "label", "value", "sourceTable" (optional), "sourcePage" (optional number)}.',
    parameters: {
      title: { type: 'string', description: 'Paper title', required: true },
      code_url: { type: 'string', description: 'Link to the released code', required: true },
      reported_numbers: { type: 'string', description: 'JSON array of reported numbers', required: true },
    },
  },
  {
    id: 'plan_worktree',
    name: 'plan_worktree',
    displayName: 'Plan a separate worktree',
    icon: 'git-branch',
    description: 'Name the branch and folder for a coding task in its own git worktree, so the main checkout is never changed. It returns the command for the person to run; it does not run it. Kind is feat, fix, chore, docs or test.',
    parameters: {
      repo_root: { type: 'string', description: 'Path of the repository checkout', required: true },
      title: { type: 'string', description: 'Short title of the task', required: true },
      kind: { type: 'string', description: 'feat, fix, chore, docs or test (default feat)' },
    },
  },
  {
    id: 'check_writing_style',
    name: 'check_writing_style',
    displayName: 'Check writing style',
    icon: 'edit-3',
    description: 'Check a draft for habits that make writing read as machine-made: em dashes, curly quotes, exclamation marks, chatbot phrases, filler openers, stock words. Returns each habit with its line. Set fix to true to also get the text with the mechanical fixes applied (straight quotes, no em dashes). It never rewrites wording. Say what was found; do not claim the text will pass an AI detector.',
    parameters: {
      text: { type: 'string', description: 'The draft to check', required: true },
      fix: { type: 'boolean', description: 'True to also return the text with the mechanical fixes applied' },
    },
  },
  {
    id: 'pr_checklist',
    name: 'pr_checklist',
    displayName: 'Review diff before a PR',
    icon: 'check-square',
    description: 'Run the pre-PR checklist over a unified diff: source changed without a test, a file over 500 lines, emoji or hardcoded colours added to UI code, and console.log left in source. Pass the full text of the changed files to check their length. It reports each check. It never opens a PR.',
    parameters: {
      diff: { type: 'string', description: 'The unified diff text', required: true },
      files: { type: 'string', description: 'Optional JSON object mapping each changed file path to its full text, used for the 500-line check' },
    },
  },
  {
    id: 'review_skill',
    name: 'review_skill',
    displayName: 'Review a skill',
    icon: 'file-text',
    description: 'Check a skill file (its text, with name and description frontmatter) deeply: format checks, its dependency graph, permission manifest and a smoke test of required tools. Report each check as pass or fail and the overall status (functional, blocked or failed). A skill is not functional until every required operation passes. Report each failing check; do not invent a score.',
    parameters: {
      text: { type: 'string', description: 'The full skill file text', required: true },
    },
  },
  {
    id: 'statement_reconcile',
    name: 'statement_reconcile',
    displayName: 'Reconcile a bank statement with a ledger',
    icon: 'check-square',
    description: 'Match bank statement rows to ledger entries by amount and date window, map each row to a ledger account and list every exception for human review: missing from ledger, missing from statement, amount differs or sign diff, duplicates, guessed signs and guessed categories. Keep every match and exception with its evidence. It never changes the ledger and never adjusts a figure. Give bank_rows and ledger as JSON arrays of {date, description, cents} (amount like "12.50" is also accepted); optional account_rules as [{match, account}], date_window_days (default 3) and file_name.',
    parameters: {
      bank_rows: { type: 'string', description: 'JSON array of bank transactions: [{date, description, cents}]', required: true },
      ledger: { type: 'string', description: 'JSON array of ledger entries: [{id, date, description, cents, account}]', required: true },
      account_rules: { type: 'string', description: 'Optional JSON array of [{match, account}] rules, first match wins' },
      date_window_days: { type: 'number', description: 'How many days apart a bank row and ledger entry may be (0 to 30, default 3)' },
      file_name: { type: 'string', description: 'Statement name shown in the report' },
    },
  },
  {
    id: 'triage_log',
    name: 'triage_log',
    displayName: 'Triage a device log',
    icon: 'alert-triangle',
    description: 'Find the first error in a pasted log tail and the file and line the stack names, if any. Use the tail from the app debug log (the last session only). Report the error as written; do not invent a cause.',
    parameters: {
      tail: { type: 'string', description: 'The log text to read', required: true },
    },
  },
  {
    id: 'invoice_total',
    name: 'invoice_total',
    displayName: 'Invoice total',
    icon: 'file-text',
    description: 'Compute an invoice total in code from its lines, as an exact sum of net and tax amounts. Give lines as a JSON array of {"description", "amount" (decimal, e.g. "120.00"), "taxAmount" (optional decimal)}. Never add the figures yourself.',
    parameters: {
      lines: { type: 'string', description: 'JSON array of invoice lines', required: true },
    },
  },
  {
    id: 'check_docs_drift',
    name: 'check_docs_drift',
    displayName: 'Check docs against code',
    icon: 'book',
    description: 'Compare what the docs claim with the facts read from the source. Give claims as a JSON array of {"key","value","where"} (the claim as the docs state it, and where in the docs), and facts as a JSON array of {"key","value"} (the value the source states for the same key). Reports each MISMATCH and each UNVERIFIED claim that has no source fact. Read the facts from the files yourself; do not guess them.',
    parameters: {
      claims: { type: 'string', description: 'JSON array of {"key","value","where"} from the docs', required: true },
      facts: { type: 'string', description: 'JSON array of {"key","value"} from the source files', required: true },
    },
  },
];

/** Every work tool: the accounting, research and coding helpers, plus the drafting helpers. */
export const WORK_TOOL_SPECS: ToolDefinition[] = [...BASE_WORK_TOOL_SPECS, ...DRAFTING_TOOL_SPECS];
