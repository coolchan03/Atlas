/**
 * Some tool calls are clearly what the person just asked for. When the user's own message says "search the web for...",
 * "draft an email to...", "build me a web page" or gives a link, the matching tool runs without a second question.
 * This only looks at the person's message, never at text from the web or a file. Send tools are never automatic.
 * A direct slash tool call is checked in the tool gate with the offered tool list, the skill list and the tool's risk.
 */
export interface ImplicitRequestRule {
  tools: readonly string[];
  asks: (message: string) => boolean;
}

/** The tools a message can ask for directly. Kept small and plain so it is easy to check by hand. */
export const IMPLICIT_REQUEST_RULES: readonly ImplicitRequestRule[] = [
  {
    tools: ['web_search'],
    asks: (m) => /\b(search|look ?up|google|search online|check online|find out|what'?s the latest|latest news|news about)\b/i.test(m),
  },
  {
    tools: ['read_url'],
    asks: (m) => /https?:\/\/\S+/i.test(m) || /\b(open|read|visit|check)\b.*\b(link|url|page|website|site)\b/i.test(m),
  },
  {
    tools: ['calendar_events'],
    asks: (m) => /\b(my calendar|calendar|schedule|agenda|appointments?|events?|what(?:'s| is) on)\b/i.test(m),
  },
  {
    tools: ['add_calendar_event'],
    asks: (m) => /\b(add|put|schedule|set up|create|book)\b.*\b(calendar|appointment|event|meeting)\b/i.test(m),
  },
  {
    tools: ['draft_message'],
    asks: (m) => /\b(draft|write|compose|reply to)\b.*\b(text|message|email|letter|reply)\b/i.test(m),
  },
  {
    tools: ['remember'],
    asks: (m) => /\b(remember|keep in mind|don'?t forget|note that)\b/i.test(m),
  },
  {
    tools: ['schedule_task'],
    asks: (m) => /\b(remind me|set a (timer|reminder|alarm)|schedule (a|an|the|my))\b/i.test(m),
  },
  {
    tools: ['create_web_page', 'build_mini_app'],
    asks: (m) => /\b(build|make|create|design)\b.*\b(web ?page|web ?site|site|html page)\b/i.test(m),
  },
  {
    tools: ['coding_task'],
    asks: (m) => /\b(build|make|create|write|code|program|fix)\b.*\b(web ?page|web ?site|site|app|game|program|script|code|function)\b/i.test(m),
  },
];

/** Tool names this message asks for in plain words. Empty when the message asks for nothing specific. */
export function toolsImplicitlyRequested(message: string | undefined): string[] {
  const text = (message || '').trim();
  if (!text) return [];
  const out: string[] = [];
  for (const rule of IMPLICIT_REQUEST_RULES) {
    if (rule.asks(text)) out.push(...rule.tools);
  }
  return [...new Set(out)];
}

/** True when the person's own message directly asks for this tool. */
export function isImplicitlyRequested(tool: string, message: string | undefined): boolean {
  return toolsImplicitlyRequested(message).includes(tool);
}
