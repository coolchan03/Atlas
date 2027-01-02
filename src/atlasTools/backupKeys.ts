/** Which stored values may go into a backup or a sync, and the removal of anything that looks like a credential. Pure, no imports. */
// Explicit persistent-store allowlist also permits restore on a fresh install.
// Add other reviewed store keys here as their schemas are audited.
export const RESTORABLE_STORE_KEYS = new Set([
  // Review cards, vacation pauses, agent team runs and draft versions.
  'atlas-review-cards', 'atlas-visual-novel-v1', 'atlas-hypothesis-lab-v1', 'atlas-exam-materials-saved-v1', 'atlas-vacation-pauses', 'atlas-teams-storage', 'atlas-draft-history', 'atlas-book-pipeline', 'atlas-language-trips', 'atlas-answer-strictness', 'atlas-contacts', 'atlas-jobs', 'atlas-job-preferences', 'atlas-job-assistant', 'atlas-practice', 'atlas-letters', 'atlas-chat-reading', 'atlas-gallery-prefs', 'atlas-outreach', 'atlas-work-plans', 'atlas-ontology', 'atlas-result-alerts',
  'atlas-custom-widget',
  'atlas-canvas-widget', 'atlas-canvas-library', 'atlas-literature-reviews',
  'atlas-game-sheets',
  'local-llm-chat-storage', 'local-llm-app-storage', 'local-llm-project-storage',
  'atlas-agent-storage', 'atlas-learning', 'atlas-study', 'atlas-voice-settings',
  // Saved map places, Survival Manual notes, library list and app preferences.
  // (Secret fields are stripped by stripSensitiveFields; API keys live in the Keychain.)
  'atlas-maps', 'atlas-survival-manual', 'atlas-offline-library', 'atlas-off-grid',
  'atlas-chat-prefs', 'atlas-daily-brief', 'atlas-low-power', 'atlas-nudges', 'remote-servers',
  'atlas-study-progress', 'atlas-checklists', 'atlas-skills', 'atlas-custom-helpers', 'atlas-schedule',   'atlas-approvals', 'atlas-autofill', 'atlas-resume-files', 'atlas-undo', 'atlas-widgets', 'atlas-topics', 'atlas-pins',
  // Per-chat goals: the goal text and how far each round got, so a chat restored on a new phone keeps its goal.
  'atlas-goals',
  // Language course: levels, stars, streak, written lessons, saved words and review schedule.
  'atlas-language',
  // Playground test suites the agent saved for re-running.
  'atlas-test-suites',
  // Sites the person let Atlas act on without asking each time.
  'atlas-site-grants',
  // GitHub repos the person let Atlas use (the token itself is in the Keychain and is not backed up).
  'atlas-github',
  // Trip word lists written for the vacation games: the words and their pictures, per language.
  'atlas-vacation',
  // Practice questions and review dates (textbook question banks), exam prep, study plan, About me, Home widgets, call choices.
  'atlas-exercises', 'atlas-cpa-prep', 'atlas-study-plan', 'atlas-about-me', 'atlas-custom-home-shortcuts-v1', 'atlas-call-prefs',
  'atlas-pressure-log', 'atlas-journal', 'atlas-journal-import', 'atlas-therapy-memory', 'atlas-trips', 'atlas-capsules', 'atlas-trails', 'atlas-memory-choice-v1', 'atlas-ask-later', 'atlas-roundtable', 'atlas-kept-text',
  // Which documents are the official standard, what each is for (teach or reference) and what the first pages of each showed (tax kind and year): the documents come back in an encrypted backup, so these must too.
  'atlas-official-docs', 'atlas-saved-prompts', 'atlas-knowledge-review-policy',
  // Tools the person hid from the Tools library and Home favorites: a simple list of tool ids, so they stay hidden after a restore.
  'atlas-hidden-tools',
  // Leads found online and their status, and email drafts waiting to be sent: plain text records kept on the device.
  'atlas-leads', 'atlas-mail-drafts',
  // Saved Business Profile per project: business facts, brand voice and rules. Profiles of PIN/sealed projects are stripped below.
  'atlas-business-profiles',
  // Consent-gated program checks and local acceptance receipts: small records of what this app verified.
  'atlas-skill-programs', 'atlas-acceptance-receipts',
  // Book writing state, checklist reports and chat message bookmarks belong to the person's projects and chats.
  'atlas-book-turns', 'atlas-book-checklist-reports', 'atlas-message-bookmarks',
]);

/**
 * Persisted stores that are deliberately NOT in a backup or sync, with the reason. A guard test requires every persisted store to be
 * in RESTORABLE_STORE_KEYS, handled by sync itself (recordings, voices), or listed here, so a new store cannot be forgotten.
 */
export const NOT_BACKED_UP: Record<string, string> = {
  'atlas-file-home': 'whether this phone keeps made files inside the app or in Documents/Atlas; the other phone has its own folders and permissions',
  'atlas-business-drafts': 'half-filled business forms, templates and the letter being written, the last lead filter and which Today boxes are hidden on this window size and a running work timer; saved records are backed up with the practice and project stores',
  'atlas-tool-approvals': 'which chats the person allowed to use write, network or send tools; a restore must not grant tool access on another phone, so the person allows it again',
  'atlas-writable-roots': 'full folder paths the person allowed as writable on this device; those paths belong to this phone or computer, so a restore must not grant write access to folders on another device',
  'atlas-desktop-settings': 'whether screen control and the local search server are on for this one computer; a restore must not switch screen control on elsewhere',
  'atlas-desktop-layout': 'the width of the chat list and the open chat tabs in one Windows window',
  'atlas-miniapp-results': 'paths of mini-app pages built overnight on this device, read by the next morning briefing',
  'atlas-live-progress': 'the step lines of the last runs on this device, shown while Atlantis works and as a short summary after; they describe what happened here, not data to carry to another device',
  'atlas-telegram': 'the Telegram switches and the paired chat on this device; the bot token is in the secure store, and pairing a new device should be done again by hand',
  'atlas-git-steps': 'the git steps switch, the yes or no per work folder and each coding chat\'s branch; folders are paths on this computer',
  'atlas-database': 'whether database edit mode is on and which database file was last opened; the file is a path on this device, and edit mode should be switched on again by hand on a new device',
  'atlas-coding-task-lists': 'a short step list for a coding job while it runs; it means nothing after the job or on another device',
  'atlas-shell-policy': 'how much the shell tool may do on this one computer; a restore must not widen it on another computer, so it is set again there',
  'atlas-work-folder': 'the folder a Windows coding chat works in; it is a path on that one computer, so another device would point at a folder that is not there',
  'atlas-offline-feeds': 'the generated channels and posts of the offline feed; the local model writes them again on demand, so a restore does not need them',
  'atlas-tool-audit': 'the local log of tool calls on this phone, kept for the person to read here',
  'atlas-tool-kill-switch': 'whether tool use is switched off on this phone; the switch is a per-device safety control',
  'atlas-offline-sends': 'messages written while no model was selected, waiting to be sent; they are sent on this phone, not restored to another one',
  'atlas-live-alerts': 'the last GitHub check, which is taken again on the next check; the live alerts switch goes back to off after a restore',
  'atlas-episode-audio': 'where the last briefing audio file is in this phone\'s cache, which is not part of a backup',
  'atlas-case-file': 'the results of web checks on court decisions, which are a day\'s search and are run again when needed',
  'atlas-read-resume': 'how far recently read documents got on this phone',
  'atlas-drug-labels': 'FDA drug labels seen on this phone: public text that is looked up again when needed',
  'atlas-automatic-backup': 'device-bound folder permission and automatic backup schedule; password lives in Keychain',
  'atlas-research-libraries': 'which research libraries (large read-only collections) are installed on this phone: they are installed again from their own zip, and a project keeps the names of the ones it uses',
  'atlas-backup-reminder': 'when this phone last reminded about a backup',
  'atlas-pane-ratios': 'how this phone or tablet splits its screen',
  'atlas-table-fit': 'whether tables are fitted to this phone\'s screen width or scrolled sideways',
  'atlas-home-hidden': 'which Home suggestions were swiped away on this phone',
  'atlas-home-starters': 'which Home starter rows are favorites or recent on this phone; a small local UI preference, not carried to another device',
  'atlas-book-runs': 'where each book run has got to: a run stops when the app closes, and every finished stage is already saved as a document in its project',
  'atlas-overnight-plan': 'the overnight plan and how far its steps got: a run is stopped when the app closes, and its finished work is already in the courses and Long runs that are backed up',
  'atlas-coverage-verdicts': 'whether each exam topic was found in this phone\'s documents: a cache of on-device checks, run again when the exam is matched',
  'atlas-trash': 'recently deleted items kept on this phone for a few days',
  'atlas-tasks': 'running and failed jobs of this phone, which cannot continue on another phone',
  'atlas-reading-prefs': 'how this phone shows lessons: text size, line spacing and font',
  'atlas-currency': 'the last currency rates fetched and the rates typed in on this phone',
  'atlas-radio': 'the AI radio\'s theme and choices on this phone',
  'atlas-translator': 'the Translator\'s chosen languages and recent translations on this phone',
  'atlas-artifacts': 'local drafts and their revisions may contain confidential material; export individual files explicitly',
  'atlas-command-palette': 'local navigation preferences and recent screens',
  'atlas-model-routing': 'configured downloaded model IDs belong to this device',
  'atlas-generation-profiles': 'profiles belong to exact local model IDs and device-specific context limits',
  'atlas-model-speed': 'measured speed of this phone\'s models',
  'atlas-accel-record': 'what each model measured on each accelerator on this phone (hardware-bound)',
  'atlas-spec-benefit': 'whether MTP made each model faster on this phone (hardware-bound)',
  'atlas-slow-hint': 'a hint shown once on this phone',
  'atlas-storage-prefs': 'this phone\'s storage choices',
  'atlas-tuned-models': 'settings tuned for this phone\'s hardware',
  'atlas-instrumental-library-v1': 'points at audio files that exist only on this phone',
  'atlas-long-runs': 'device-bound Long Run state and file paths; private runs have no ordinary chat copy and cannot be restored from another phone',
  'atlas-workflows': 'finished runs can hold bank statements and other private papers',
  'atlas-search-settings': 'holds a search API key',
  'atlas-recordings': 'synced record by record with its audio',
  'atlas-voice-profiles': 'synced with the voice samples',
  'atlas-voice-reference-metadata-v1': 'synced with the voice samples',
  'atlas-quiet-hours': 'the quiet-hours window for notifications on this phone',
  'atlas-reply-feedback': 'feedback on replies waiting for a decision; the excerpts quote private chat text, so they stay on this phone',
  'atlas-first-run': 'whether the first-run setup was finished or skipped on this phone',
  'atlas-privacy-log': 'the log of what left this phone for remote servers, kept on this phone for the person to read',
  'atlas-remote-usage': 'token and cost counts for remote model calls made from this phone',
  'atlas-mcp-servers': 'MCP server addresses and any tokens belong to this device; a token must be entered again by hand on another device, so the list is not carried over',
  'atlas-extension-hooks': 'hooks run shell commands on this device; restoring them on another device would run commands the person did not set up there',
  'atlas-file-checkpoints': 'saved copies of files before tool edits on this device; their paths and sizes are device-bound',
  'atlas-key-pool': 'extra provider API keys for rotation on this device; keys must be entered again by hand on another device',
  'atlas-provider-fallback': 'backup AI servers and model IDs are set up per device; their keys live in the Keychain',
  'atlas-sandbox-backend': 'the chosen Docker or SSH code sandbox belongs to this device and its network',
  'atlas-ssh-hosts': 'SSH host addresses, users and key names belong to this device; keys stay in the secure store',
  'atlas-channels': 'chat channel connections and allowed contacts on this phone; tokens live in the secure store and each device is paired again by hand',
  'atlas-memory-provider-v1': 'the external memory provider and its account id; the key lives in the Keychain and is entered again on another device',
  'atlas-x-search-settings': 'the xAI X-search model choice for this device; the xAI key stays in the Keychain and is entered again by hand',
  'atlas-model-measurements': 'measured speed and tool accuracy of models on this device, used to recommend models here',
  'atlas-output-artifacts': 'generated output files with local paths on this device; export the files themselves',
  'atlas-reply-drafts': 'reply drafts waiting for a decision quote private chat text, so they stay on this device',
  'atlas-retry-queue': 'queued retries can quote private chat text and act on this device, so they are not carried over',
  'atlas-model-compare-reports-v1': 'measured speed and memory of this device\'s models; results describe this device and are kept here for reference',
  'atlas-market-research-starter': 'whether the Market Research starter project was offered or hidden on this device; the starter project itself is backed up with projects',
  'atlas-local-profiles': 'measured performance profiles and overrides belong to this device, model IDs and engine version',
  'atlas-skill-runs': 'saved skill runs describe jobs on this device and can quote private step output; finished work stays in the notes and files that are backed up',
  'atlas-webhook-rules': 'webhook commands and outbound requests belong to this device; restoring them elsewhere would run actions the person did not set up there',
  'atlas-mcp-call-ledger': 'idempotency records for MCP writes on this device; a restore must not suppress or repeat writes on another device',
  'atlas-release-check-v1': 'the last release update check belongs to this device; a restored device checks again for itself',
  'atlantis-shell-prefs': 'sidebar and inspector state for this window; a small local layout preference, not carried to another device',
  'atlantis-home-layout': 'Home section order, hidden sections and dismissed review notices on this device; a small local layout preference, not carried to another device',
  'atlantis-widget-instances': 'open and pinned tool widgets and half-finished values on this device; private widget entries and device layout belong to this device and are set up again there',
};
// Never export or restore credentials, vault contents, or authentication state.
export const EXCLUDED_BACKUP_KEYS = /auth|passphrase|lock|vault|keychain|credential|secret|token|api.?key|atlas-search-settings/i;
const SENSITIVE_FIELDS = /api.?key|secret|token|password|passphrase|credential/i;
// Settings about text length that merely contain the word "token" (maxTokens, contextTokens, tokensPerSecond).
// They are not credentials, and stripping them reset the value on every restore and sync.
const TOKEN_COUNT_FIELDS = /^(max|min|context|ctx|n|num|total|prompt|completion|generated|reserved)[-_]?tokens?($|[-_A-Z0-9])|^tokens[-_]?(per|limit|used|count|budget)/i;
const isSensitiveField = (key: string) => SENSITIVE_FIELDS.test(key) && !TOKEN_COUNT_FIELDS.test(key);
function stripSensitiveFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSensitiveFields);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !isSensitiveField(key))
      .map(([key, item]) => [key, stripSensitiveFields(item)]));
  }
  return value;
}
export function sanitizeBackupValue(raw: string): string | null {
  try { return JSON.stringify(stripSensitiveFields(JSON.parse(raw))); }
  catch { return null; }
}

/** Ids of projects that are protected (PIN or sealed). Anything made from their documents must not leave this phone in readable form. */
function protectedProjectIds(): Set<string> {
  try {
    const { useProjectStore } = require('../stores/projectStore'); // NOSONAR: lazy so this module stays light
    return new Set(useProjectStore.getState().projects.filter((p: any) => p.pinVerifier || p.protectedBlob).map((p: any) => p.id));
  } catch { return new Set(); }
}

/**
 * Practice questions and courses made from a protected project's documents are derived from protected material, but they live in
 * ordinary stores. They are left out of backups and sync so protected content never travels as readable text. The same rule
 * hides a protected Business project's profile, leads and outreach records, and a scheduled lead check tied to it.
 */
// eslint-disable-next-line complexity -- one shared sanitizer covers six protected keys and their nested maps.
export function stripProtectedDerivatives(key: string, raw: string): string {
  const byProject = key === 'atlas-business-profiles' || key === 'atlas-leads' || key === 'atlas-outreach';
  if (!byProject && key !== 'atlas-exercises' && key !== 'atlas-topics' && key !== 'atlas-schedule') return raw;
  const locked = protectedProjectIds();
  if (!locked.size) return raw;
  try {
    const parsed = JSON.parse(raw);
    const state = parsed?.state;
    if (!state) return raw;
    if (key === 'atlas-topics' && Array.isArray(state.courses)) state.courses = state.courses.filter((c: any) => !(c?.projectId && locked.has(c.projectId)));
    if (key === 'atlas-exercises' && state.exercises && typeof state.exercises === 'object') {
      const drop = Object.keys(state.exercises).filter((id) => { const p = state.exercises[id]?.projectId; return p && locked.has(p); });
      for (const id of drop) { delete state.exercises[id]; if (state.progress) delete state.progress[id]; }
      if (Array.isArray(state.exams)) state.exams = state.exams.filter((e: any) => !(e?.projectId && locked.has(e.projectId)));
    }
    if (byProject && state.byProject && typeof state.byProject === 'object') {
      for (const id of Object.keys(state.byProject)) if (locked.has(id)) delete state.byProject[id];
    }
    if (key === 'atlas-leads') {
      if (state.lastCheckedAt && typeof state.lastCheckedAt === 'object') {
        for (const id of Object.keys(state.lastCheckedAt)) if (locked.has(id)) delete state.lastCheckedAt[id];
      }
      if (state.searchRuns && typeof state.searchRuns === 'object') {
        for (const runId of Object.keys(state.searchRuns)) {
          if ([...locked].some((id) => runId.startsWith(`${id}:`))) delete state.searchRuns[runId];
        }
      }
    }
    if (key === 'atlas-schedule' && Array.isArray(state.tasks)) {
      state.tasks = state.tasks.filter((task: any) => !(task?.lead?.projectId && locked.has(task.lead.projectId)));
    }
    return JSON.stringify(parsed);
  } catch { return raw; }
}
