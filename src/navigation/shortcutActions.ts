import { navigationRef } from '../utils/navigationRef';
import { agentModeOffered } from '../platform/agentScope';
import { startCodingChat } from '../chats/startCodingChat';
import { startAgentChat } from '../chats/startAgentChat';
import { useCommandPaletteOpen, useLayoutsSheetOpen, useShortcutsListOpen } from './commandPaletteOpen';
import { useShellPrefs } from '../design/shellPrefs';
import { openEmergency } from '../shell/destinations';
import { useDesktopLayout } from '../windowsHost/desktopLayout';
import { closeActiveTab, closeBeside, cycleTab, reopenClosedTab, showTab, toggleAssistant } from '../windowsHost/workspaceActions';
import { navigationReadiness } from '../platform/actionReadiness';
import { navigateGuarded, navigateTabGuarded } from './navigateGuarded';
import { SHORTCUTS, describeCombo, type ShortcutAction } from './keyboardShortcuts';
import { parseSettingPaletteId, type PaletteItem } from './commandPalette';

/** One handler per action. Shared by keyboard shortcuts and the command palette, so each action has one definition. */
const open = (screen: string, params?: object) => { void navigateGuarded(screen, params); };
const openTab = (tab: string) => { void navigateTabGuarded(tab); };

export const ACTION_HANDLERS: Partial<Record<ShortcutAction, () => void>> = {
  openCommandPalette: () => useCommandPaletteOpen.getState().setOpen(true),
  newChat: () => open('Chat'),
  newCodingChat: () => { const id = startCodingChat(); open('Chat', id ? { conversationId: id } : undefined); },
  newAgentChat: () => { const id = startAgentChat(); open('Chat', id ? { conversationId: id } : undefined); },
  searchChats: () => open('Search'),
  openSettings: () => openTab('SettingsTab'),
  showShortcuts: () => useShortcutsListOpen.getState().setOpen(true),
  goHome: () => openTab('HomeTab'),
  goChats: () => openTab('ChatsTab'),
  goWorkspace: () => openTab('ProjectsTab'),
  goModels: () => openTab('ModelsTab'),
  openDatabase: () => open('Database'),
  openGitHub: () => open('GitHub'),
  goBack: () => { if (navigationRef.canGoBack()) navigationRef.goBack(); },
  goAgents: () => openTab('AgentsTab'),
  goArtifacts: () => open('Artifacts'),
  goTools: () => open('Tools'),
  goTasks: () => open('TaskCenter'),
  newProject: () => open('ProjectEdit', {}),
  openEmergency,
  toggleSidebar: () => useShellPrefs.getState().toggleSidebar(),
  toggleInspector: () => useShellPrefs.getState().toggleInspector(),
  dockInspectorLeft: () => useDesktopLayout.getState().setInspectorDock('left'),
  dockInspectorRight: () => useDesktopLayout.getState().setInspectorDock('right'),
  toggleAssistant,
  closeBeside,
  closeTab: closeActiveTab,
  nextTab: () => cycleTab(1),
  prevTab: () => cycleTab(-1),
  reopenTab: reopenClosedTab,
  manageLayouts: () => useLayoutsSheetOpen.getState().setOpen(true),
  layoutStandard: () => { useDesktopLayout.getState().applyLayout('Standard'); },
  layoutFocus: () => { useDesktopLayout.getState().applyLayout('Focus'); },
  layoutReview: () => { useDesktopLayout.getState().applyLayout('Review'); },
  openAbout: () => open('About'),
};

/** Screen each palette entry opens, for live menu filtering (audit A01). Actions with no screen are always listed. */
const PALETTE_SCREENS: Partial<Record<string, string>> = {
  openGitHub: 'GitHub', openSettings: 'SettingsTab', goHome: 'HomeTab', goChats: 'ChatsTab', goWorkspace: 'ProjectsTab',
  goAgents: 'AgentsTab', goArtifacts: 'Artifacts', goTools: 'Tools', goTasks: 'TaskCenter', goModels: 'ModelsTab',
  newProject: 'ProjectEdit', openEmergency: 'Emergency',
};

export function paletteEntryReady(id: string, _revision = 0): boolean {
  if (id === 'newAgentChat' && !agentModeOffered()) return false;
  const screen = PALETTE_SCREENS[id];
  return !screen || navigationReadiness(screen).allowed;
}

/** Palette entries for the actions that have a handler. Ids are action ids. */
export const PALETTE_ITEMS: PaletteItem[] = [
  { id: 'newChat', label: 'New chat', kind: 'action', keywords: ['chat', 'conversation'] },
  { id: 'newCodingChat', label: 'New coding chat', kind: 'action', keywords: ['code', 'programming', 'chat'] },
  { id: 'newAgentChat', label: 'New agent chat', kind: 'action', keywords: ['agent', 'computer', 'book', 'long run', 'work'] },
  { id: 'searchChats', label: 'Search everything', kind: 'action', keywords: ['find', 'history', 'settings', 'pages'] },
  { id: 'showShortcuts', label: 'Keyboard shortcuts', kind: 'action', keywords: ['keys', 'hotkeys'] },
  { id: 'openGitHub', label: 'GitHub', kind: 'screen', keywords: ['code', 'repo', 'push'] },
  { id: 'openSettings', label: 'Settings', kind: 'screen', keywords: ['preferences'] },
  { id: 'goHome', label: 'Home', kind: 'screen', keywords: ['start', 'overview'] },
  { id: 'goChats', label: 'Chats', kind: 'screen', keywords: ['conversations', 'history'] },
  { id: 'goWorkspace', label: 'Projects', kind: 'screen', keywords: ['workspace', 'folders'] },
  { id: 'goAgents', label: 'Agents', kind: 'screen', keywords: ['assistant', 'specialist', 'atlas'] },
  { id: 'goArtifacts', label: 'Artifacts', kind: 'screen', keywords: ['documents', 'code', 'saved'] },
  { id: 'goTools', label: 'Tools', kind: 'screen', keywords: ['widgets', 'utilities'] },
  { id: 'goTasks', label: 'Tasks', kind: 'screen', keywords: ['jobs', 'running', 'scheduled'] },
  { id: 'goModels', label: 'Models', kind: 'screen', keywords: ['download', 'llm', 'gguf'] },
  { id: 'newProject', label: 'New project', kind: 'action', keywords: ['create', 'folder'] },
  { id: 'openEmergency', label: 'Atlas emergency agent', kind: 'screen', keywords: ['emergency', 'offline', 'survival', 'sos'] },
  { id: 'toggleSidebar', label: 'Fold or unfold the sidebar', kind: 'action', keywords: ['navigation', 'icons', 'collapse'] },
  { id: 'toggleInspector', label: 'Show or hide the inspector', kind: 'action', keywords: ['panel', 'right', 'files', 'details'] },
  { id: 'dockInspectorLeft', label: 'Dock the inspector on the left', kind: 'action', keywords: ['panel', 'dock', 'left', 'files', 'details'] },
  { id: 'dockInspectorRight', label: 'Dock the inspector on the right', kind: 'action', keywords: ['panel', 'dock', 'right', 'files', 'details'] },
  { id: 'toggleAssistant', label: 'Open or close the assistant beside your work', kind: 'action', keywords: ['ai', 'help', 'ask', 'side', 'chat'] },
  { id: 'closeBeside', label: 'Close the pane beside', kind: 'action', keywords: ['split', 'side by side'] },
  { id: 'reopenTab', label: 'Reopen the last closed tab', kind: 'action', keywords: ['undo', 'tab'] },
  { id: 'manageLayouts', label: 'Window layouts', kind: 'action', keywords: ['save layout', 'arrangement', 'panels'] },
  { id: 'layoutStandard', label: 'Standard layout', kind: 'action', keywords: ['layout', 'reset'] },
  { id: 'layoutFocus', label: 'Focus layout', kind: 'action', keywords: ['layout', 'distraction', 'minimal'] },
  { id: 'layoutReview', label: 'Review layout', kind: 'action', keywords: ['layout', 'inspector'] },
];

/** How each kind of named item opens. A business entry's id is `<projectId>:<tab>`. */
const ITEM_OPENERS: Record<string, (id: string) => void> = {
  chat: (id) => showTab({ kind: 'chat', id }),
  artifact: (id) => showTab({ kind: 'artifact', id }),
  project: (projectId) => open('ProjectDetail', { projectId }),
  agent: (agentId) => open('AgentEdit', { agentId }),
  model: (modelId) => open('ModelTest', { modelId }),
  skill: () => open('Skills'),
  tool: () => open('Tools'),
  business: (place) => { const [projectId, tab] = place.split(':'); open('MyPractice', { projectId, tab }); },
};

/** Runs the handler for a palette entry, or opens the chat, project, artifact, agent, model or setting it names. */
export function runPaletteItem(id: string): void {
  if (!navigationRef.isReady()) return;
  const [kind, ...rest] = id.split(':');
  const itemId = rest.join(':');
  if (itemId && kind in ITEM_OPENERS) return ITEM_OPENERS[kind](itemId);
  if (kind === 'setting' && itemId) {
    const target = parseSettingPaletteId(itemId);
    if (target) open(target.route, target.params);
    return;
  }
  const handler = ACTION_HANDLERS[id as ShortcutAction];
  if (handler) handler();
}

/** The first key combination bound to an action, for showing beside it in menus and the palette. */
export function comboFor(action: string): string | undefined {
  return Object.keys(SHORTCUTS).find((combo) => SHORTCUTS[combo] === action);
}

/** An action's shortcut as the person reads it, such as Ctrl+Shift+P, or null when it has none. */
export function shortcutLabel(action: string): string | null {
  const combo = comboFor(action);
  return combo ? describeCombo(combo) : null;
}
