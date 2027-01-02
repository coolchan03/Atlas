/**
 * Plain Agent Mode scope per build (audit AG-004 and AG-014). The scope names what Agent Mode may use, what it
 * cannot do and where a person takes over. Android uses first-party tools, permissioned connectors, the share
 * sheet and the file picker; it never controls other installed apps or requests AccessibilityService.
 */
import { currentTarget } from './featureSupport';
import type { BuildTarget } from './capabilities';

// Re-export the Windows agent run session with the other Agent Mode scope rules.
export { AgentRunSession } from '../windowsAgent/agentMode';
export type { AgentCheckpoint, AgentRunState, AgentScope, AgentStepRequest, ObservedWindow } from '../windowsAgent/agentMode';

export interface AgentModeScope {
  target: BuildTarget;
  summary: string;
  permitted: string[];
  notPermitted: string[];
  externalAppControl: 'none' | 'windows-screen-grant' | 'in-app-browser';
  accessibilityServiceRequested: false;
  handoff: string;
}

export const ANDROID_AGENT_LIMITATION =
  'Android cannot control other installed apps. Atlantis does not use AccessibilityService or fake taps. It can open the Android share sheet so you pick an app and press Send; nothing is sent until you confirm.';

const ANDROID_SCOPE: Omit<AgentModeScope, 'target'> = {
  summary:
    'On Android, Agent Mode uses first-party tools, the built-in browser, permissioned connectors, the Android share sheet, the file picker and explicit user handoff. It cannot control other installed apps and never requests AccessibilityService. Sharing only prepares content and opens the share sheet; nothing is sent until you pick an app and press Send.',
  permitted: [
    'First-party Atlantis tools and screens',
    'Websites in the built-in browser, with approval before presses and form fields',
    'Permissioned APIs and connected tools you authorize',
    'Android share sheet (ACTION_SEND) for content you confirm',
    'Android file picker and Storage Access Framework folders you choose',
    'Explicit handoff for a step you do yourself',
  ],
  notPermitted: [
    'Controlling other installed apps',
    'Reading or tapping another app screen',
    'AccessibilityService or hidden overlay automation',
  ],
  externalAppControl: 'none',
  accessibilityServiceRequested: false,
  handoff: 'Android share sheet / Storage Access Framework',
};

const WINDOWS_SCOPE: Omit<AgentModeScope, 'target'> = {
  summary:
    'On Windows, Agent Mode can use this computer with a host grant for screen control, the browser, contained PowerShell commands, files and code. It can move, copy and make folders inside allowed folders, open installed Start menu apps and read a connected mailbox after your yes. Risky steps ask first, and some sites or apps still need you to take over.',
  permitted: [
    'Screen control only after the host grant approves the action',
    'Built-in browser and websites',
    'Contained shell commands with explicit writable roots',
    'Move, copy and make folders inside the Atlas folder, the work folder and picked folders without overwriting',
    'Open installed Start menu apps, files and web addresses after approval',
    'Read email after a mailbox is connected and the step is approved',
    'Files, code and connected tools you authorize',
  ],
  notPermitted: ['Unapproved elevated actions and raw access around protected workspaces'],
  externalAppControl: 'windows-screen-grant',
  accessibilityServiceRequested: false,
  handoff: 'A person takes over when an app or site blocks automation',
};

const WEB_SCOPE: Omit<AgentModeScope, 'target'> = {
  summary:
    'On the web build, Agent Mode searches the web, reads pages, reads and writes files and plans steps. It cannot press buttons or fill forms on a site and cannot control the computer.',
  permitted: ['Web search and page reading', 'Files and documents', 'Plans, long runs and scheduled tasks while the tab stays open'],
  notPermitted: ['Browser automation on sites', 'Desktop screen or shell control', 'Other installed apps'],
  externalAppControl: 'in-app-browser',
  accessibilityServiceRequested: false,
  handoff: 'Copy text or links to use in another app yourself',
};

/** The web build cannot work another app or the computer, so it offers no Agent mode at all. */
export const agentModeOffered = (target: BuildTarget = currentTarget()): boolean => target !== 'web';

/** The reviewable Agent Mode scope for a build. Pure. */
export function agentModeScope(target: BuildTarget): AgentModeScope {
  const base = target === 'android' ? ANDROID_SCOPE : target === 'windows' ? WINDOWS_SCOPE : WEB_SCOPE;
  return { target, ...base, permitted: [...base.permitted], notPermitted: [...base.notPermitted] };
}

/** Short limitation line for the Android Agent Mode summary. */
export function agentModeLimitationLine(target: BuildTarget): string {
  if (target === 'android') return ANDROID_AGENT_LIMITATION;
  if (target === 'windows') return 'Screen control needs a host grant and some sites or apps still need you to take over.';
  return 'This build cannot press buttons or fill in forms on a site.';
}
