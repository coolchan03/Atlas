/**
 * Settings in the eleven categories of the Atlantis spec (part 13). Each page appears once: Easy mode lives in
 * Appearance and Diagnostics in its own category, with no second copy. Tools you use (job applications, PDF forms,
 * the database browser...) are not settings and moved to the Tools library; Atlas and its offline library moved into
 * the Atlas agent. Pure, so the screen and the search share it.
 */
export interface SettingsItem { icon: string; title: string; desc: string; screen: string; params?: object }
export interface SettingsCategory { id: string; label: string; items: SettingsItem[] }

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  { id: 'appearance', label: 'Appearance', items: [
    { icon: 'droplet', title: 'Appearance & AI style', desc: 'Theme, colors, font, text size, easy mode, bottom bar, and how talkative the AI is', screen: 'Appearance' },
    { icon: 'image', title: 'Background images', desc: 'Set a background photo for any screen', screen: 'BackgroundSettings' },
  ] },
  { id: 'models', label: 'Models', items: [
    { icon: 'cpu', title: 'Model manager', desc: 'Installed models, loading, memory use and troubleshooting', screen: 'ModelManager' },
    { icon: 'download', title: 'Models', desc: 'Browse, download and load text, image and voice models', screen: 'ModelsTab' },
    { icon: 'package', title: 'My models', desc: 'Delete models, move them to an SD card, add vision files', screen: 'MyModels' },
    { icon: 'sliders', title: 'Model Settings', desc: 'System prompt, generation, and performance', screen: 'ModelSettings' },
    { icon: 'wifi', title: 'Remote Servers', desc: 'Use models running on a computer on your Wi-Fi (Ollama, LM Studio...)', screen: 'RemoteServers' },
    { icon: 'repeat', title: 'Backup servers', desc: 'Try another remote server and rotate API keys when the active server fails', screen: 'BackupServers' },
  ] },
  { id: 'agents', label: 'Agents', items: [
    { icon: 'users', title: 'Agent directory', desc: 'Every agent, what it can do, and its settings', screen: 'AgentsTab' },
    { icon: 'life-buoy', title: 'Atlas agent', desc: 'Emergency help, the offline library and off-grid mode, all offline', screen: 'AtlasHub' },
    { icon: 'zap', title: 'Skills', desc: 'Reusable instructions in the SKILL.md format: import, switch on or off, call with /name', screen: 'Skills' },
    { icon: 'anchor', title: 'Hooks', desc: 'Run a shell command before or after a tool call, or when a chat starts or ends', screen: 'Hooks' },
    { icon: 'check-square', title: 'Approvals', desc: 'Drafts Atlantis prepared for you. Nothing is sent before you share it', screen: 'Approvals' },
  ] },
  { id: 'projects', label: 'Projects', items: [
    { icon: 'folder', title: 'Projects', desc: 'Your projects and their files, chats and tools', screen: 'ProjectsTab' },
    { icon: 'github', title: 'GitHub', desc: 'Let Atlantis read your repos and change its own branches, with your yes for each change', screen: 'GitHub' },
    { icon: 'code', title: 'Code workspace', desc: 'Coding rules, the code sandbox, the editor and the GitHub steps', screen: 'CodeWorkspace' },
    { icon: 'box', title: 'Code sandbox', desc: 'Choose the built-in sandbox, Docker on Windows or a saved SSH host for run_code', screen: 'SandboxBackend' },
  ] },
  { id: 'memory', label: 'Memory', items: [
    { icon: 'database', title: 'Memory and knowledge', desc: 'What is remembered, where it came from, and which chats can use it', screen: 'MemoryCenter' },
    { icon: 'cloud', title: 'Memory provider', desc: 'Store and recall facts on this device, Mem0, Supermemory or your own memory server', screen: 'MemoryProvider' },
    { icon: 'user', title: 'About you', desc: 'Your details, standing instructions, saved memories, and web form autofill', screen: 'AboutYou' },
    { icon: 'bookmark', title: 'Pinned', desc: 'Answers you pinned from any chat, in one place', screen: 'Pins' },
    { icon: 'share-2', title: 'People, projects and places', desc: 'Who and what comes up across your chats, and how they connect', screen: 'Ontology' },
  ] },
  { id: 'tools', label: 'Tools', items: [
    { icon: 'grid', title: 'Tools library', desc: 'Every tool and app, with favorites and pins', screen: 'ToolsLibrary' },
    { icon: 'search', title: 'Tools & Web Search', desc: 'Search provider (SearXNG, DuckDuckGo, Exa, Parallel, Tavily) and the tools agents may use', screen: 'Tools' },
    { icon: 'plug', title: 'MCP tool servers', desc: 'Connect tool servers from other apps (MCP): list their tools and let the AI call them, with your yes each time', screen: 'McpServers' },
    { icon: 'eye', title: 'Watchers', desc: 'Web pages, GitHub repos, channels, company results and news Atlantis checks', screen: 'Watchers' },
    { icon: 'send', title: 'Telegram', desc: 'Message Atlantis from your Windows desktop and approve commands from there', screen: 'Telegram' },
    { icon: 'message-square', title: 'Chat channels', desc: 'Answer from Discord, Slack, WhatsApp and Signal with plain text', screen: 'Channels' },
    { icon: 'terminal', title: 'SSH hosts', desc: 'Saved remote computers with key or password login, SSH commands and SFTP file transfer', screen: 'SshHosts' },
  ] },
  { id: 'privacy', label: 'Privacy', items: [
    { icon: 'lock', title: 'Security', desc: 'Passphrase and app lock', screen: 'SecuritySettings' },
    { icon: 'shield', title: 'Assistant settings', desc: 'Reminders and tips, requested Android permissions and assistant device access', screen: 'AssistantAccess' },
    { icon: 'help-circle', title: 'Help and privacy', desc: 'Short guides, what stays on your device, and how to get help', screen: 'Help' },
  ] },
  { id: 'performance', label: 'Performance', items: [
    { icon: 'hard-drive', title: 'Storage', desc: 'Models and data usage', screen: 'StorageSettings' },
  ] },
  { id: 'accessibility', label: 'Accessibility', items: [
    { icon: 'type', title: 'Text size and motion', desc: 'Text size and reduced motion are in Appearance', screen: 'Appearance' },
  ] },
  { id: 'advanced', label: 'Advanced', items: [
    { icon: 'save', title: 'Backup & sync', desc: 'Back up and restore; sync with nearby devices', screen: 'Backup' },
    { icon: 'terminal', title: 'Local API', desc: 'Let other programs on this Windows PC use the active model (OpenAI-compatible and ACP)', screen: 'LocalApi' },
    { icon: 'smartphone', title: 'Device Information', desc: 'Hardware and compatibility', screen: 'DeviceInfo' },
  ] },
  { id: 'diagnostics', label: 'Diagnostics', items: [
    { icon: 'activity', title: 'Self-check', desc: 'Test what works on this device, and see backup, sync, storage and model fit', screen: 'SelfCheck' },
    { icon: 'activity', title: 'Work center', desc: 'All running, waiting, blocked, failed and finished work, with approvals, outputs, model fit and offline drafts', screen: 'WorkCenter' },
    { icon: 'list', title: 'Tasks', desc: 'Scheduled tasks, and running, waiting and failed jobs you can cancel or retry', screen: 'TaskCenter' },
    { icon: 'clipboard', title: 'Tool activity', desc: 'Which tools agents ran, when, and what they returned', screen: 'ToolAudit' },
  ] },
];

/** Search over the categories and the generated index of single settings. Every word must match. */
export function searchSettings(query: string, index: ReadonlyArray<{ label: string; route: string }>, routeTitle: (route: string) => string | undefined) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { pages: [] as SettingsItem[], settings: [] as Array<{ label: string; route: string; page: string }> };
  const hit = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const pages = SETTINGS_CATEGORIES.flatMap((c) => c.items.map((i) => ({ ...i, category: c.label })))
    .filter((i) => hit(`${i.title} ${i.desc} ${i.category}`));
  const seen = new Set<string>();
  const settings = index.filter((s) => hit(s.label)).filter((s) => { const k = `${s.label}|${s.route}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 20).map((s) => ({ ...s, page: routeTitle(s.route) ?? s.route }));
  return { pages, settings };
}

/** The page name to show beside a single setting: its category item's title when there is one. */
export function settingsPageTitle(route: string): string | undefined {
  for (const c of SETTINGS_CATEGORIES) for (const i of c.items) if (i.screen === route) return i.title;
  return undefined;
}
