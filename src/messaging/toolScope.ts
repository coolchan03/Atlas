/**
 * Live message channels (Telegram, Discord, Slack, WhatsApp, Signal) are conversational only:
 * no files, commands, web search, browser, calendar or sending tools run from a message (audit C13/N13).
 * These helpers give one precise limitation sentence and detect messages that clearly ask for such tools.
 */

export const CHANNEL_TOOL_SCOPE = 'conversational' as const;

export function toolLimitationFor(label: string): string {
  return `Messages from ${label} are answered in plain text only. No files, commands, web search, browser, calendar or other tools run from ${label}. For tasks that need tools, use Atlantis on the computer.`;
}

/** True when a message clearly asks for a tool action that a plain-text channel cannot do. */
export function messageRequestsComputerTools(text: string): boolean {
  const t = String(text ?? '').trim();
  if (!t) return false;
  const patterns: RegExp[] = [
    /\b(run|execute)\s+(a\s+|the\s+|this\s+|my\s+)?(command|script|shell|powershell|bash|terminal|test|tests|build|code)\b/i,
    /\b(open|read|write|edit|create|delete|remove|move|copy|rename|download|upload|install|uninstall)\s+(the\s+|a\s+|an\s+|my\s+|this\s+)?(file|folder|directory|document|doc|pdf|spreadsheet|photo|image|repo|repository|project|workspace|app|program)\b/i,
    /\b(search|look\s+up|browse|open|visit|check|fetch|read)\b[^.?!]{0,40}\b(web|online|internet|website|web\s?site|url|link|google|page)\b/i,
    /\b(web_search|read_url|run_shell|browse_|calendar|email|send\s+(a\s+|an\s+|the\s+|my\s+)?(message|text|email|file|attachment)|text\s+(him|her|them|my))\b/i,
    /\b(shell|terminal|powershell|bash|command\s+line|ssh|git\s+(clone|pull|push|commit|checkout))\b/i,
    /\b(delete|move|rename|edit|write)\s+(a\s+|the\s+|my\s+)?files?\b/i,
  ];
  return patterns.some((re) => re.test(t));
}
