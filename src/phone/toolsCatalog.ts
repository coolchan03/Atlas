/**
 * What the Tools destination lists, grouped for a phone page: widgets first (the thing people come for most), then the
 * offline tools from Home, then the switches for what the model may use. Pure, so the grouping is tested without a device.
 */
export interface ToolEntry { id: string; title: string; description: string; icon: string; screen?: string; action?: 'coding-chat' }
export interface ToolGroup { id: string; title: string; entries: ToolEntry[] }

const WIDGET_SCREENS = new Set(['CanvasWidget', 'WidgetDesigner']);

export const TOOL_SETTINGS: ToolEntry[] = [
  { id: 'tool-switches', screen: 'Tools', icon: 'sliders', title: 'Tools the model may use', description: 'Turn tools on or off for new chats, and safe mode' },
  { id: 'approvals', screen: 'Approvals', icon: 'shield', title: 'Approvals', description: 'Tool calls waiting for your yes' },
  { id: 'agent-activity', screen: 'AgentActivity', icon: 'activity', title: 'Agent activity', description: 'What tools and agents did and are doing' },
  { id: 'tool-audit', screen: 'ToolAudit', icon: 'list', title: 'Tool log', description: 'Every tool call, with what it read and wrote' },
];

/** Splits the Home tool tiles into widgets and tools, and adds the tool settings. Empty groups are dropped. */
export function groupTools(tiles: readonly { screen?: string; action?: string; icon: string; title: string; meta: string; id: string }[]): ToolGroup[] {
  const entries: ToolEntry[] = tiles.map((t) => ({
    id: t.id, title: t.title, description: t.meta, icon: t.icon, screen: t.screen,
    action: t.action === 'coding-chat' ? 'coding-chat' : undefined,
  }));
  return [
    { id: 'widgets', title: 'Widgets', entries: entries.filter((e) => e.screen && WIDGET_SCREENS.has(e.screen)) },
    { id: 'tools', title: 'Tools', entries: entries.filter((e) => !e.screen || !WIDGET_SCREENS.has(e.screen)) },
    { id: 'settings', title: 'Tool settings', entries: TOOL_SETTINGS },
  ].filter((g) => g.entries.length > 0);
}
