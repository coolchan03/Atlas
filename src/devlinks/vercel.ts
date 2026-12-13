/**
 * Vercel deploy status, read only. The token is kept in the system keychain (DPAPI on Windows), never in settings or code,
 * and only ever sent to api.vercel.com. The tool lists the latest deployments and their state; it cannot deploy or change anything.
 */
import * as Keychain from 'react-native-keychain';
import type { ToolDefinition } from '../services/tools/types';

const SERVICE = 'ai.offgridmobile.vercel';
const API = 'https://api.vercel.com';

export async function saveVercelToken(token: string): Promise<void> {
  const value = token.trim();
  if (!value) { await Keychain.resetGenericPassword({ service: SERVICE }); return; }
  await Keychain.setGenericPassword('vercel', value, { service: SERVICE, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
}

export async function loadVercelToken(): Promise<string | null> {
  try { const c = await Keychain.getGenericPassword({ service: SERVICE }); return c ? c.password : null; } catch { return null; }
}

type Deployment = { name?: string; url?: string; state?: string; readyState?: string; target?: string | null; created?: number; createdAt?: number; meta?: Record<string, string> };

/** One line per deployment: project, state, where it went, when, the commit message when Vercel has it. */
export function formatDeployments(list: Deployment[], now = Date.now()): string {
  if (!list.length) return 'No deployments found.';
  return list.map((d) => {
    const at = d.createdAt ?? d.created ?? 0;
    const mins = Math.max(0, Math.round((now - at) / 60000));
    const ago = mins < 60 ? `${mins} min ago` : mins < 2880 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`;
    const msg = d.meta?.githubCommitMessage ? ` "${d.meta.githubCommitMessage.split('\n')[0].slice(0, 80)}"` : '';
    return `${d.name ?? 'project'}: ${d.readyState ?? d.state ?? 'unknown'} (${d.target ?? 'preview'}), ${ago}${msg}${d.url ? ` https://${d.url}` : ''}`;
  }).join('\n');
}

type Fetcher = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;

export async function vercelStatus(args: Record<string, unknown>, deps: { token?: string | null; fetcher?: Fetcher } = {}): Promise<string> {
  const token = deps.token !== undefined ? deps.token : await loadVercelToken();
  if (!token) return 'No Vercel token is saved. Add a read-only token under Coding rules > Vercel.';
  const fetcher = deps.fetcher ?? ((u, init) => fetch(u, init));
  const q = new URLSearchParams({ limit: String(Math.min(20, Math.max(1, Number(args.count) || 8))) });
  const project = typeof args.project === 'string' ? args.project.trim() : '';
  if (project) q.set('app', project);
  const r = await fetcher(`${API}/v6/deployments?${q}`, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 401 || r.status === 403) return 'Vercel turned the token away. Check it under Coding rules > Vercel.';
  if (!r.ok) return `Vercel did not answer (HTTP ${r.status}). Try again later.`;
  const body = await r.json();
  return formatDeployments(Array.isArray(body?.deployments) ? body.deployments : []);
}

export const VERCEL_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'vercel_status', name: 'vercel_status', displayName: 'Vercel deploy status', icon: 'upload-cloud', requiresNetwork: true,
    description: 'List the latest Vercel deployments and their state (ready, building, error), read only. Optional project name. It never deploys or changes anything.',
    parameters: {
      project: { type: 'string', description: 'Project name (optional)' },
      count: { type: 'number', description: 'How many deployments, 1 to 20 (default 8)' },
    },
  },
];
