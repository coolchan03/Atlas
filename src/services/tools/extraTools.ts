/**
 * Tools added in the December 2026 feature round, gathered here so registry.ts and handlers.ts each carry one line for all of
 * them. Each tool's behaviour lives in its own module; this file only lists the specs and sends a call to the right runner.
 */
import type { ToolDefinition } from './types';
import { SCREEN_TOOL_SPECS, SCREEN_TOOL_IDS } from '../../windowsHost/screenTools';
import { VSCODE_TOOL_SPECS } from '../../windowsHost/vscodeTool';

export const EXTRA_TOOL_SPECS: ToolDefinition[] = [
  ...SCREEN_TOOL_SPECS,
  ...VSCODE_TOOL_SPECS,
];

/** Permission groups for these tools, shown with the other groups on the tools screen (chatTools.ts). */
export const EXTRA_TOOL_GROUPS: Array<{ id: string; label: string; hint: string; tools: string[] }> = [
  { id: 'screen', label: 'Screen control', hint: 'Windows app only: look at the screen, click, type and press keys. Turn on Screen control under Coding rules too. Asks before every action', tools: ['screen_look', 'screen_click', 'screen_type', 'screen_key'] },
  { id: 'devlinks', label: 'Developer links', hint: 'Open files in VS Code on this PC', tools: ['open_in_vscode'] },
];

/** When each tool is worth sending with a message (relevantTools.ts). */
export const EXTRA_TRIGGERS: Record<string, RegExp> = {
  screen_look: /\b(screen|window|click|press|button|desktop|app on (my|the) (pc|computer)|open .{0,30}(app|program|settings)|what('s| is) (open|on))\b/i,
  screen_click: /\b(screen|window|click|press|button|desktop)\b/i,
  screen_type: /\b(type|enter|fill|write) .{0,40}\b(in|into)\b|\bscreen\b/i,
  screen_key: /\b(press|shortcut|ctrl|alt|enter|tab|escape|key)\b/i,
  open_in_vscode: /\b(vs ?code|visual studio code|open .{0,30}(editor|file|line))\b/i,
};

export const EXTRA_TOOL_IDS = new Set(EXTRA_TOOL_SPECS.map((s) => s.id));

/** Runs one of the tools above. Each runner is required on first use (require, not import(), so Jest runs it too). */
export async function runExtraTool(name: string, args: Record<string, unknown>): Promise<string> {
  if (SCREEN_TOOL_IDS.has(name)) return (require('../../windowsHost/screenTools') as typeof import('../../windowsHost/screenTools')).runScreenTool(name, args);
  if (name === 'open_in_vscode') return (require('../../windowsHost/vscodeTool') as typeof import('../../windowsHost/vscodeTool')).runVscodeTool(args);
  throw new Error(`Unknown tool: ${name}`);
}
