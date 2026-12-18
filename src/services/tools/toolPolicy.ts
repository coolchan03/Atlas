/**
 * Risk class of each tool call. Only ordinary `read` runs without a yes from the person.
 * Anything not listed here is `write`, so a new or unknown tool (including MCP tools) needs approval by default.
 */
import { EXTRA_NETWORK_TOOLS, EXTRA_READ_TOOLS } from './extraPolicy';

/** `control` drives the computer (a click, typed text, a key press) and is never allowed after a web read in the same turn. */
export type ToolRiskClass = 'read' | 'sensitive-read' | 'write' | 'network' | 'send' | 'control';

/** The Windows screen tools: a capture is a sensitive read, and each click, typed text or key press is control. */
const SCREEN_READ_TOOLS = new Set(['screen_look']);
const SCREEN_CONTROL_TOOLS = new Set(['screen_click', 'screen_type', 'screen_key']);

const READ_TOOLS = new Set([
  'calculator', 'random_number', 'roll_dice', 'game_sheet', 'get_current_datetime', 'get_device_info',
  'activate_skill',
  'search_knowledge_base', 'search_offline_library', 'library_search', 'library_find_reference',
  'library_read', 'library_versions', 'library_related', 'library_status', 'list_files', 'read_file', 'read_attached_document',
  'calendar_events', 'learned_knowledge', 'list_maps', 'map_places', 'study_math',
  'study_helpers', 'role_status', 'needs_person', 'check_continuity', 'morning_digest', 'ask_person', 'read_spreadsheet',
  'read_receipt', 'check_expense', 'contractor_report', 'month_end_status', 'tax_year_gaps', 'literature_table', 'replication_plan', 'plan_worktree', 'pr_checklist', 'check_writing_style', 'review_skill', 'triage_log', 'invoice_total', 'check_docs_drift',
  'check_chapter_budgets', 'export_book', 'lesson_slides', 'check_pass_rates', 'draft_coding_rule', 'step_plan', 'build_gate_plan',
]);

const NETWORK_TOOLS = new Set([
  'web_search', 'read_url', 'browse_open', 'browse_read', 'find_image', 'science_data', 'drug_label',
  'case_status', 'source_updates', 'standards_check', 'add_source', 'youtube_transcript',
]);

const SEND_TOOLS = new Set(['browse_click', 'browse_type']);

const SEND_PATTERN = /^github_(create|comment|merge|post|close|reopen|review|push|delete)/;
const NETWORK_PATTERN = /^github_/;

export function classifyTool(name: string, args?: Record<string, unknown>): ToolRiskClass {
  if (name === 'my_location' || SCREEN_READ_TOOLS.has(name)) return 'sensitive-read';
  if (SCREEN_CONTROL_TOOLS.has(name)) return 'control';
  if (name === 'manage_document') {
    const action = args?.action;
    return action === 'read' || action === 'read_attachment' ? 'read' : 'write';
  }
  if (SEND_TOOLS.has(name) || SEND_PATTERN.test(name)) return 'send';
  if (NETWORK_TOOLS.has(name) || NETWORK_PATTERN.test(name) || EXTRA_NETWORK_TOOLS.has(name)) return 'network';
  if (READ_TOOLS.has(name) || EXTRA_READ_TOOLS.has(name)) return 'read';
  return 'write';
}

/** True when a call of this class needs a yes from the person before it runs. */
export const needsApproval = (cls: ToolRiskClass): boolean => cls !== 'read';
