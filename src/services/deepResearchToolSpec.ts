/**
 * The deep_research tool description, kept in its own small module so the tool registry can list it without loading the
 * research runner (which imports the tool handlers).
 */
import type { ToolDefinition } from './tools/types';

/** The most searches one deep_research tool call may run. The model can call the tool again when it needs more. */
export const MAX_RESEARCH_SEARCHES = 12;
export const DEFAULT_RESEARCH_SEARCHES = 5;

export const DEEP_RESEARCH_TOOL_SPECS: ToolDefinition[] = [{
  id: 'deep_research',
  name: 'deep_research',
  displayName: 'Deep research',
  icon: 'search',
  requiresNetwork: true,
  description: 'Research a question on the web with as many searches as it needs, read the best pages and get a source-cited evidence brief. Use it for open questions that need many sources, comparisons, current facts, pros and cons or a report. Give searches 1 to 12 for one call (default 5); call the tool again for more. Cite the numbered sources in your answer and never invent a fact the brief does not support.',
  parameters: {
    question: { type: 'string', description: 'The research question, clear and on its own', required: true },
    searches: { type: 'number', description: 'How many web searches to run for this call, 1 to 12 (default 5)' },
    focus: { type: 'string', description: 'Optional angle to focus on, such as pricing, safety or recent changes' },
  },
}];
