/**
 * Risk class of each tool call. Reads, local code writes and web lookups run without a yes from the person. Running code or
 * commands, changing saved data, sensitive reads and sends still need approval. Anything not listed here is `write`, so a
 * new or unknown tool (including MCP tools) needs approval by default.
 */
import { EXTRA_NETWORK_TOOLS, EXTRA_READ_TOOLS } from './extraPolicy';

export type ToolRiskClass = 'read' | 'edit' | 'execute' | 'sensitive-read' | 'write' | 'network' | 'send';

const READ_TOOLS = new Set([
  'calculator', 'random_number', 'roll_dice', 'game_sheet', 'get_current_datetime', 'get_device_info',
  'activate_skill',
  'search_knowledge_base', 'search_offline_library', 'library_search', 'library_find_reference',
  'library_read', 'library_versions', 'library_related', 'library_status', 'list_files', 'read_file', 'read_attached_document',
  'calendar_events', 'calendar_helper', 'business_playbook', 'business_desk', 'learned_knowledge', 'list_maps', 'map_places', 'study_math', 'analysis',
  'study_helpers', 'role_status', 'needs_person', 'check_continuity', 'morning_digest', 'ask_person', 'read_spreadsheet',
  'read_receipt', 'check_expense', 'contractor_report', 'month_end_status', 'tax_year_gaps', 'literature_table', 'replication_plan', 'plan_worktree', 'pr_checklist', 'check_writing_style', 'review_skill', 'triage_log', 'invoice_total', 'check_docs_drift',
  'check_chapter_budgets', 'export_book', 'lesson_slides', 'check_pass_rates', 'draft_coding_rule', 'step_plan', 'build_gate_plan',
  'delegate_task',
  'list_checkpoints', 'checkpoint_diff', 'browse_resume', 'screen_look', 'screen_wait',
]);

/** Local code and page writes. They save files in the project work folder, so they run without a prompt. */
const EDIT_TOOLS = new Set(['coding_task', 'create_web_page', 'build_mini_app', 'write_file']);

/** Tools that run code, tests, commands or a page. They can act on the device, so they ask first. */
const EXECUTE_TOOLS = new Set(['run_code', 'run_checks', 'check_page', 'run_shell', 'debug_code', 'ssh_exec', 'ssh_transfer']);

export const NETWORK_TOOLS = new Set([
  'web_search', 'agent_reach', 'read_url', 'browse_open', 'browse_read', 'browse_scroll', 'browse_back', 'browse_tabs', 'browse_wait', 'find_image', 'public_data', 'science_data', 'drug_label',
  'case_status', 'source_updates', 'standards_check', 'add_source', 'youtube_transcript', 'x_search', 'test_hypothesis',
]);

export const SEND_TOOLS = new Set(['browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'browse_key']);

/** GitHub changes ask every time; GitHub reads (list, read, repos, prs, runs, status, download) run free like other lookups. */
const SEND_PATTERN = /^github_(create|comment|merge|post|close|reopen|review|push|delete|write|upload|publish|open_pr|run_workflow|pull)/;
const NETWORK_PATTERN = /^github_/;

/** Tools whose risk class never depends on the action. */
const FIXED_RISK: Record<string, ToolRiskClass> = {
  // The save dialog shows the whole skill and asks the person before it is saved.
  save_skill: 'edit',
  // Both show their own yes/no dialog in the handler, so the gate does not ask twice.
  improve_skill: 'edit',
  export_trajectory: 'edit',
  my_location: 'sensitive-read',
  // Journal, clients and the rest: the person says yes before a model reads what they saved.
  read_screen_records: 'sensitive-read',
  // Saving a draft in Approvals sends nothing and asks nothing: the person acts on it there.
  queue_for_approval: 'edit',
};

/** Risk classes that depend on the action in the tool call, or null for the ordinary sets below. */
function specialRisk(name: string, args?: Record<string, unknown>): ToolRiskClass | null {
  const fixed = FIXED_RISK[name];
  if (fixed) return fixed;
  if (name === 'ssh_hosts') return args?.action === 'list' || args?.action === 'test' ? 'read' : 'write';
  // Lead search reads the public web; turning a lead into a record is a local change.
  if (name === 'find_leads') return args?.action === 'search' || args?.action === 'list' ? 'network' : 'write';
  // Email reads and drafts need no yes; sending always asks the person first.
  if (name === 'email') {
    const action = String(args?.action ?? '');
    if (action === 'send' || action === 'reply') return 'send';
    return action === 'draft' ? 'edit' : 'network';
  }
  if (name === 'manage_document') {
    const action = args?.action;
    return action === 'read' || action === 'read_attachment' ? 'read' : 'write';
  }
  if (name === 'ssh_transfer') return args?.action === 'list' ? 'read' : 'execute';
  return null;
}

export function classifyTool(name: string, args?: Record<string, unknown>): ToolRiskClass {
  const special = specialRisk(name, args);
  if (special) return special;
  if (EXECUTE_TOOLS.has(name)) return 'execute';
  if (EDIT_TOOLS.has(name)) return 'edit';
  if (SEND_TOOLS.has(name) || SEND_PATTERN.test(name)) return 'send';
  if (NETWORK_TOOLS.has(name) || NETWORK_PATTERN.test(name) || EXTRA_NETWORK_TOOLS.has(name)) return 'network';
  if (READ_TOOLS.has(name) || EXTRA_READ_TOOLS.has(name)) return 'read';
  return 'write';
}

/** True when a call of this class needs a yes from the person before it runs. Web lookups never ask. */
export const needsApproval = (cls: ToolRiskClass): boolean => cls !== 'read' && cls !== 'edit' && cls !== 'network';
