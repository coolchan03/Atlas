/**
 * Runs the agent_reach tool. Default channels run inside Atlas with the existing search, GitHub API and
 * YouTube caption readers, so they work on Android, web and Windows. Login channels use the local
 * Agent-Reach CLI (desktop/lib/agentReach.cjs) through the Windows app helper. Nothing here logs in,
 * posts or changes anything on a site. Results are plain text for the model, with links to cite.
 */
import { searchWeb, type WebResult } from '../services/tools/webSearchProviders';
import { braveSearch } from '../services/tools/braveSearch';
import { runYoutubeTool } from '../youtube/fetchTranscript';
import { loadGitHubToken } from '../services/github/githubToken';
import { fetchPublicUrl, forceHttps, isBlockedUrl } from '../services/tools/urlSafety';
import { readResponseTextCapped } from '../utils/boundedHtml';
import { callDesktop, desktopExtrasAvailable } from '../windowsHost/host';
import { currentTarget, operationAvailable } from '../platform/featureSupport';
import { AGENT_REACH_CHANNELS, channelInfo, type AgentReachChannel, type AgentReachChannelInfo } from './channels';

const MAX_QUERY_CHARS = 500;
const MAX_URL_CHARS = 2000;
const MAX_PAGE_CHARS = 8000;
const DEFAULT_LIMIT = 5;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const SETUP_STEPS = 'Install it in a terminal with: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip then run: agent-reach setup. Add a channel with: agent-reach add <channel>. Sign in with: agent-reach login <channel>.';
const CLI_SETUP_MESSAGE = `Agent-Reach CLI is not installed on this Windows PC. ${SETUP_STEPS}`;
const IN_APP_READY = 'In-app channels are ready on this device: web, github, youtube, v2ex, bilibili.';
const SIGN_IN_CHANNELS = 'reddit, xiaohongshu, xueqiu, boss, xiaoyuzhou, linkedin, twitter, facebook and instagram';

export type AgentReachChannelState = 'signed-in' | 'needs-login' | 'unknown';

export interface AgentReachChannelStatus {
  id: AgentReachChannel;
  label: string;
  state: AgentReachChannelState;
  experimental?: boolean;
}

export interface AgentReachStatus {
  available: boolean;
  mode: 'in-app' | 'windows';
  installed?: boolean;
  channels?: string[];
  /** Login readiness for each sign-in channel the CLI listed. Empty when the CLI did not report it. */
  channelStates?: AgentReachChannelStatus[];
  raw?: string;
  message: string;
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Removes tokens, passwords and credentials from CLI text before it is shown to the person. Pure. */
export function redactSecrets(value: unknown): string {
  return String(value == null ? '' : value).replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]')
    .replace(/\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|xox[baprs]|AKIA)[-_A-Za-z0-9]{8,}\b/g, '[redacted]')
    .replace(/((?:access[_-]?token|refresh[_-]?token|api[_-]?key|id[_-]?token|token|password|passwd|secret|cookie|session(?:id)?|authorization)\s*[:=]\s*)[^\s,;"']+/gi, '$1[redacted]')
    .replace(/([?&](?:token|key|api_key|access_token|auth|session|sig|signature)=)[^&\s]+/gi, '$1[redacted]');
}

/** Short plain label for one channel login state. Pure. */
export function channelStateLabel(state: AgentReachChannelState): string {
  if (state === 'signed-in') return 'signed in';
  if (state === 'needs-login') return 'needs login';
  return 'login state not reported';
}

/** Keeps only real sign-in channels from the desktop helper and maps their states to known values. Pure. */
export function normalizeChannelStates(raw: unknown): AgentReachChannelStatus[] {
  if (!Array.isArray(raw)) return [];
  const seen: AgentReachChannel[] = [];
  const out: AgentReachChannelStatus[] = [];
  for (const item of raw) {
    const id = String((item as { id?: unknown })?.id ?? '').trim().toLowerCase();
    const info = channelInfo(id);
    if (!info || info.mode !== 'cli' || seen.includes(info.id)) continue;
    const rawState = String((item as { state?: unknown })?.state ?? '');
    const state: AgentReachChannelState = rawState === 'signed-in' || rawState === 'needs-login' ? rawState : 'unknown';
    seen.push(info.id);
    out.push({ id: info.id, label: info.label, state, ...(info.experimental ? { experimental: true } : {}) });
  }
  return out;
}

/** Plain status message for the card and tests. Never claims a channel is usable when its login is unknown. Pure. */
export function formatAgentReachStatus(status: Pick<AgentReachStatus, 'available' | 'installed' | 'channelStates' | 'message'>): string {
  if (!status.installed) return status.message;
  if (!status.available) {
    return `Agent-Reach CLI is installed on this PC, but it did not report channel status. ${IN_APP_READY} Run agent-reach doctor in a terminal to check the sign-in channels.`;
  }
  const states = status.channelStates ?? [];
  const listed = states.length
    ? ` Channels listed by the CLI: ${states.map((s) => `${s.label} (${channelStateLabel(s.state)})`).join(', ')}.`
    : ' The CLI did not list sign-in channel login states; check them in a terminal with: agent-reach channels.';
  return `Agent-Reach CLI is installed on this PC. ${IN_APP_READY} Sign-in channels run through the CLI, and logins stay on this PC.${listed}`;
}

function cleanQuery(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

function cleanUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function resultLimit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_LIMIT;
  return Math.min(10, Math.max(1, Math.floor(n)));
}

/** Numbered search results with links, so the model can cite each one. Pure. */
export function formatResults(results: WebResult[], limit: number): string {
  return results.slice(0, limit).map((result, index) => {
    const lines = [`[${index + 1}] ${result.title || result.url || 'Result'}`];
    if (result.url) lines.push(result.url);
    if (result.snippet) lines.push(clip(result.snippet, 320));
    return lines.join('\n');
  }).join('\n\n');
}

async function webText(query: string, limit: number): Promise<string> {
  const found = await searchWeb(query, braveSearch);
  if (!found.results.length) {
    const notes = found.notes.length ? ` (${found.notes.join('; ')})` : '';
    return `No web results for "${query}"${notes}.`;
  }
  return `Web results for "${query}" from ${found.provider}:\n\n${formatResults(found.results, limit)}`;
}

async function siteText(channel: AgentReachChannelInfo, query: string, limit: number): Promise<string> {
  const found = await searchWeb(`${channel.site ?? ''} ${query}`.trim(), braveSearch);
  if (!found.results.length) return `No ${channel.label} results for "${query}". Try fewer words or web search.`;
  return `${channel.label} results (Agent Reach channel) for "${query}":\n\n${formatResults(found.results, limit)}`;
}

function parseRepoRef(query: string): { owner: string; repo: string } | null {
  const match = query.trim().match(/^(?:https?:\/\/(?:www\.)?github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  if (['search', 'topics', 'orgs', 'users'].includes(owner.toLowerCase())) return null;
  return { owner, repo };
}

function githubError(status: number): string {
  if (status === 401) return 'GitHub did not accept the saved token. Check it in Settings, or remove it to search as a guest.';
  if (status === 403 || status === 429) return 'GitHub is limiting requests right now (rate limit). Try again in a few minutes, or add a GitHub token in Settings.';
  if (status === 422) return 'GitHub could not understand that search. Try fewer or simpler words.';
  return `GitHub returned an error (${status}).`;
}

function formatRepo(repo: any, index?: number): string {
  const name = String(repo?.full_name || repo?.name || 'Repository');
  const head = index ? `[${index}] ${name}` : name;
  const lines = [head];
  if (repo?.html_url) lines.push(String(repo.html_url));
  if (repo?.description) lines.push(clip(String(repo.description), 300));
  const facts: string[] = [];
  if (typeof repo?.stargazers_count === 'number') facts.push(`${repo.stargazers_count} stars`);
  if (repo?.language) facts.push(String(repo.language));
  if (repo?.updated_at) facts.push(`updated ${String(repo.updated_at).slice(0, 10)}`);
  if (facts.length) lines.push(facts.join(' | '));
  return lines.join('\n');
}

async function githubText(query: string, limit: number, signal?: AbortSignal): Promise<string> {
  const token = await loadGitHubToken().catch(() => null);
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'Atlas-Agent-Reach' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const ref = parseRepoRef(query);
  const url = ref
    ? `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`
    : `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${limit}`;
  const res = await fetch(url, { headers, signal });
  if (ref && res.status === 404) return `GitHub repository ${ref.owner}/${ref.repo} was not found, or it is private and the saved token cannot see it.`;
  if (!res.ok) throw new Error(githubError(res.status));
  const data: any = await res.json();
  if (ref) return `GitHub repository:\n\n${formatRepo(data)}`;
  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  if (!items.length) return `No GitHub repositories match "${query}". Try fewer words or an owner/repo name.`;
  return `GitHub repositories for "${query}":\n\n${items.slice(0, limit).map((item, index) => formatRepo(item, index + 1)).join('\n\n')}`;
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function readChannel(rawUrl: string, signal?: AbortSignal): Promise<string> {
  let url = cleanUrl(rawUrl);
  if (!/^https?:\/\//i.test(url)) throw new Error('Agent Reach read needs a link that starts with http:// or https://.');
  if (isBlockedUrl(url)) throw new Error('Blocked: Agent Reach cannot read private or local network addresses.');
  url = forceHttps(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const onAbort = (): void => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener?.('abort', onAbort, { once: true });
  try {
    const response = await fetchPublicUrl(url, { signal: controller.signal, headers: { 'User-Agent': UA, Accept: 'text/html, text/plain, */*' } }, { resolveDns: true });
    if (response.url && isBlockedUrl(response.url)) throw new Error('Blocked: the link redirected to a private or local network address.');
    if (!response.ok) throw new Error(`The page returned HTTP ${response.status}.`);
    const body = htmlToText(await readResponseTextCapped(response));
    if (!body) return `The page at ${url} returned no readable text.`;
    return `Page text from ${url}:\n\n${clip(body, MAX_PAGE_CHARS)}`;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

function cliFailure(response: { code?: string; error?: string; hint?: string }, info: AgentReachChannelInfo): string {
  const code = String(response.code || '');
  const label = info.label;
  const hint = typeof response.hint === 'string' && response.hint.trim() ? ` ${redactSecrets(response.hint.trim())}` : '';
  switch (code) {
    case 'CLI_NOT_INSTALLED': return CLI_SETUP_MESSAGE;
    case 'NEED_SETUP': return `${label} is not set up yet on this PC.${hint || ` In a terminal, run: agent-reach add ${info.id}`}`;
    case 'NEED_LOGIN': return `This PC is not signed in to ${label}.${hint || ` In a terminal, run: agent-reach login ${info.id}`} Logins stay on your PC.`;
    case 'PLATFORM_BLOCKED': return `${label} is blocked by the platform right now.${hint} Try web search instead.`;
    case 'BUSY': return `${label} is busy right now. Wait a moment and try again.${hint}`;
    case 'RATE_LIMITED': return `${label} is limiting requests right now. Try again later, or use web search.`;
    case 'TIMEOUT': return `${label} took too long to answer. Try again, or use web search.`;
    case 'NOT_FOUND': return `${label} found nothing for that request.`;
    case 'BAD_INPUT': return `${label} refused the request as invalid. Check the words or link and try again.`;
    case 'UPSTREAM_BROKEN': return `${label} could not be reached by Agent Reach right now. Try web search instead.`;
    default: return `${label} failed: ${redactSecrets(response.error || 'unknown error')}.`;
  }
}

function cliResultText(data: any, label: string, limit: number): string {
  if (Array.isArray(data?.items) && data.items.length) {
    const mapped: WebResult[] = data.items.map((item: any) => ({
      title: String(item?.title || item?.name || item?.text || item?.url || 'Result'),
      url: item?.url ? String(item.url) : undefined,
      snippet: item?.snippet || item?.description || item?.desc || item?.content || item?.text || undefined,
    }));
    return `${label} results (Agent Reach channel):\n\n${formatResults(mapped, limit)}`;
  }
  const body = typeof data === 'string' ? data : data?.content || data?.text || data?.markdown;
  if (typeof body === 'string' && body.trim()) return `${label} result:\n\n${clip(body.trim(), MAX_PAGE_CHARS)}`;
  if (data !== undefined && data !== null) return `${label} result:\n\n${clip(JSON.stringify(data), MAX_PAGE_CHARS)}`;
  return `No ${label} results.`;
}

/** Each site's own search page, for reading in the in-app browser with the person's own sign-in. */
const BROWSER_SEARCH: Partial<Record<AgentReachChannel, (q: string) => string>> = {
  twitter: (q) => `https://x.com/search?q=${q}`,
  facebook: (q) => `https://www.facebook.com/search/top?q=${q}`,
  instagram: (q) => `https://www.instagram.com/explore/search/keyword/?q=${q}`,
  reddit: (q) => `https://www.reddit.com/search/?q=${q}`,
  linkedin: (q) => `https://www.linkedin.com/search/results/all/?keywords=${q}`,
};

/**
 * Without the Windows CLI, phones can still read these sites in the in-app browser, as the person. Null when there is no
 * browser to drive (the web app) or the site has no search page listed.
 */
function browserRoute(info: AgentReachChannelInfo, req: { action: 'search' | 'read'; query: string; url: string }): string | null {
  const search = BROWSER_SEARCH[info.id];
  if (!search || !operationAvailable('browser-webview', currentTarget())) return null;
  const target = req.action === 'read' ? req.url : search(encodeURIComponent(req.query));
  return `${info.label} has no open search, so nothing was read yet. Next, call browse_open with url ${target}, then browse_read. `
    + 'If it shows a sign-in page, ask the person to sign in themselves in the browser, then continue; never type their password. '
    + 'Read only what they asked about. Tell them the site may limit accounts that are browsed by software.';
}

async function runCliChannel(info: AgentReachChannelInfo, req: { action: 'search' | 'read'; query: string; url: string; limit: number }): Promise<string> {
  if (!desktopExtrasAvailable()) {
    const route = browserRoute(info, req);
    if (route) return route;
    throw new Error(`${info.label} needs the Agent-Reach CLI on a Windows PC. The agent_reach tool works here for web, github, youtube, v2ex and bilibili. Use web_search for ${info.label}, or connect Agent Reach Cloud at https://agent-reach.ai/mcp/ on a phone.`);
  }
  const res = await callDesktop<any>('agentReach:run', { channel: info.id, action: req.action, query: req.query, url: req.url });
  if (!res || res.ok !== true) {
    throw new Error(cliFailure({ code: res?.code, error: res?.error, hint: res?.hint }, info));
  }
  if (res.data !== undefined) return cliResultText(res.data, info.label, req.limit);
  if (typeof res.text === 'string' && res.text.trim()) return `${info.label} result:\n\n${clip(res.text.trim(), MAX_PAGE_CHARS)}`;
  return `No ${info.label} results.`;
}

async function searchInApp(info: AgentReachChannelInfo, request: { query: string; limit: number; signal?: AbortSignal }): Promise<string> {
  if (info.id === 'web') return webText(request.query, request.limit);
  if (info.id === 'github') return githubText(request.query, request.limit, request.signal);
  if (info.id === 'youtube' && /^https?:\/\//i.test(request.query)) return runYoutubeTool({ url: request.query });
  return siteText(info, request.query, request.limit);
}

/** Runs one agent_reach call. Throws a plain sentence when the request or the channel cannot run. */
export async function runAgentReachTool(args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  const channel = String(args.channel ?? 'web').trim().toLowerCase();
  const info = channelInfo(channel);
  if (!info) throw new Error(`Unknown Agent Reach channel "${channel}". Use one of: ${AGENT_REACH_CHANNELS.map((c) => c.id).join(', ')}.`);
  const action = String(args.action ?? 'search').trim().toLowerCase();
  if (action !== 'search' && action !== 'read') throw new Error('Agent Reach action must be "search" or "read".');
  const limit = resultLimit(args.limit);
  const url = cleanUrl(args.url);
  if (action === 'read') {
    if (!url) throw new Error('Missing required parameter: url');
    if (url.length > MAX_URL_CHARS) throw new Error(`The link is too long (limit ${MAX_URL_CHARS} characters).`);
    if (!/^https?:\/\//i.test(url)) throw new Error('Agent Reach read needs a link that starts with http:// or https://.');
    // One safety gate for every read, including CLI channels: no private or local addresses.
    if (isBlockedUrl(url)) throw new Error('Blocked: Agent Reach cannot read private or local network addresses.');
    const safeUrl = forceHttps(url);
    if (info.mode === 'cli') return runCliChannel(info, { action: 'read', query: '', url: safeUrl, limit });
    if (info.id === 'youtube') return runYoutubeTool({ url: safeUrl });
    return readChannel(safeUrl, signal);
  }
  const query = cleanQuery(args.query);
  if (!query) throw new Error('Missing required parameter: query');
  if (query.length > MAX_QUERY_CHARS) throw new Error(`Search words are too long (limit ${MAX_QUERY_CHARS} characters).`);
  if (info.mode === 'cli') return runCliChannel(info, { action: 'search', query, url: '', limit });
  return searchInApp(info, { query, limit, signal });
}

/** Setup status for Tools > Web search. Never throws. */
export async function agentReachStatus(): Promise<AgentReachStatus> {
  if (!desktopExtrasAvailable()) {
    return {
      available: false, mode: 'in-app', installed: false,
      message: `${IN_APP_READY} Sign-in channels (${SIGN_IN_CHANNELS}) need the Agent-Reach CLI in the Windows app, or Agent Reach Cloud (https://agent-reach.ai/mcp/) on a phone.`,
    };
  }
  try {
    const status = await callDesktop<{ available?: boolean; installed?: boolean; channels?: string[]; channelStates?: unknown; message?: string; raw?: string }>('agentReach:status');
    const installed = status?.installed === true || status?.available === true;
    const available = status?.available === true;
    const channelStates = normalizeChannelStates(status?.channelStates);
    const base: AgentReachStatus = {
      available, mode: 'windows', installed,
      ...(Array.isArray(status?.channels) ? { channels: status!.channels!.map(String) } : {}),
      ...(channelStates.length ? { channelStates } : {}),
      ...(status?.raw ? { raw: redactSecrets(status.raw).slice(0, 1000) } : {}),
      message: '',
    };
    if (installed) {
      return { ...base, message: formatAgentReachStatus({ ...base, message: status?.message || '' }) };
    }
    return {
      ...base,
      message: redactSecrets(status?.message || `Agent-Reach CLI is not installed on this PC. ${SETUP_STEPS} ${IN_APP_READY}`),
    };
  } catch (error: any) {
    return { available: false, mode: 'windows', message: redactSecrets(error?.message || error || 'Agent Reach status is not available.') };
  }
}
