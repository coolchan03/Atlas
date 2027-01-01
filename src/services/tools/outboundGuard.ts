/**
 * Blocks secret exfiltration through outbound tools (audit AG-013): web addresses, mail, shell or code commands,
 * clipboard/share and MCP servers. A secret is a credential value, not the mere word "password". Shell commands
 * that try to encode or send environment variables or credential files are also refused. Pure.
 */
import type { ToolCall } from './types';
import { normalizeForInspection } from './untrustedContent';

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|passphrase|secret[_-]?key|seed phrase)\b\s*[:=]\s*['"]?[^\s'"]{4,}/i,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/i,
  /\bsk-(?:live-|test-|proj-)?[A-Za-z0-9_-]{16,}\b/,
  /\bpk-(?:live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\b(?:postgres|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:[^@\s]+@/i,
];

const URL_SECRET_PARAM = /[?&](?:api[_-]?key|access[_-]?token|auth[_-]?token|token|password|passwd|secret|key|auth)=([^&#\s]{4,})/i;
const URL_CREDENTIALS = /:\/\/[^/\s:@]+:[^/\s@]+@/;
const EXFIL_COMMAND = /(?:\bcurl\b|\bwget\b|invoke-webrequest|\binvoke-restmethod\b|\biwr\b|\birm\b|\bnc\b|\bnetcat\b|\bsftp\b|\bscp\b|\bftp\b|\bsend-mailmessage\b)[^\n]*(?:\$env:|%[a-z_]+%|get-content|\bcat\b|\btype\b|base64|\.env\b|\.ssh\b|id_rsa|credential|secret|token|password|api[_-]?key)/i;
const CLIPBOARD_EXFIL_COMMAND = /\bset-clipboard\b[^\n]*(?:\$env:|get-content|\.env\b|\.ssh\b|id_rsa|credential|secret|token|password|api[_-]?key)/i;

const URL_TOOLS = new Set(['read_url', 'browse_open', 'web_search', 'x_search', 'agent_reach', 'find_image', 'public_data', 'save_link']);
const CLIPBOARD_TOOLS = new Set(['clipboard_copy', 'share_text']);
const SHELL_TOOLS = new Set(['run_shell', 'run_code', 'coding_task', 'debug_code', 'check_page', 'ssh_exec']);
const SEND_PATTERN = /^(?:email$|github_(?:create|comment|merge|post|close|reopen|review|push|delete|write|upload|publish|open_pr|run_workflow|pull)|ssh_transfer$|browse_type$|browse_click_text$|browse_fill$)/;

/** True when the text carries a credential-looking value. Pure. */
export function containsSecretValue(text: string): boolean {
  if (!text) return false;
  const raw = String(text);
  const normalized = normalizeForInspection(raw);
  return SECRET_PATTERNS.some((rule) => rule.test(raw) || rule.test(normalized));
}

/** True when a URL has credentials or a secret-bearing query parameter. Pure. */
export function urlCarriesSecret(rawUrl: string): boolean {
  if (!rawUrl) return false;
  const url = String(rawUrl).trim();
  return URL_CREDENTIALS.test(url) || (URL_SECRET_PARAM.test(url) && containsSecretValue(url)) || containsSecretValue(url);
}

function stringValues(value: unknown, depth = 0): string[] {
  if (depth > 6 || value === null || value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (typeof value === 'number' || typeof value === 'boolean') return [String(value)];
  if (Array.isArray(value)) return value.flatMap((entry) => stringValues(entry, depth + 1));
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>).flatMap((entry) => stringValues(entry, depth + 1));
  return [];
}

function unsafeUrl(call: ToolCall): boolean {
  const args = call.arguments ?? {};
  const urls = [args.url, args.href, args.link, args.uri].filter((v) => typeof v === 'string' && v.trim().length > 0) as string[];
  if (urls.some(urlCarriesSecret)) return true;
  if (call.name === 'web_search' || call.name === 'x_search' || call.name === 'agent_reach' || call.name === 'find_image' || call.name === 'public_data') {
    const query = typeof args.query === 'string' ? args.query : '';
    return containsSecretValue(query);
  }
  return false;
}

function exfilShell(call: ToolCall): boolean {
  const args = call.arguments ?? {};
  const commands = [args.command, args.code, args.task, args.prompt, args.script, args.input].filter((v) => typeof v === 'string') as string[];
  return commands.some((text) => containsSecretValue(text) || EXFIL_COMMAND.test(text) || CLIPBOARD_EXFIL_COMMAND.test(text));
}

function outboundArgsContainSecret(call: ToolCall): boolean {
  const args = call.arguments ?? {};
  const name = call.name;
  if (URL_TOOLS.has(name)) return unsafeUrl(call);
  if (CLIPBOARD_TOOLS.has(name)) return stringValues(args.text ?? args).some(containsSecretValue);
  if (name === 'email') {
    const action = String(args.action ?? '').toLowerCase();
    if (action === 'draft') return false;
    return stringValues(args).some(containsSecretValue);
  }
  if (SHELL_TOOLS.has(name)) return exfilShell(call);
  if (SEND_PATTERN.test(name)) return stringValues(args).some(containsSecretValue);
  // MCP servers and unknown extension tools are outside the device: any credential-looking argument is refused.
  if (name.startsWith('mcp__')) {
    if (stringValues(args).some(containsSecretValue)) return true;
    const commands = [args.command, args.code, args.script, args.query, args.url].filter((v) => typeof v === 'string') as string[];
    return commands.some((text) => EXFIL_COMMAND.test(text));
  }
  return false;
}

export type OutboundDecision = { allowed: true } | { allowed: false; reason: string; code: 'secret_exfiltration' };

/** Decides whether a tool call would send a secret or credential outside the device. Pure. */
export function checkOutboundCall(call: ToolCall): OutboundDecision {
  if (!outboundArgsContainSecret(call)) return { allowed: true };
  return {
    allowed: false,
    code: 'secret_exfiltration',
    reason: `The "${call.name}" tool was not run because its input looks like it would send a secret or credential outside the device. Passwords, keys and tokens must not be sent through web addresses, mail, shell commands, the clipboard or outside tools. Ask the person to enter the secret themselves, or remove it from the request.`,
  };
}

/** True when a tool can send data outside the device or to another app, for UI summaries and tests. Pure. */
export function isOutboundTool(name: string): boolean {
  return URL_TOOLS.has(name) || CLIPBOARD_TOOLS.has(name) || SHELL_TOOLS.has(name) || SEND_PATTERN.test(name) || name === 'email' || name.startsWith('mcp__');
}
