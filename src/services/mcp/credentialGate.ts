/**
 * Credential gate for saved MCP servers. A server that knows it needs a sign-in, token or API key cannot be turned
 * on until the person supplies one. Pure, so the MCP screen and its tests share one answer.
 */
import { catalogEntryForUrl } from '../../mcp/catalog';

export const GITHUB_TOKEN_URL = 'https://github.com/settings/tokens';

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
    return {
      needed: true,
      note: 'Needs a browser sign-in or an access token before it can be turned on.',
    };
  }
  return { needed: false, note: '' };
}
