/**
 * Well-known remote MCP servers that a person can turn on in one step on the MCP tool servers screen.
 * Each entry is an official hosted server with a public address. Servers that need an account sign in with
 * browser sign-in or a token on the server card after they are added; every tool call still asks first.
 */
export interface McpCatalogEntry {
  id: string;
  name: string;
  url: string;
  description: string;
  /** 'none' connects without an account; 'sign-in' needs a browser sign-in or a token on the server card. */
  auth: 'none' | 'sign-in';
  authNote: string;
}

export interface McpCatalogGroup {
  id: string;
  label: string;
  entries: McpCatalogEntry[];
}

export const MCP_CATALOG_GROUPS: readonly McpCatalogGroup[] = [
  {
    id: 'code',
    label: 'Code and repositories',
    entries: [
      { id: 'deepwiki', name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp', description: 'Ask about public GitHub repositories and read their docs.', auth: 'none', authNote: 'No account needed.' },
      { id: 'github', name: 'GitHub', url: 'https://api.githubcopilot.com/mcp/', description: 'Repositories, issues, pull requests and GitHub Actions.', auth: 'sign-in', authNote: 'Sign in, or paste a GitHub token.' },
      { id: 'gitlab', name: 'GitLab', url: 'https://gitlab.com/api/v4/mcp', description: 'Projects, issues and merge requests.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
      { id: 'sentry', name: 'Sentry', url: 'https://mcp.sentry.dev/mcp', description: 'Errors, performance and projects.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
    ],
  },
  {
    id: 'docs',
    label: 'Docs, search and learning',
    entries: [
      { id: 'context7', name: 'Context7', url: 'https://mcp.context7.com/mcp', description: 'Current library docs and code examples.', auth: 'none', authNote: 'No key needed. A free key gives higher limits.' },
      { id: 'microsoft-learn', name: 'Microsoft Learn', url: 'https://learn.microsoft.com/api/mcp', description: 'Official Microsoft and Azure documentation.', auth: 'none', authNote: 'No account needed.' },
      { id: 'cloudflare-docs', name: 'Cloudflare Docs', url: 'https://docs.mcp.cloudflare.com/mcp', description: 'Cloudflare developer documentation.', auth: 'none', authNote: 'No account needed.' },
    ],
  },
  {
    id: 'work',
    label: 'Notes, tasks and chat',
    entries: [
      { id: 'notion', name: 'Notion', url: 'https://mcp.notion.com/mcp', description: 'Search and change pages and databases.', auth: 'sign-in', authNote: 'Sign in, or paste a Notion MCP token.' },
      { id: 'linear', name: 'Linear', url: 'https://mcp.linear.app/mcp', description: 'Issues, projects and teams.', auth: 'sign-in', authNote: 'Sign in, or paste a Linear API key.' },
      { id: 'asana', name: 'Asana', url: 'https://mcp.asana.com/v2/mcp', description: 'Tasks and projects.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
      { id: 'atlassian', name: 'Atlassian', url: 'https://mcp.atlassian.com/v2/mcp', description: 'Jira issues and Confluence pages.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
      { id: 'slack', name: 'Slack', url: 'https://mcp.slack.com/mcp', description: 'Messages, channels and search.', auth: 'sign-in', authNote: 'Sign in. Your workspace may need to allow the app.' },
    ],
  },
  {
    id: 'money',
    label: 'Money, design and hosting',
    entries: [
      { id: 'stripe', name: 'Stripe', url: 'https://mcp.stripe.com', description: 'Customers, payments, invoices and other Stripe API data.', auth: 'sign-in', authNote: 'Sign in, or paste a Stripe key. This can change live data.' },
      { id: 'figma', name: 'Figma', url: 'https://mcp.figma.com/mcp', description: 'Design files, frames and layout context.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
      { id: 'supabase', name: 'Supabase', url: 'https://mcp.supabase.com/mcp', description: 'Projects, tables and SQL.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
      { id: 'vercel', name: 'Vercel', url: 'https://mcp.vercel.com', description: 'Projects, deployments and logs.', auth: 'sign-in', authNote: 'Sign in in your browser.' },
    ],
  },
];

/** Every server in the list, in screen order. */
export const MCP_CATALOG: readonly McpCatalogEntry[] = MCP_CATALOG_GROUPS.flatMap((group) => group.entries);

/** True when two server addresses are the same, ignoring case and a trailing slash. */
export function sameServerUrl(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const clean = (url: string) => url.trim().replace(/\/+$/, '').toLowerCase();
  return clean(a) === clean(b);
}

/** The saved server that matches one list entry, when it was already added. */
export function serverForEntry<T extends { url?: string }>(servers: T[], entry: McpCatalogEntry): T | undefined {
  return servers.find((server) => sameServerUrl(server.url, entry.url));
}
