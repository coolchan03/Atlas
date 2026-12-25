/**
 * Explicit platform needs for tools (audit F22). Every tool that is not plain cross-platform work names the
 * operations it needs; the model tool list, the Tools screens, the search palette and the execution boundary
 * all read this same table, so a tool a build cannot run is never offered or executed there.
 */
import { capabilityFor, type BuildTarget, type OperationId } from './capabilities';

export interface ToolRequirement {
  operations: OperationId[];
}

/** Tools that need a specific platform or host operation. Tools not listed here are core and work everywhere. */
export const TOOL_REQUIREMENTS: Record<string, ToolRequirement> = {
  screen_look: { operations: ['screen-control'] },
  screen_launch: { operations: ['screen-control'] },
  screen_focus: { operations: ['screen-control'] },
  screen_wait: { operations: ['screen-control'] },
  screen_click: { operations: ['screen-control'] },
  screen_type: { operations: ['screen-control'] },
  screen_key: { operations: ['screen-control'] },
  screen_scroll: { operations: ['screen-control'] },
  screen_drag: { operations: ['screen-control'] },
  run_shell: { operations: ['shell'] },
  query_database: { operations: ['database'] },
  open_in_vscode: { operations: ['desktop-tools'] },
  email: { operations: ['desktop-tools'] },
  ssh_hosts: { operations: ['desktop-tools'] },
  ssh_exec: { operations: ['desktop-tools'] },
  ssh_transfer: { operations: ['desktop-tools'] },
  git_pull_request: { operations: ['desktop-tools'] },
  capture_api: { operations: ['desktop-tools'] },
  browse_open: { operations: ['browser-webview'] },
  browse_read: { operations: ['browser-webview'] },
  browse_click: { operations: ['browser-webview'] },
  browse_type: { operations: ['browser-webview'] },
  browse_scroll: { operations: ['browser-webview'] },
  browse_back: { operations: ['browser-webview'] },
  browse_resume: { operations: ['browser-webview'] },
  browse_key: { operations: ['browser-webview'] },
  browse_autofill: { operations: ['browser-webview'] },
  calendar_events: { operations: ['device-calendar'] },
  edit_calendar_event: { operations: ['device-calendar'] },
};

/** Operations a tool needs, or an empty list for cross-platform tools. */
export function toolOperations(toolId: string): OperationId[] {
  return TOOL_REQUIREMENTS[toolId]?.operations ?? [];
}

/**
 * True when the build target has every operation this tool needs. `needs-setup` is not enough for a tool: a tool
 * is offered only when it can actually run on that build (the host process is checked separately by toolOfferedHere).
 */
export function toolAvailableOnTarget(toolId: string, target: BuildTarget): boolean {
  return toolOperations(toolId).every((operation) => capabilityFor(operation, target).status === 'available');
}

/** Ids of every tool with a platform requirement. */
export function platformToolIds(): string[] {
  return Object.keys(TOOL_REQUIREMENTS);
}

/** Tools this build cannot use, with a plain reason. Used by capability reports, Execution and filters. */
export function unavailableToolIds(target: BuildTarget): string[] {
  return platformToolIds().filter((id) => !toolAvailableOnTarget(id, target));
}

/**
 * Plain-English reason a tool cannot run on this build, or undefined when its platform needs are met.
 * The execution boundary calls this again when a call arrives, even if a stale list still named the tool.
 */
export function toolUnavailableReason(toolId: string, target: BuildTarget): string | undefined {
  for (const operation of toolOperations(toolId)) {
    const cap = capabilityFor(operation, target);
    if (cap.status !== 'available') {
      const next = cap.action ? ` ${cap.action}` : '';
      return `This build cannot run the ${toolId} tool. ${cap.reason}${next}`;
    }
  }
  return undefined;
}
