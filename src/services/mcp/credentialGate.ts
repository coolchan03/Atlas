/**
 * Credential gate for saved MCP servers. A server that knows it needs a sign-in, token or API key cannot be turned
 * on until the person supplies one. Pure, so the MCP screen and its tests share one answer.
 */
import { catalogEntryForUrl } from '../../mcp/catalog';

export const GITHUB_TOKEN_URL = 'https://github.com/settings/tokens';
export const NOTION_TOKEN_URL = 'https://www.notion.so/profile/integrations';
export const LINEAR_KEY_URL = 'https://linear.app/settings/api';
export const STRIPE_KEY_URL = 'https://dashboard.stripe.com/apikeys';

/** Known token or key page for a catalog host whose card also accepts a pasted key. */
function tokenPageFor(url: string): { url: string; label: string } | undefined {
  const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } })();
  if (host.endsWith('notion.com') || host.endsWith('notion.so')) return { url: NOTION_TOKEN_URL, label: 'Get a Notion token' };
  if (host.endsWith('linear.app')) return { url: LINEAR_KEY_URL, label: 'Get a Linear API key' };
  if (host.endsWith('stripe.com')) return { url: STRIPE_KEY_URL, label: 'Get a Stripe API key' };
  return undefined;
}

export interface McpServerLike {
  url: string;
  command?: string;
  token?: string;
  oauth?: unknown;
  headers?: Record<string, string>;
  credentialRef?: string;
  githubReuseAllowed?: boolean;
}

export interface McpCredentialNeed {
  needed: boolean;
  note: string;
  getKeyUrl?: string;
  getKeyLabel?: string;
}

const CREDENTIAL_HEADER = /^(authorization|x-api-key|api-key|token|apikey)$/i;

function hasHeaderCredential(headers?: Record<string, string>): boolean {
  if (!headers) return false;
  return Object.entries(headers).some(([name, value]) => CREDENTIAL_HEADER.test(name.trim()) && String(value ?? '').trim().length > 0);
}

/** What a server still needs before it may be switched on, with a get-key link when there is a known page. */
export function mcpServerCredentialNeed(server: McpServerLike): McpCredentialNeed {
  if (server.command) return { needed: false, note: '' };
  if (String(server.token ?? '').trim() || server.oauth || hasHeaderCredential(server.headers)) {
    return { needed: false, note: '' };
  }
  if (server.credentialRef === 'github-token') {
    if (server.githubReuseAllowed) return { needed: false, note: '' };
    return {
      needed: true,
      note: 'Needs a GitHub sign-in, a saved token or saved GitHub token reuse before it can be turned on.',
      getKeyUrl: GITHUB_TOKEN_URL,
      getKeyLabel: 'Get a GitHub token',
    };
  }
  const entry = catalogEntryForUrl(server.url);
  if (entry?.auth === 'sign-in') {
    if (entry.credential === 'github-token') {
      return {
        needed: true,
        note: 'Needs a GitHub sign-in, a saved token or saved GitHub token reuse before it can be turned on.',
        getKeyUrl: GITHUB_TOKEN_URL,
        getKeyLabel: 'Get a GitHub token',
      };
    }
    const tokenPage = tokenPageFor(server.url);
    return {
      needed: true,
      note: tokenPage
        ? 'Needs a browser sign-in or a pasted key before it can be turned on.'
        : 'Needs a browser sign-in or an access token before it can be turned on.',
      ...(tokenPage ? { getKeyUrl: tokenPage.url, getKeyLabel: tokenPage.label } : {}),
    };
  }
  return { needed: false, note: '' };
}
