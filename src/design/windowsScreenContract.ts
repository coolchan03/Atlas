/**
 * Phase 3 Windows screen contract: seven main screens and the desktop arrangement each one must keep at every window size.
 * Pure data plus a helper that combines the contract with planShell, so tests and the desktop shell use the same rules.
 */
import { BREAKPOINTS, SIZES } from './tokens';
import { DESKTOP_OVERFLOW_MENU_BELOW, planShell, type ShellPlan } from './shell';

export interface WindowsScreenContract {
  /** Screen id used in tests and documentation. */
  id: string;
  /** React Navigation route for the screen. */
  route: string;
  /** What the screen is for, in one short sentence. */
  purpose: string;
  /** The desktop layout this screen uses. */
  layout: 'list-detail' | 'three-pane' | 'document' | 'workspace' | 'library' | 'board' | 'settings';
  /** Panes shown when there is room. */
  panes: string[];
  /** The inspector or detail panel opens only on a wide window. */
  inspectorBreakpoint: number | null;
  /** Main controls the screen keeps available in a narrow window too. */
  keeps: string[];
}

export const WINDOWS_SCREEN_CONTRACTS: WindowsScreenContract[] = [
  {
    id: 'home', route: 'HomeTab', purpose: 'Start recent work and open the main areas.', layout: 'list-detail',
    panes: ['sidebar', 'recent work', 'context panel'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['Continue button', 'Recent chats', 'Search', 'Overflow menu'],
  },
  {
    id: 'chats', route: 'ChatsTab', purpose: 'Find chats and projects, and open one beside its context.', layout: 'three-pane',
    panes: ['sidebar', 'chat list', 'conversation', 'inspector'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['Chat list', 'New chat', 'Search', 'Overflow menu'],
  },
  {
    id: 'projects', route: 'ProjectsTab', purpose: 'Browse project folders, files and project chats.', layout: 'list-detail',
    panes: ['sidebar', 'project list', 'project workspace', 'inspector'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['Project list', 'Open project', 'New project', 'Overflow menu'],
  },
  {
    id: 'agents', route: 'AgentsTab', purpose: 'Choose an agent, edit its rules and start a chat.', layout: 'list-detail',
    panes: ['sidebar', 'agent list', 'agent editor', 'inspector'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['Agent list', 'Start chat', 'New agent', 'Overflow menu'],
  },
  {
    id: 'artifacts', route: 'Artifacts', purpose: 'Read and edit saved files, documents and artifacts.', layout: 'document',
    panes: ['sidebar', 'file list', 'document', 'inspector'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['File list', 'Document', 'Save', 'Overflow menu'],
  },
  {
    id: 'tools', route: 'ToolsTab', purpose: 'Open tools, automations and long-running work.', layout: 'workspace',
    panes: ['sidebar', 'tool picker', 'tool workspace', 'inspector'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['Tool picker', 'Tool workspace', 'Search', 'Overflow menu'],
  },
  {
    id: 'settings', route: 'SettingsTab', purpose: 'Find and change every app setting.', layout: 'settings',
    panes: ['sidebar', 'settings categories', 'settings page', 'inspector'], inspectorBreakpoint: BREAKPOINTS.large,
    keeps: ['Settings categories', 'Settings page', 'Search', 'Overflow menu'],
  },
];

export const windowsContract = (id: string): WindowsScreenContract | undefined =>
  WINDOWS_SCREEN_CONTRACTS.find((screen) => screen.id === id);

export interface DesktopViewportResult {
  plan: ShellPlan;
  /** The inspector is visible only when there is room for it and the workspace. */
  inspectorVisible: boolean;
  /** Narrow desktop windows move secondary header actions into an overflow menu. */
  overflowMenus: boolean;
  /** Below this width the sidebar becomes an icon rail. */
  sidebarCollapsed: boolean;
  /** Minimum width kept for the main workspace beside sidebar and optional inspector. */
  minMainWidth: number;
}

/** Applies the Windows desktop layout rules to one window size. */
export function desktopViewport(width: number, height: number, inspectorOpen = false): DesktopViewportResult {
  const plan = planShell({ width, height, target: 'windows', inspectorOpen });
  return {
    plan,
    inspectorVisible: plan.inspector,
    overflowMenus: width < DESKTOP_OVERFLOW_MENU_BELOW,
    sidebarCollapsed: plan.navCollapsed,
    minMainWidth: SIZES.minPane,
  };
}
