/**
 * What the Tools destination lists, grouped for a phone page: widgets first (the thing people come for most), then the
 * offline tools from Home, then the switches for what the model may use. Pure, so the grouping is tested without a device.
 */
export interface ToolEntry { id: string; title: string; description: string; icon: string; screen?: string; action?: 'coding-chat'; widgetId?: string }
export interface ToolGroup { id: string; title: string; entries: ToolEntry[] }

const WIDGET_SCREENS = new Set(['CanvasWidget', 'WidgetDesigner']);

export const TOOL_SETTINGS: ToolEntry[] = [
  { id: 'tool-switches', screen: 'Tools', icon: 'sliders', title: 'Tools the model may use', description: 'Turn tools on or off for new chats, and safe mode' },
  { id: 'approvals', screen: 'Approvals', icon: 'shield', title: 'Approvals', description: 'Tool calls waiting for your yes' },
  { id: 'agent-activity', screen: 'AgentActivity', icon: 'activity', title: 'Agent activity', description: 'What tools and agents did and are doing' },
  { id: 'tool-audit', screen: 'ToolAudit', icon: 'list', title: 'Tool log', description: 'Every tool call, with what it read and wrote' },
];

/** A tool registered with the shared widget host, as the Tools page lists it. */
export interface HostWidget { id: string; title: string; description: string; icon: string }

/**
 * Splits the Home tool tiles into widgets and tools, and adds the tool settings. Widgets registered with the shared widget
 * host come first in Widgets, so one registration reaches the phone too. Empty groups are dropped.
 */
export function groupTools(tiles: readonly { screen?: string; action?: string; icon: string; title: string; meta: string; id: string }[], hosted: readonly HostWidget[] = []): ToolGroup[] {
  const hostEntries: ToolEntry[] = hosted.map((w) => ({ id: `widget-${w.id}`, title: w.title, description: w.description, icon: w.icon, widgetId: w.id }));
  const entries: ToolEntry[] = tiles.map((t) => ({
    id: t.id, title: t.title, description: t.meta, icon: t.icon, screen: t.screen,
    action: t.action === 'coding-chat' ? 'coding-chat' : undefined,
  }));
  return [
    { id: 'widgets', title: 'Widgets', entries: [...hostEntries, ...entries.filter((e) => e.screen && WIDGET_SCREENS.has(e.screen))] },
    { id: 'tools', title: 'Tools', entries: entries.filter((e) => !e.screen || !WIDGET_SCREENS.has(e.screen)) },
    { id: 'settings', title: 'Tool settings', entries: TOOL_SETTINGS },
  ].filter((g) => g.entries.length > 0);
}
