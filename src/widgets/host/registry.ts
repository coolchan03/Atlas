/** The one list of widgets. Each tool registers once; the Tools library, Home, projects, chats and agents all read from here. */
import type { ToolCategory, WidgetDefinition } from './types';

const widgets = new Map<string, WidgetDefinition<any>>();

export function registerWidget<S>(def: WidgetDefinition<S>): void {
  if (!def.presentations.length) throw new Error(`Widget ${def.id} needs at least one presentation`);
  widgets.set(def.id, def as WidgetDefinition<any>);
}

export const getWidget = (id: string): WidgetDefinition<any> | undefined => widgets.get(id);

export const listWidgets = (category?: ToolCategory): WidgetDefinition<any>[] =>
  [...widgets.values()].filter((w) => !category || w.category === category).sort((a, b) => a.title.localeCompare(b.title));

/** Plain-words search over title, description and category, for the Tools library and the command palette. */
export function searchWidgets(query: string): WidgetDefinition<any>[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return listWidgets();
  return listWidgets().filter((w) => {
    const hay = `${w.title} ${w.description} ${w.category}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

export function _clearWidgetsForTesting(): void { widgets.clear(); }
