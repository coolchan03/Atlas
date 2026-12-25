/**
 * Well-known remote MCP servers that a person can turn on in one step on the MCP tool servers screen.
 * Each entry is an official hosted server with a public address. Entries also carry honest directory labels:
 * sign-in type, terms, limits, speed, data sent, platforms and the secure credential kind (audit NBUG-14).
 */
import {
  ALL_PLATFORMS, PUBLIC_WEB_DEFAULTS,
  type IntegrationAuthLabel, type IntegrationCredentialKind, type IntegrationDescriptor,
} from '../integrations/directory';

export interface McpCatalogEntry extends IntegrationDescriptor {
  id: string;
  name: string;
  url: string;
  description: string;
  /** 'none' connects without an account; 'sign-in' needs a browser sign-in or a token on the server card. */
  auth: 'none' | 'sign-in';
  authNote: string;
  /** Extra plain note about how a credential is kept. Never contains a token. */
  credentialNote?: string;
}

export interface McpCatalogGroup {
  id: string;
  label: string;
  entries: McpCatalogEntry[];
}

type CatalogInput = Omit<McpCatalogEntry, keyof IntegrationDescriptor | 'authNote' | 'auth'> & {
  auth: 'none' | 'sign-in';
  authNote?: string;
} & Partial<IntegrationDescriptor>;

function server(input: CatalogInput): McpCatalogEntry {
  const { auth, authNote, ...rest } = input;
  const authDefaults: Pick<IntegrationDescriptor, 'authLabels' | 'credential'> = auth === 'none'
    ? { authLabels: ['No account needed'], credential: 'none' }
    : { authLabels: ['OAuth'], credential: 'oauth' };
  return {
    ...PUBLIC_WEB_DEFAULTS,
    ...authDefaults,
    ...rest,
    auth,
    authNote: authNote ?? (auth === 'none' ? 'No account needed.' : 'Sign in in your browser.'),
  };
}

const SECONDS = 'Usually a few seconds.';
const ACCOUNT_LIMITS = 'Limits are set by your account plan.';

export const MCP_CATALOG_GROUPS: readonly McpCatalogGroup[] = [
  {
    id: 'code',
    label: 'Code and repositories',
    entries: [
      server({
        id: 'deepwiki', name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp',
        description: 'Ask about public GitHub repositories and read their docs.', auth: 'none', authNote: 'No account needed.',
        terms: 'https://deepwiki.com', quota: 'Public queries; limits are set by DeepWiki.', latency: SECONDS,
        dataSensitivity: 'Sends repository names and questions you approve.',
      }),
      server({
        id: 'github', name: 'GitHub', url: 'https://api.githubcopilot.com/mcp/',
        description: 'Repositories, issues, pull requests and GitHub Actions.', auth: 'sign-in',
        authNote: 'Sign in with GitHub, or turn on saved GitHub token reuse on its card.',
        authLabels: ['OAuth'], credential: 'github-token', terms: 'https://docs.github.com/site-policy/github-terms/github-terms-of-service',
        quota: 'Subject to your GitHub account and API rate limits.', latency: SECONDS,
        dataSensitivity: 'Sends repository, issue and pull request data you ask for.',
        credentialNote: 'Uses the GitHub token saved in secure storage only after you allow it on the server card. The token never enters chat text, logs or exports.',
      }),
      server({
        id: 'gitlab', name: 'GitLab', url: 'https://gitlab.com/api/v4/mcp',
        description: 'Projects, issues and merge requests.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://about.gitlab.com/terms/', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends project, issue and merge request data you ask for.',
      }),
      server({
        id: 'sentry', name: 'Sentry', url: 'https://mcp.sentry.dev/mcp',
        description: 'Errors, performance and projects.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://sentry.io/terms/', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends error, performance and project data you ask for.',
      }),
    ],
  },
  {
    id: 'docs',
    label: 'Docs, search and learning',
    entries: [
      server({
        id: 'context7', name: 'Context7', url: 'https://mcp.context7.com/mcp',
        description: 'Current library docs and code examples.', auth: 'none', authNote: 'No key needed. A free key gives higher limits.',
        authLabels: ['No account needed', 'Free key'], terms: 'https://context7.com', quota: 'Free tier with rate limits; a free key gives higher limits.', latency: SECONDS,
        dataSensitivity: 'Sends library names and documentation questions you approve.',
      }),
      server({
        id: 'microsoft-learn', name: 'Microsoft Learn', url: 'https://learn.microsoft.com/api/mcp',
        description: 'Official Microsoft and Azure documentation.', auth: 'none', authNote: 'No account needed.',
        terms: 'https://learn.microsoft.com/en-us/legal/termsofuse', dataSensitivity: 'Sends documentation questions you approve.',
      }),
      server({
        id: 'cloudflare-docs', name: 'Cloudflare Docs', url: 'https://docs.mcp.cloudflare.com/mcp',
        description: 'Cloudflare developer documentation.', auth: 'none', authNote: 'No account needed.',
        terms: 'https://www.cloudflare.com/website-terms/', dataSensitivity: 'Sends documentation questions you approve.',
      }),
    ],
  },
  {
    id: 'work',
    label: 'Notes, tasks and chat',
    entries: [
      server({
        id: 'notion', name: 'Notion', url: 'https://mcp.notion.com/mcp',
        description: 'Search and change pages and databases.', auth: 'sign-in', authNote: 'Sign in, or paste a Notion MCP token.',
        terms: 'https://www.notion.so/terms', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends page, database and workspace content you ask for.',
      }),
      server({
        id: 'linear', name: 'Linear', url: 'https://mcp.linear.app/mcp',
        description: 'Issues, projects and teams.', auth: 'sign-in', authNote: 'Sign in, or paste a Linear API key.',
        terms: 'https://linear.app/terms', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends issue, project and team data you ask for.',
      }),
      server({
        id: 'asana', name: 'Asana', url: 'https://mcp.asana.com/v2/mcp',
        description: 'Tasks and projects.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://asana.com/terms', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends task, project and workspace data you ask for.',
      }),
      server({
        id: 'atlassian', name: 'Atlassian', url: 'https://mcp.atlassian.com/v2/mcp',
        description: 'Jira issues and Confluence pages.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://www.atlassian.com/legal/cloud-terms-of-service', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends Jira issue and Confluence page data you ask for.',
      }),
      server({
        id: 'slack', name: 'Slack', url: 'https://mcp.slack.com/mcp',
        description: 'Messages, channels and search.', auth: 'sign-in', authNote: 'Sign in. Your workspace may need to allow the app.',
        terms: 'https://slack.com/terms-of-service', quota: 'Limits depend on your Slack workspace plan.', latency: SECONDS,
        dataSensitivity: 'Sends message, channel and search data you ask for.',
      }),
    ],
  },
  {
    id: 'money',
    label: 'Money, design and hosting',
    entries: [
      server({
        id: 'stripe', name: 'Stripe', url: 'https://mcp.stripe.com',
        description: 'Customers, payments, invoices and other Stripe API data.', auth: 'sign-in',
        authNote: 'Sign in, or paste a Stripe key. This can change live data.',
        authLabels: ['OAuth', 'Paid key'], credential: 'oauth', terms: 'https://stripe.com/legal',
        quota: 'Your Stripe account limits and fees apply.', latency: SECONDS,
        dataSensitivity: 'Financial data: customers, payments and invoices. Live changes need your approval.',
      }),
      server({
        id: 'figma', name: 'Figma', url: 'https://mcp.figma.com/mcp',
        description: 'Design files, frames and layout context.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://www.figma.com/legal/tos/', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends design file and frame data you ask for.',
      }),
      server({
        id: 'supabase', name: 'Supabase', url: 'https://mcp.supabase.com/mcp',
        description: 'Projects, tables and SQL.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://supabase.com/terms', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends project, table and SQL query data you ask for.',
      }),
      server({
        id: 'vercel', name: 'Vercel', url: 'https://mcp.vercel.com',
        description: 'Projects, deployments and logs.', auth: 'sign-in', authNote: 'Sign in in your browser.',
        terms: 'https://vercel.com/legal/terms', quota: ACCOUNT_LIMITS, latency: SECONDS,
        dataSensitivity: 'Sends project, deployment and log data you ask for.',
      }),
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
  return servers.find((saved) => sameServerUrl(saved.url, entry.url));
}

/** The directory entry for a saved web address, when it is a well-known server. */
export function catalogEntryForUrl(url?: string): McpCatalogEntry | undefined {
  return MCP_CATALOG.find((entry) => sameServerUrl(entry.url, url));
}

/** Platforms a server supports. Web servers work on every build. */
export const MCP_CATALOG_PLATFORMS = ALL_PLATFORMS;

/** Re-exported label type for screens that show directory labels. */
export type { IntegrationAuthLabel, IntegrationCredentialKind };
