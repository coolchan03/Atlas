/**
 * Slash commands: the person types "/" and a name to call a tool or a skill in the same way.
 * The suggestions above the composer list both kinds with an icon that shows which one it is.
 * A tool called this way is added to the turn's tools and needs no second approval, because
 * typing its name is the person's own request. A skill is loaded as instructions, as before.
 */
import { NETWORK_TOOLS, offGridOn } from '../../atlasTools/offGrid';
import { calledSkill, skillSuggestions } from '../../skills/selectSkills';
import type { Skill } from '../../skills/skillsStore';
import { AVAILABLE_TOOLS } from './registry';
import { toolOfferedHere } from './shellTool';
import type { ToolDefinition } from './types';

export type SlashKind = 'skill' | 'tool';

export interface SlashItem {
  kind: SlashKind;
  name: string;
  /** Feather icon: "zap" for a skill, "tool" for a tool. */
  icon: string;
  title: string;
}

const SLASH_WORD = /^\s*\/([a-z0-9_-]+)\b/i;
const SLASH_ONLY = /^\/([a-z0-9_-]*)$/i;
const toToolName = (word: string) => word.toLowerCase().replace(/-/g, '_');

/** Tools a person may call with a slash: shown here, not hidden, and not a network tool while off-grid is on. */
export function slashTools(): ToolDefinition[] {
  const offGrid = offGridOn();
  return AVAILABLE_TOOLS.filter((t) => !t.hidden && toolOfferedHere(t) && !(offGrid && NETWORK_TOOLS.includes(t.id)));
}

/** The tool named at the start of the message ("/web_search rest"), if that tool can be called with a slash. A skill with the same name wins, so "/debug-code" loads the skill and not the tool. */
export function calledSlashTool(message: string, tools: ToolDefinition[] = slashTools(), skills?: Skill[]): ToolDefinition | undefined {
  const m = SLASH_WORD.exec(message);
  if (!m) return undefined;
  if (skills?.length && calledSkill(message, skills)) return undefined;
  const name = toToolName(m[1]);
  return tools.find((t) => t.id === name);
}

/** Tools that match a "/prefix" the person is typing. Empty unless the message is only "/" plus letters. */
export function toolSlashSuggestions(message: string, tools: ToolDefinition[] = slashTools(), limit = 5): ToolDefinition[] {
  const m = SLASH_ONLY.exec(message);
  if (!m) return [];
  const prefix = toToolName(m[1]);
  return tools
    .filter((t) => t.id.startsWith(prefix) || (prefix.length > 0 && t.displayName.toLowerCase().replace(/\s+/g, '_').startsWith(prefix)))
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** The instruction added to the prompt when the person calls a tool with a slash. Empty when no tool was called. */
export function slashToolNote(tool: ToolDefinition | undefined): string {
  if (!tool) return '';
  return `\n\nThe person called the tool "${tool.name}" directly with a slash command. Call the "${tool.name}" tool now with arguments that fit their message. Do not ask them to confirm; calling it was their own request.`;
}

/** The skills and tools offered above the composer for a "/prefix", sorted by name. */
export function slashSuggestions(
  message: string,
  skills: Skill[],
  opts: { tools?: ToolDefinition[]; limit?: number } = {},
): SlashItem[] {
  const tools = opts.tools ?? slashTools();
  const limit = opts.limit ?? 8;
  const skillItems: SlashItem[] = skillSuggestions(message, skills, limit).map((s) => ({
    kind: 'skill', name: s.name, icon: 'zap', title: s.description || s.name,
  }));
  // A tool whose name matches a skill (debug-code / debug_code) stays out of the list: the skill chip calls the skill, and /debug_code calls the tool.
  const toolItems: SlashItem[] = toolSlashSuggestions(message, tools, limit)
    .filter((t) => !skillItems.some((s) => toToolName(s.name) === t.name))
    .map((t) => ({ kind: 'tool', name: t.name, icon: 'tool', title: t.displayName }));
  return [...skillItems, ...toolItems].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
}
