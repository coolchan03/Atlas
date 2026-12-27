/** The library's data and actions, shared by the Tools library screen and Home's favorite tools. */
import { useMemo } from 'react';
import { listWidgets } from '../widgets/host/registry';
import { useWidgetInstances, pinnedIn } from '../widgets/host/instances';
import { presentWidget } from '../widgets/host/presenter';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { toolOfferedHere } from '../services/tools/shellTool';
import { useSkills } from '../skills/skillsStore';
import { useAgentStore } from '../stores/agentStore';
import { go, goTab } from '../shell/destinations';
import { buildCatalog, type LibraryItem } from './catalog';
import { registerAppUtilities } from './appUtilities';
import { useHiddenTools } from './hiddenTools';
import { isToolKeyReady, toolKeyRequirement } from '../services/tools/toolCredentials';

export function useToolsLibrary() {
  registerAppUtilities();
  const skills = useSkills((s) => s.skills);
  const agents = useAgentStore((s) => s.agents);
  const favorites = useWidgetInstances((s) => s.favorites);
  const recent = useWidgetInstances((s) => s.recent);
  const instances = useWidgetInstances((s) => s.instances);
  const hidden = useHiddenTools((s) => s.hidden);
  const allItems = useMemo(() => buildCatalog({
    // Utilities this build cannot show (another platform's screen) are left out, not listed as dead entries.
    widgets: listWidgets()
      .filter((w) => w.kind !== 'utility' || !w.unavailable?.())
      .map((w) => ({ id: w.id, title: w.title, description: w.description, icon: w.icon, category: w.category, kind: w.kind, unavailable: w.unavailable })),
    agentTools: (AVAILABLE_TOOLS as any[]).filter((tool) => !tool.hidden && toolOfferedHere(tool)),
    skills,
    agents: agents as any,
  }), [skills, agents]);
  // Hidden tools stay out of the main list, search and Home favorites; the library screen lists them under Hidden tools.
  const items = useMemo(() => allItems.filter((i) => !hidden.includes(i.id)), [allItems, hidden]);
  return { items, allItems, hidden, favorites, recent, instances };
}

/**
 * Opens a library entry the way its kind works: a Mini App opens itself, an AI Tool starts a chat with only that tool
 * added for the chat, and a skill or agent opens where it is managed.
 */
export function openLibraryItem(item: LibraryItem): void {
  if (item.kind === 'background') {
    const toolId = item.id.replace(/^tool:/, '');
    // A keyed tool cannot start a chat until its key is saved; send the person to Tools to add the key.
    if (toolKeyRequirement(toolId) && !isToolKeyReady(toolId)) return go('Tools');
    return go('Chat', { starter: `Use the ${item.title} tool: `, scopedTools: [toolId] });
  }
  if (item.kind === 'skill') return go('Skills');
  if (item.kind === 'agent') return goTab('AgentsTab');
  if (item.unavailable) return;
  const store = useWidgetInstances.getState();
  const id = store.open(item.id);
  const inst = useWidgetInstances.getState().instances[id];
  if (inst) presentWidget(inst, go);
}

/** Pins a tool to a place ('home' or 'project:<id>'), or unpins it when it is already there. Returns true when pinned. */
export function togglePin(widgetId: string, place: string): boolean {
  const store = useWidgetInstances.getState();
  const existing = pinnedIn(store.instances, place).find((i) => i.widgetId === widgetId);
  if (existing) {
    store.setPinned(existing.id, false);
    if (!existing.dirty) store.remove(existing.id);
    return false;
  }
  const id = store.open(widgetId, { place });
  useWidgetInstances.getState().setPinned(id, true, place);
  return true;
}
