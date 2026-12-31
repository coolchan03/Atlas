/** The well-known MCP server list: known names, secure public addresses, unique ids, and URL matching. */
import { MCP_CATALOG, MCP_CATALOG_GROUPS, sameServerUrl, serverForEntry } from '../../../src/mcp/catalog';

it('lists well-known public MCP servers with unique ids and https web addresses', () => {
  expect(MCP_CATALOG.length).toBeGreaterThanOrEqual(12);
  expect(new Set(MCP_CATALOG.map((entry) => entry.id)).size).toBe(MCP_CATALOG.length);
  expect(new Set(MCP_CATALOG.map((entry) => entry.url.toLowerCase().replace(/\/+$/, ''))).size).toBe(MCP_CATALOG.length);
  for (const group of MCP_CATALOG_GROUPS) {
    expect(group.label).toBeTruthy();
    expect(group.entries.length).toBeGreaterThan(0);
  }
  for (const entry of MCP_CATALOG) {
    expect(entry.url).toMatch(/^https:\/\//);
    expect(entry.description).toBeTruthy();
    expect(entry.authNote).toBeTruthy();
    expect(entry.auth === 'none' || entry.auth === 'sign-in').toBe(true);
  }
});

it('includes well-known names and marks which servers need no account', () => {
  const names = MCP_CATALOG.map((entry) => entry.name);
  expect(names).toEqual(expect.arrayContaining(['DeepWiki', 'GitHub', 'Notion', 'Linear', 'Microsoft Learn', 'Context7', 'Stripe', 'Sentry']));
  expect(MCP_CATALOG.find((entry) => entry.id === 'deepwiki')?.auth).toBe('none');
  expect(MCP_CATALOG.find((entry) => entry.id === 'microsoft-learn')?.auth).toBe('none');
  expect(MCP_CATALOG.find((entry) => entry.id === 'notion')?.auth).toBe('sign-in');
});

it('matches a saved server to a list entry, ignoring case and a trailing slash', () => {
  const entry = MCP_CATALOG.find((item) => item.id === 'github')!;
  expect(sameServerUrl(entry.url, 'HTTPS://API.GITHUBCOPILOT.COM/mcp')).toBe(true);
  expect(sameServerUrl(entry.url, 'https://api.githubcopilot.com/mcp/extra')).toBe(false);
  expect(sameServerUrl('', entry.url)).toBe(false);
  const servers = [{ url: 'https://api.githubcopilot.com/mcp' }, { url: 'https://example.com/mcp' }];
  expect(serverForEntry(servers, entry)).toBe(servers[0]);
  expect(serverForEntry([{ url: 'https://example.com/mcp' }], entry)).toBeUndefined();
});

it('has at least fifteen servers that need no account, and hides the ones a browser cannot call from the web version', () => {
  expect(MCP_CATALOG.filter((entry) => entry.auth === 'none').length).toBeGreaterThanOrEqual(18);
  const onWeb = MCP_CATALOG.filter((entry) => entry.platforms.includes('web')).map((entry) => entry.id);
  expect(onWeb).toEqual(expect.arrayContaining(['deepwiki', 'huggingface', 'svelte', 'nuxt', 'ferryhopper']));
  expect(onWeb).not.toContain('exa');
  expect(MCP_CATALOG.find((entry) => entry.id === 'exa')?.platforms).toEqual(['android', 'windows']);
});
