/**
 * open_widget: lets an agent (when the person allowed the Widgets tool group) open a compatible widget, optionally with a
 * starting value, for the person to use with its own controls. The agent never operates the widget and nothing in it
 * runs AI. The opened widget is placed in the chat ('chat:<id>'), where the chat shows it inline.
 */
import type { ToolDefinition } from '../../services/tools/types';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { useWidgetInstances } from './instances';
import { getWidget, listWidgets } from './registry';

const invokable = () => listWidgets().filter((w) => w.agentInvokable && !w.unavailable?.());

export const WIDGET_TOOL_SPECS: ToolDefinition[] = [{
  id: 'open_widget',
  name: 'open_widget',
  displayName: 'Open a tool',
  description: 'Open an interactive tool for the person to use directly, such as the calculator. Use list to see which tools can be opened.',
  describe: () => `Open an interactive tool for the person to use with its own controls, in the chat. Tools: ${invokable().map((w) => `${w.id} (${w.description})`).join('; ') || 'none'}. Use action "list" to see them.`,
  icon: 'grid',
  parameters: {
    action: { type: 'string', description: 'open or list', enum: ['open', 'list'], required: true },
    widget: { type: 'string', description: 'For open: the tool id' },
    input: { type: 'string', description: 'For open: an optional starting value, such as a sum for the calculator' },
  },
}];

export function runWidgetTool(args: Record<string, unknown>, context?: { conversationId?: string; projectId?: string }): string {
  if (args.action === 'list') return invokable().map((w) => `${w.id}: ${w.title}. ${w.description}`).join('\n') || 'No tools can be opened here.';
  const id = typeof args.widget === 'string' ? args.widget : '';
  const def = getWidget(id);
  if (!def || !def.agentInvokable) return `There is no tool called "${id}" that can be opened. Use action "list".`;
  const why = def.unavailable?.();
  if (why) return `${def.title} cannot open here: ${why}`;
  const place = context?.conversationId ? `chat:${context.conversationId}` : context?.projectId ? `project:${context.projectId}` : 'home';
  const state = def.fromAgent?.(args);
  try { def.beforeOpen?.(state); } catch (e) { return `${def.title} cannot open here: ${(e as Error).message}`; }
  useWidgetInstances.getState().open(id, { place, state, ephemeral: isPrivatePlace(context) });
  return `Opened ${def.title} for the person${state ? ' with the starting value filled in' : ''}. They use it with its own controls; do not repeat its result unless they ask.`;
}

/** A temporary private chat, a PIN-locked chat or a PIN-locked project: what the agent filled in must not be saved to disk. */
function isPrivatePlace(context?: { conversationId?: string; projectId?: string }): boolean {
  const conv = context?.conversationId ? useChatStore.getState().conversations.find((c) => c.id === context.conversationId) : undefined;
  if (conv && (conv.isPrivate || conv.pinVerifier || conv.protectedBlob)) return true;
  const projectId = context?.projectId ?? conv?.projectId;
  const project = projectId ? useProjectStore.getState().projects.find((p) => p.id === projectId) : undefined;
  return !!project?.pinVerifier;
}
