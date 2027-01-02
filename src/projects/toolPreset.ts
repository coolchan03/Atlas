/**
 * Per-project tool presets. A preset narrows the list of tools the model sees in that project's chats; it does not
 * replace the approval gate. Every call still asks the person first unless its risk class is read or edit (local code writes).
 *
 * - read: look things up and read only. Read, sensitive-read and network tools are allowed. It never allows tools that
 *   change files or records, send anything, or control the computer or browser.
 * - draft: read plus local work that only changes things on this device (files, project documents, notes, drafts,
 *   outreach and practice records). Send-class tools and machine or code execution controls are always blocked.
 * - act: all tools, as before, with the approval gate unchanged.
 */
import { classifyTool } from '../services/tools/toolPolicy';

export type ToolPreset = 'read' | 'draft' | 'act';

export const DEFAULT_TOOL_PRESET: ToolPreset = 'act';

export interface ToolPresetOption {
  id: ToolPreset;
  label: string;
  description: string;
  icon: string;
}

export const TOOL_PRESETS: ToolPresetOption[] = [
  { id: 'read', label: 'Read only', icon: 'eye', description: 'The AI can look things up and read, but cannot change files or send anything.' },
  { id: 'draft', label: 'Draft only', icon: 'edit-3', description: 'The AI can read and make local edits, drafts and records, but cannot send anything or run commands and screen controls.' },
  { id: 'act', label: 'Act with approval', icon: 'shield', description: 'The AI can use every tool its chat allows. Each call that changes something still asks for your yes first.' },
];

/** The stored value as a preset; a missing or unknown value means "act with approval". */
export function toolPresetOf(value: unknown): ToolPreset {
  return value === 'read' || value === 'draft' || value === 'act' ? value : DEFAULT_TOOL_PRESET;
}

const STRICTNESS: Record<ToolPreset, number> = { read: 0, draft: 1, act: 2 };

/** The narrower of two presets, so a chat can limit its project but never widen it. */
export function strictestPreset(a: unknown, b: unknown): ToolPreset {
  const [x, y] = [toolPresetOf(a), toolPresetOf(b)];
  return STRICTNESS[x] <= STRICTNESS[y] ? x : y;
}

/**
 * Machine and browser controls, and code command runners. They act on the computer or outside the app, so "read" and
 * "draft" never offer them. Tools the browser uses to read a page (browse_open, browse_read) are blocked here too:
 * looking a fact up uses web_search or read_url instead.
 */
const MACHINE_AND_EXEC_CONTROLS = new Set([
  'run_shell', 'query_database', 'git_pull_request', 'run_code', 'run_checks', 'coding_task', 'open_in_vscode', 'capture_api',
  'screen_look', 'screen_launch', 'screen_focus', 'screen_window', 'screen_wait', 'screen_click', 'screen_type', 'screen_key', 'screen_scroll', 'screen_drag', 'screen_clipboard',
  'browse_open', 'browse_read', 'browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'browse_scroll', 'browse_back', 'browse_key', 'browse_tabs', 'browse_autofill', 'browse_wait',
]);

/**
 * Built-in tools that only change things on this device (files, project documents, notes, drafts, local records).
 * Write-class tools not listed here (for example a connected MCP server, or a new tool that may do more) are not
 * offered under "draft": they stay available only under "act with approval".
 */
const LOCAL_WRITE_TOOLS = new Set([
  'manage_document', 'update_project_document', 'save_story_bible', 'statement_to_csv', 'create_web_page',
  'add_calendar_event', 'edit_calendar_event', 'draft_message', 'schedule_task', 'make_helper', 'remember', 'queue_for_approval', 'write_book', 'start_long_run',
  'sales_outreach', 'practice_clients', 'design_canvas_widget', 'pdf_form_fill', 'job_applications',
  'edit_document', 'edit_spreadsheet', 'edit_presentation', 'edit_pdf',
  'create_document', 'create_spreadsheet', 'create_presentation', 'write_pdf', 'write_file', 'append_file',
]);

/** True when the preset offers this tool to the model. The approval gate applies on top. */
export function toolAllowedByPreset(toolId: string, preset: ToolPreset): boolean {
  const mode = toolPresetOf(preset);
  if (mode === 'act') return true;
  if (MACHINE_AND_EXEC_CONTROLS.has(toolId)) return false;
  const cls = classifyTool(toolId);
  if (cls === 'send') return false;
  // Local code writes are allowed under "draft" only. In "read" every write or edit tool is out.
  if (cls === 'edit') return mode === 'draft';
  // manage_document without its action classifies as write; in "read" every write tool is out.
  if (cls === 'write') return mode === 'draft' && LOCAL_WRITE_TOOLS.has(toolId);
  return true; // read, sensitive-read and network
}

/** Keeps only the tools the preset offers. "act" returns the list unchanged. */
export function filterToolsByPreset(toolIds: string[], preset: ToolPreset): string[] {
  const mode = toolPresetOf(preset);
  return mode === 'act' ? toolIds : toolIds.filter((id) => toolAllowedByPreset(id, mode));
}
