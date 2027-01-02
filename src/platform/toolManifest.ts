/**
 * Complete executable-tool dependency manifest (audit A02). Every tool in AVAILABLE_TOOLS has an explicit entry
 * with its platform operations, runtime adapter and runtime prerequisites (API key, host, permission, storage,
 * network, model). An id that is not in this table is undocumented and fails closed in toolAvailability.ts, so a
 * new executable tool can never inherit "works everywhere" by accident.
 */
import type { OperationId } from './capabilities';

export type ToolAdapterId =
  | 'in-app' | 'model' | 'network' | 'sandbox' | 'browser-webview' | 'device-calendar'
  | 'windows-shell' | 'windows-db' | 'windows-desktop' | 'windows-screen' | 'android-native';

export type ToolApiKey = 'xai' | 'github';
export type ToolHost = 'desktop-ext' | 'desktop-shell' | 'desktop-db' | 'desktop-screen';
export type ToolPermission = 'camera' | 'microphone' | 'location' | 'device-calendar' | 'screen-control';
export type ToolStorage = 'local' | 'workspace';

export interface ToolRuntimeAdapter {
  id: ToolAdapterId;
  /** Plain sentence about where and how the tool runs. */
  label: string;
}

export interface ToolDependencyManifest {
  operations: OperationId[];
  runtime: ToolRuntimeAdapter;
  apiKeys?: ToolApiKey[];
  host?: ToolHost;
  permissions?: ToolPermission[];
  storage?: ToolStorage[];
  requiresNetwork?: boolean;
  requiresModel?: boolean;
  optionalDependencies?: string[];
  note?: string;
}

export type ToolRequirement = ToolDependencyManifest;

const ADAPTER_LABEL: Record<ToolAdapterId, string> = {
  'in-app': 'Runs inside the Atlantis app with local data.',
  model: 'Uses the active local or remote text model.',
  network: 'Sends requests over the internet.',
  sandbox: 'Runs in the in-app code sandbox.',
  'browser-webview': 'Drives the in-app browser WebView.',
  'device-calendar': 'Uses the phone calendar app.',
  'windows-shell': 'Runs PowerShell through the Windows desktop shell.',
  'windows-db': 'Runs SQL through the Windows SQLite bridge.',
  'windows-desktop': 'Uses the Windows desktop helper bridge.',
  'windows-screen': 'Uses the Windows screen-control bridge.',
  'android-native': 'Uses an Android native module.',
};

function entry(adapter: ToolAdapterId, extra: Omit<Partial<ToolDependencyManifest>, 'operations' | 'runtime'> & { operations?: OperationId[] } = {}): ToolDependencyManifest {
  const { operations = [], ...rest } = extra;
  return { operations, runtime: { id: adapter, label: ADAPTER_LABEL[adapter] }, ...rest };
}

const GROUPS: Array<[string[], ToolDependencyManifest]> = [
  [['fill_about_from_resume', 'review_resume', 'tailor_to_posting'], entry('in-app', { storage: ['local'] })],
  [['read_attached_document'], entry('in-app', { storage: ['local'], note: 'Hidden legacy reader for chat attachments.' })],
  [['manage_document', 'read_file', 'write_file', 'open_file', 'edit_document', 'edit_spreadsheet', 'edit_presentation',
    'create_document', 'create_spreadsheet', 'create_presentation', 'edit_pdf', 'write_pdf'], entry('in-app', { storage: ['workspace'] })],
  [['agent_reach'], entry('network', { requiresNetwork: true, optionalDependencies: ['host:desktop-ext'], note: 'Public channels work everywhere; sign-in channels need Agent Reach in the Windows app.' })],
  [['read_receipt', 'check_expense', 'contractor_report', 'month_end_status', 'tax_year_gaps', 'literature_table',
    'replication_plan', 'plan_worktree', 'check_writing_style', 'pr_checklist', 'review_skill', 'statement_reconcile',
    'triage_log', 'invoice_total', 'check_docs_drift', 'check_chapter_budgets', 'export_book', 'lesson_slides',
    'check_pass_rates', 'draft_coding_rule', 'build_gate_plan', 'step_plan'], entry('in-app', { storage: ['local'] })],
  [['start_role', 'role_status', 'answer_role', 'needs_person', 'stop_role', 'delegate_task', 'work_in_steps',
    'ask_specialist', 'coding_task', 'debug_code', 'goal', 'write_book', 'start_long_run'],
    entry('model', { requiresModel: true, storage: ['workspace'] })],
  [['web_search', 'read_url', 'public_data', 'find_image', 'standards_check', 'source_updates', 'case_status', 'add_source',
    'drug_label', 'youtube_transcript', 'watch_youtube_channel', 'watch_company', 'vercel_status',
    'find_leads', 'save_link', 'morning_digest', 'deep_research', 'test_hypothesis'], entry('network', { requiresNetwork: true })],
  [['reverse_engineer'], entry('in-app', { storage: ['workspace'], note: 'Reads local HAR files, tokens, JSON and file headers on every device without network access.' })],
  [['calendar_helper', 'business_playbook', 'business_desk'], entry('in-app', { note: 'Pure local computation and knowledge; works on every build without network or model access.' })],
  [['analysis', 'calculator', 'random_number', 'roll_dice', 'get_current_datetime', 'get_device_info', 'make_helper', 'make_music',
    'remember', 'queue_for_approval', 'ask_person', 'clipboard_copy', 'share_text', 'game_sheet', 'coding_tasks',
    'work_plan', 'search_chats', 'read_tool_output', 'search_code', 'how_to', 'open_screen', 'read_screen_records'], entry('in-app')],
  [['study_math', 'study_helpers', 'science_data', 'learned_knowledge', 'search_knowledge_base', 'library_search',
    'library_find_reference', 'library_read', 'library_versions', 'library_related', 'library_status',
    'search_offline_library', 'list_maps', 'map_places', 'list_files', 'create_web_page', 'update_project_document',
    'save_story_bible', 'build_mini_app', 'statement_to_csv', 'export_trajectory', 'list_checkpoints', 'checkpoint_diff',
    'restore_checkpoint', 'people_crm', 'draft_message', 'schedule_task'], entry('in-app', { storage: ['workspace'] })],
  [['activate_skill', 'save_skill', 'improve_skill', 'check_continuity', 'ontology', 'practice_clients'],
    entry('in-app', { storage: ['local'] })],
  [['my_location'], entry('in-app', { permissions: ['location'], optionalDependencies: ['op:location'] })],
  [['read_spreadsheet', 'pdf_form_fields', 'job_applications', 'sales_outreach'], entry('in-app', { storage: ['workspace'] })],
  [['pdf_form_fill'], entry('in-app', { operations: ['binary-file-write'], storage: ['workspace'], note: 'Filling PDF forms writes binary files; the web and Windows builds do not have this path yet.' })],
  [['calendar_events'], entry('device-calendar', { operations: ['device-calendar'], permissions: ['device-calendar'] })],
  [['edit_calendar_event'], entry('device-calendar', { operations: ['device-calendar'], permissions: ['device-calendar'] })],
  [['add_calendar_event'], entry('in-app', { permissions: ['device-calendar'], optionalDependencies: ['op:device-calendar'], note: 'On a phone it opens the calendar app; on the web build it saves an .ics file.' })],
  [['x_search'], entry('network', { apiKeys: ['xai'], requiresNetwork: true })],
  [['github_repos', 'github_list', 'github_read', 'github_write', 'github_download', 'github_pull', 'github_upload',
    'github_publish', 'github_prs', 'github_open_pr', 'github_merge_pr', 'github_workflows', 'github_run_workflow',
    'github_runs', 'github_account_repos', 'github_create_repo', 'github_status'],
  entry('network', { apiKeys: ['github'], requiresNetwork: true, storage: ['workspace'] })],
  [['run_code', 'check_page', 'run_checks'], entry('sandbox', { storage: ['workspace'], optionalDependencies: ['binary:python', 'binary:typescript'], note: 'JavaScript runs everywhere; Python and TypeScript use downloaded engines.' })],
  [['browse_open', 'browse_read', 'browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'browse_scroll', 'browse_back', 'browse_resume',
    'browse_key', 'browse_tabs', 'browse_autofill', 'browse_wait'], entry('browser-webview', { operations: ['browser-webview'], requiresNetwork: true, note: 'Needs the in-app browser; the plain web build has no driveable WebView.' })],
  [['run_shell'], entry('windows-shell', { operations: ['shell'], host: 'desktop-shell', storage: ['workspace'], note: 'Windows app only; every command asks first.' })],
  [['query_database'], entry('windows-db', { operations: ['database'], host: 'desktop-db', storage: ['workspace'], note: 'Windows app only; opens SQLite through the desktop bridge.' })],
  [['open_in_vscode', 'email'],
    entry('windows-desktop', { operations: ['desktop-tools'], host: 'desktop-ext', note: 'Windows app only; uses the trusted desktop helper bridge.' })],
  [['move_file', 'copy_file', 'create_folder'],
    entry('windows-desktop', { operations: ['desktop-tools'], host: 'desktop-ext', storage: ['workspace'], note: 'Windows app only; uses the desktop file layer, never overwrites, and asks first.' })],
  [['ssh_hosts', 'ssh_exec', 'ssh_transfer', 'git_pull_request', 'capture_api'],
    entry('windows-shell', { operations: ['desktop-tools'], host: 'desktop-shell', note: 'Windows app only; uses the trusted desktop shell bridge.' })],
  [['screen_look', 'screen_launch', 'screen_focus', 'screen_window', 'screen_wait', 'screen_click', 'screen_type', 'screen_key',
    'screen_scroll', 'screen_drag', 'screen_clipboard'], entry('windows-screen', { operations: ['screen-control'], host: 'desktop-screen', permissions: ['screen-control'], note: 'Windows app only; screen control must be on and every action asks first.' })],
  [['design_canvas_widget', 'canvas_widget_show', 'open_widget'], entry('in-app', { storage: ['local'], optionalDependencies: ['op:in-app-widgets'], note: 'In-app widget studio works everywhere; home-screen placement needs Android.' })],
];

const raw: Record<string, ToolDependencyManifest> = {};
for (const [ids, manifest] of GROUPS) for (const id of ids) raw[id] = manifest;

/** Every declared executable tool, sorted by id (the release provenance matrix expects a sorted list). */
export const TOOL_MANIFEST: Record<string, ToolDependencyManifest> = Object.freeze(
  Object.fromEntries(Object.keys(raw).sort().map((id) => [id, raw[id]])),
);

/** All declared tool ids. */
export function declaredToolIds(): string[] {
  return Object.keys(TOOL_MANIFEST);
}

/** True when the tool is documented in the manifest. Unknown tools fail closed everywhere. */
export function isToolDeclared(toolId: string): boolean {
  return Object.prototype.hasOwnProperty.call(TOOL_MANIFEST, toolId);
}

/** The manifest for one tool, or undefined when the tool is undocumented. */
export function toolManifest(toolId: string): ToolDependencyManifest | undefined {
  return isToolDeclared(toolId) ? TOOL_MANIFEST[toolId] : undefined;
}

/** Operation ids used by the tool manifest; tests check they are all known capabilities. */
export function manifestOperationIds(): OperationId[] {
  return [...new Set(Object.values(TOOL_MANIFEST).flatMap((manifest) => manifest.operations))];
}
