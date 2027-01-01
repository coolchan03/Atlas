/**
 * Settings ownership: Settings holds defaults, permissions, connections and data policies, not places to do work.
 * The primary categories below hold those controls. Pages that belong to Agents, Projects or Work stay reachable from
 * their primary areas and from Settings search through SETTINGS_PLACES. Pure, so the screen and search share it.
 */
export interface SettingsItem { icon: string; title: string; desc: string; screen: string; params?: object; keywords?: string }
export interface SettingsCategory {
  id: string;
  label: string;
  icon: string;
  description: string;
  items: SettingsItem[];
  /** Show the theme quick selector above this category's items. */
  themeToggle?: boolean;
  /** Show the "Your name" field above this category's items. */
  nameField?: boolean;
  /** Show the low power and performance cards above this category's items. */
  performanceCards?: boolean;
}

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: 'personalize',
    label: 'Personalize',
    icon: 'droplet',
    description: 'Choose how Atlantis looks, how large text is, and how Shelly appears.',
    themeToggle: true,
    items: [
      { icon: 'droplet', title: 'Appearance & AI style', desc: 'Theme, colors, font, text size, easy mode, bottom bar, and how talkative the AI is', screen: 'Appearance' },
      { icon: 'image', title: 'Background images', desc: 'Set a background photo for any screen', screen: 'BackgroundSettings' },
    ],
  },
  {
    id: 'models',
    label: 'Models & Inference',
    icon: 'cpu',
    description: 'One Models hub for installed models, downloads, remote providers, backup providers and performance.',
    items: [
      { icon: 'cpu', title: 'Models', desc: 'Installed models, downloads, remote providers, backup and performance in one place', screen: 'ModelHub', keywords: 'model models download ollama lm studio remote server backup servers installed my models model manager model settings performance context gpu threads temperature inference' },
    ],
  },
  {
    id: 'memory',
    label: 'AI Behavior & Memory',
    icon: 'database',
    description: 'What Atlantis remembers, where it came from, and how it connects to chats.',
    nameField: true,
    items: [
      { icon: 'database', title: 'Memory and knowledge', desc: 'What is remembered, where it came from, and which chats can use it', screen: 'MemoryCenter' },
      { icon: 'book-open', title: 'Learning & memory hub', desc: 'AI learning history and Teach the AI in one place', screen: 'LearningMemory' },
      { icon: 'book-open', title: 'Knowledge & library', desc: 'Knowledge base and offline library in one place', screen: 'KnowledgeLibrary' },
      { icon: 'cloud', title: 'Memory provider', desc: 'Store and recall facts on this device, Mem0, Supermemory or your own memory server', screen: 'MemoryProvider' },
      { icon: 'user', title: 'About you', desc: 'Your details, standing instructions, saved memories, and web form autofill', screen: 'AboutYou' },
      { icon: 'bookmark', title: 'Pinned', desc: 'Answers you pinned from any chat, in one place', screen: 'Pins' },
      { icon: 'share-2', title: 'People, projects and places', desc: 'Who and what comes up across your chats, and how they connect', screen: 'Ontology' },
    ],
  },
  {
    id: 'tools',
    label: 'Tools & Permissions',
    icon: 'tool',
    description: 'What the model may use: tools, web search, skills, hooks and remote runtimes.',
    items: [
      { icon: 'grid', title: 'Tools library', desc: 'Every mini app, AI tool, skill and agent in one library, with favorites and pins', screen: 'ToolsLibrary', keywords: 'tools library apps widgets mini apps ai tools skills agents favorites pins' },
      { icon: 'cpu', title: 'Swarm & team hub', desc: 'Swarm monitor, plugins, channels, coding parity, live artifacts, Memory hub, shared spaces and trust', screen: 'PowerHub', keywords: 'swarm subagents plugins marketplace integrations mcp a2a openapi webhooks channels connectors slack discord whatsapp signal teams email coding worktrees pull request ci security artifacts office pdf unicode memory shared spaces roles trust evidence performance' },
      { icon: 'search', title: 'Model tools & web search', desc: 'Choose the tools the model may use and set the web search provider (SearXNG, DuckDuckGo, Exa, Parallel, Tavily)', screen: 'Tools', keywords: 'tools allowed tools default tools web search provider searxng duckduckgo exa parallel tavily calculator x search' },
      { icon: 'zap', title: 'Skills', desc: 'Instructions that change how the model thinks and writes: import, switch on or off, call with /name', screen: 'Skills', keywords: 'skills instructions writing thinking prompt skill.md slash command' },
      { icon: 'anchor', title: 'Hooks', desc: 'Shell commands that run before or after tool calls and when chats start or end', screen: 'Hooks' },
      { icon: 'box', title: 'Code sandbox', desc: 'Choose the built-in sandbox, Docker on Windows or a saved SSH host for run_code', screen: 'SandboxBackend' },
      { icon: 'terminal', title: 'SSH hosts', desc: 'Saved remote computers with key or password login, SSH commands and SFTP file transfer', screen: 'SshHosts' },
    ],
  },
  {
    id: 'connections',
    label: 'Connections & Channels',
    icon: 'link',
    description: 'Connected accounts, sign-in details and message channels.',
    items: [
      { icon: 'plug', title: 'Connections & automation', desc: 'One hub for MCP servers, APIs and hooks, grouped by free, key needed, sign-in and local', screen: 'ConnectionsAutomation', keywords: 'connections automation mcp servers apis hooks key oauth local hub' },
      { icon: 'github', title: 'GitHub', desc: 'Let Atlantis read your repos and change its own branches, with your yes for each change', screen: 'GitHub' },
      { icon: 'send', title: 'Telegram', desc: 'Message Atlantis from your Windows desktop and approve commands from there', screen: 'Telegram' },
      { icon: 'message-square', title: 'Chat channels', desc: 'Answer from Discord, Slack, WhatsApp and Signal with plain text', screen: 'Channels' },
    ],
  },
  {
    id: 'privacy',
    label: 'Privacy & Security',
    icon: 'shield',
    description: 'Locks, device access and privacy guides.',
    items: [
      { icon: 'lock', title: 'Security', desc: 'Passphrase and app lock', screen: 'SecuritySettings' },
      { icon: 'shield', title: 'Shelly settings', desc: 'Reminders and tips, requested Android permissions and Shelly device access', screen: 'AssistantAccess' },
      { icon: 'help-circle', title: 'Help and privacy', desc: 'Short guides, what stays on your device, and how to get help', screen: 'Help' },
    ],
  },
  {
    id: 'data',
    label: 'Data, Storage & Sync',
    icon: 'hard-drive',
    description: 'Storage use, backups, sync, low power and performance.',
    performanceCards: true,
    items: [
      { icon: 'hard-drive', title: 'Storage', desc: 'Models and data usage', screen: 'StorageSettings' },
      { icon: 'git-merge', title: 'Sync conflicts', desc: 'Compare two versions side by side and choose which to keep or merge', screen: 'SyncConflict', keywords: 'sync conflicts keep both versions two devices nearby backup forked copy duplicate merge resolve conflict' },
      { icon: 'save', title: 'Backup & sync', desc: 'Back up and restore; sync with nearby devices', screen: 'Backup', keywords: 'backup restore sync nearby devices conflicts' },
    ],
  },
  {
    id: 'notifications',
    label: 'Notifications & Automation',
    icon: 'bell',
    description: 'Quiet hours, task alerts and scheduled task defaults.',
    items: [
      { icon: 'clock', title: 'Quiet hours and task alerts', desc: 'Choose when scheduled tasks may run and how they tell you', screen: 'Schedule' },
    ],
  },
  {
    id: 'accessibility',
    label: 'Accessibility',
    icon: 'type',
    description: 'Text size, motion, contrast and keyboard access.',
    items: [
      { icon: 'type', title: 'Text size, motion and contrast', desc: 'Open text size, reduced motion and contrast controls in Appearance', screen: 'Appearance', params: { section: 'accessibility' } },
    ],
  },
  {
    id: 'desktop',
    label: 'Desktop & Platform',
    icon: 'monitor',
    description: 'Device details and local tools for this platform.',
    items: [
      { icon: 'smartphone', title: 'Device Information', desc: 'Hardware, compatibility, and features that are on other versions', screen: 'DeviceInfo', keywords: 'not available missing feature version android windows web' },
      { icon: 'terminal', title: 'Local API', desc: 'Let other programs on this Windows PC use the active model (OpenAI-compatible and ACP)', screen: 'LocalApi' },
    ],
  },
  {
    id: 'advanced',
    label: 'Advanced & Diagnostics',
    icon: 'activity',
    description: 'Self-checks and the record of tools the agents ran.',
    items: [
      { icon: 'trending-up', title: 'Market Research starter', desc: 'Read about the Market Research starter project, hide it, or restore it later', screen: 'MarketResearchStarter', keywords: 'market research starter project template hypothesis lab statistics paper only hide restore' },
      { icon: 'eye', title: 'Show AI usage details', desc: 'Show or hide token counts, speed, reply time, backend and test details in chat', screen: 'UsageDetails', keywords: 'showGenerationDetails show generation details tokens tok/s speed reply time backend gpu npu probes context diagnostics performance normal chat clean' },
      { icon: 'check-circle', title: 'Diagnostics & self-check', desc: 'Test what works, check engines, tools, storage and database integrity, copy redacted details', screen: 'SelfCheck', keywords: 'diagnostics integrity memory export checks recent failures copy details self check release check checklist smoke test evidence' },
      { icon: 'clipboard', title: 'Tool activity', desc: 'Which tools agents ran, when, and what they returned', screen: 'ToolAudit' },
    ],
  },
];

/**
 * Task-based shortcuts shown only in Settings search. They open the right Models hub tab or the right tool page
 * without adding more rows to the Settings page (L24/L25).
 */
export const SETTINGS_SHORTCUTS: SettingsItem[] = [
  { icon: 'download', title: 'Download or browse models', desc: 'Open Discover in the Models hub to find text, image, voice and transcription models', screen: 'ModelHub', params: { tab: 'discover' }, keywords: 'download model get model browse models add model text image voice transcription' },
  { icon: 'package', title: 'Installed models and files', desc: 'Open Installed in the Models hub to load, test, move or delete models', screen: 'ModelHub', params: { tab: 'installed' }, keywords: 'installed models my models storage delete model sd card model manager load model unload memory' },
  { icon: 'wifi', title: 'Use Ollama or LM Studio', desc: 'Open Providers in the Models hub to connect a remote model server', screen: 'ModelHub', params: { tab: 'providers' }, keywords: 'use ollama lm studio remote model server provider api key network connect remote' },
  { icon: 'repeat', title: 'Failover and API keys for remote models', desc: 'Open Failover & API keys in the Models hub to add a fallback remote server or key pool', screen: 'ModelHub', params: { tab: 'backup' }, keywords: 'backup servers failover fallback server rotate api key remote backup model' },
  { icon: 'sliders', title: 'Advanced model and performance settings', desc: 'Open Performance in the Models hub for generation, context, GPU and speed tuning', screen: 'ModelHub', params: { tab: 'performance' }, keywords: 'model settings performance generation context gpu threads temperature speed tuning advanced' },
  { icon: 'phone', title: 'Voice, speech and calls', desc: 'Set up voice replies, speech input and hands-free calls', screen: 'CallSetup', keywords: 'voice speech text to speech tts talk call microphone' },
  { icon: 'camera', title: 'OCR, receipts and text from images', desc: 'Find the receipt and image text tools in the Tools library', screen: 'ToolsLibrary', keywords: 'ocr receipt scan scan photo image text reader read receipt' },
];

/**
 * Pages that live in their primary app area, not as primary Settings rows. They stay searchable from Settings so a
 * person who looks for them here still finds the right place.
 */
export const SETTINGS_PLACES: SettingsItem[] = [
  { icon: 'users', title: 'Agent directory', desc: 'Your agents, specialists and pals. Open Agents to choose or edit one.', screen: 'AgentsTab' },
  { icon: 'life-buoy', title: 'Atlas agent', desc: 'Emergency help, the offline library and off-grid mode. Open Agents for Atlas.', screen: 'AtlasHub' },
  { icon: 'check-square', title: 'Approvals', desc: 'Drafts and actions waiting for your yes. Open Work to review them.', screen: 'Approvals' },
  { icon: 'folder', title: 'Projects', desc: 'Project workspaces and their files. Open Projects to see them.', screen: 'ProjectsTab' },
  { icon: 'code', title: 'Code workspace', desc: 'Coding rules, the editor and GitHub steps in the code workspace.', screen: 'CodeWorkspace' },
  { icon: 'book', title: 'Learn hub', desc: 'Study planner, exam prep, tutor, practice and travel languages.', screen: 'Learn' },
  { icon: 'folder', title: 'Files & folders', desc: 'Files helper and folder helper in one hub.', screen: 'FilesFolders' },
  { icon: 'file-text', title: 'Documents & data', desc: 'Documents, document editor, CSV editor and previews in one hub.', screen: 'DocumentsData' },
  { icon: 'plug', title: 'MCP tool servers', desc: 'Connect tool servers from other apps (MCP). Also in Connections & automation.', screen: 'McpServers' },
  { icon: 'smartphone', title: 'Android agent mode', desc: 'Agent jobs on this phone with progress, checkpoints, Stop and Resume, and honest limits.', screen: 'AndroidAgentMode' },
  { icon: 'activity', title: 'Work center', desc: 'Running, waiting and finished work. Open Work to review it.', screen: 'WorkCenter' },
  { icon: 'list', title: 'Tasks', desc: 'Scheduled and running device jobs. Open Work or Scheduled tasks to see them.', screen: 'TaskCenter' },
  { icon: 'eye', title: 'Watchers', desc: 'Pages, repos and channels that Atlantis watches. Open Work to see them.', screen: 'Watchers' },
];

const pageKey = (item: SettingsItem): string => `${item.screen}|${JSON.stringify(item.params ?? {})}`;

/**
 * Appearance settings live in folds that the screen opens from a `section` route param. Settings on other screens
 * do not accept a section yet, so they open at the top of the page as before.
 */
const APPEARANCE_SETTING_SECTIONS: Record<string, string> = {
  'corner roundness': 'shape',
  'background picture': 'shape',
  'import a theme': 'shape',
  'distance and speed': 'units',
  'temperature': 'units',
  'layout style': 'workspace',
  'spacing': 'workspace',
  'light or dark': 'colors',
  'background': 'colors',
  'accent color': 'colors',
  'font': 'colors',
  'text size': 'colors',
  'shadows and glow': 'colors',
  'motion': 'colors',
  'chat layout': 'chat',
  'show labels under the icons': 'bar',
  'vibration on taps': 'feel',
  'straight to the point': 'ai',
  'how much it says': 'ai',
  'tone': 'ai',
  'explanations': 'ai',
  'emoji': 'ai',
  'follow-up questions': 'ai',
  'where i am': 'ai',
};

export interface SettingsSearchHit { label: string; route: string; page: string; params?: Record<string, unknown> }

/** Route params that open the section holding one setting, when that screen accepts them. */
export function settingsTargetParams(route: string, label: string): Record<string, string> | undefined {
  if (route !== 'Appearance') return undefined;
  const section = APPEARANCE_SETTING_SECTIONS[label.trim().toLowerCase()];
  return section ? { section } : undefined;
}

/** Search over the primary categories, search-only places and the generated index of single settings. */
export function searchSettings(
  query: string,
  index: ReadonlyArray<{ label: string; route: string; params?: Record<string, unknown> }>,
  routeTitle: (route: string) => string | undefined,
) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { pages: [] as SettingsItem[], settings: [] as SettingsSearchHit[] };
  const hit = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const primaryPages = SETTINGS_CATEGORIES.flatMap((c) => c.items.map((i) => ({ ...i, category: c.label })));
  const shortcutPages = SETTINGS_SHORTCUTS.map((i) => ({ ...i, category: 'Task shortcuts' }));
  const placePages = SETTINGS_PLACES.map((i) => ({ ...i, category: 'App places' }));
  const seenPages = new Set<string>();
  const pages = [...primaryPages, ...placePages, ...shortcutPages]
    .filter((i) => hit(`${i.title} ${i.desc} ${i.category} ${i.screen} ${i.keywords ?? ''}`))
    .filter((i) => { const key = pageKey(i); if (seenPages.has(key)) return false; seenPages.add(key); return true; });
  const seen = new Set<string>();
  const settings: SettingsSearchHit[] = index.filter((s) => hit(s.label)).filter((s) => { const k = `${s.label}|${s.route}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 20).map((s) => {
      const params = s.params ?? settingsTargetParams(s.route, s.label);
      return { label: s.label, route: s.route, page: routeTitle(s.route) ?? s.route, ...(params ? { params } : {}) };
    });
  return { pages, settings };
}

/** Where an older single-purpose model screen now lives inside the Models hub. */
const MODEL_HUB_ROUTE_LABELS: Record<string, string> = {
  ModelManager: 'Models > Installed',
  MyModels: 'Models > Installed',
  ModelsTab: 'Models > Discover',
  RemoteServers: 'Models > Providers',
  BackupServers: 'Models > Failover & API keys',
  ModelSettings: 'Models > Performance',
};

/** The page name to show beside a single setting: the primary item or search-only place when there is one. */
export function settingsPageTitle(route: string): string | undefined {
  for (const c of SETTINGS_CATEGORIES) for (const i of c.items) if (i.screen === route) return i.title;
  if (MODEL_HUB_ROUTE_LABELS[route]) return MODEL_HUB_ROUTE_LABELS[route];
  for (const i of [...SETTINGS_PLACES, ...SETTINGS_SHORTCUTS]) if (i.screen === route) return i.title;
  return undefined;
}
