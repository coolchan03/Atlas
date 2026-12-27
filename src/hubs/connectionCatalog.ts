/**
 * Connections & Automation catalogue (S2-05). Pure data behind the hub: each entry points at an existing screen that
 * holds the real setup and test controls. The categories tell the truth about cost and login, so nothing that needs a
 * paid key or an account is shown as free.
 */
export type ConnectionCategoryId = 'free' | 'key-required' | 'oauth' | 'local';

export interface ConnectionCategoryMeta {
  id: ConnectionCategoryId;
  label: string;
  description: string;
}

export interface ConnectionEntry {
  id: string;
  title: string;
  description: string;
  category: ConnectionCategoryId;
  /** Route in the root stack. */
  screen: string;
  params?: object;
  icon: string;
  /** Plain words about cost and login. */
  costNote: string;
  /** Where the real setup and test controls live in the target screen. */
  testNote: string;
  /** Official pages where the person can get the needed API key or token. */
  getKeyLinks?: Array<{ label: string; url: string }>;
}

export const CONNECTION_CATEGORIES: ConnectionCategoryMeta[] = [
  { id: 'free', label: 'Free, no key', description: 'No paid account and no API key are needed for this option.' },
  { id: 'key-required', label: 'Needs a key or account', description: 'You need an API key or token. The provider may charge money; check its price first.' },
  { id: 'oauth', label: 'Sign in with OAuth', description: 'Opens the provider sign-in page in your browser. Some providers need a paid plan for the features you use.' },
  { id: 'local', label: 'Runs on this device or your network', description: 'Local tools, local servers and your own computers. No Atlantis account or fee is needed.' },
];

export const CONNECTION_ENTRIES: ConnectionEntry[] = [
  {
    id: 'local-ai-servers', title: 'Local AI servers (Ollama, LM Studio)', category: 'free', screen: 'RemoteServers', icon: 'server',
    description: 'Use a model server on your own Wi-Fi or computer, with no outside API key.',
    costNote: 'No API key or fee for the local server itself; the computer running it uses its own power.',
    testNote: 'Open Remote servers, add the address, then press Test on the server card.',
  },
  {
    id: 'mcp-no-key', title: 'MCP servers without a key', category: 'free', screen: 'McpServers', icon: 'plug',
    description: 'Some public or home-network MCP tool servers need no token.',
    costNote: 'Free when the server itself needs no key. A server with a paid plan goes under Sign in or a key instead.',
    testNote: 'Add the address under MCP tool servers, then press Check again and Choose tools.',
  },
  {
    id: 'remote-api', title: 'Remote API providers', category: 'key-required', screen: 'RemoteServers', icon: 'wifi',
    description: 'Connect a remote model provider that uses an API key (OpenAI-compatible, Anthropic and others).',
    costNote: 'Needs an API key from the provider. Most providers charge for use; check their price before you add a key.',
    testNote: 'Add the server and key, then press Test. Extra keys go under Failover and API keys.',
  },
  {
    id: 'failover-keys', title: 'Failover servers and API key pools', category: 'key-required', screen: 'ModelHub', params: { tab: 'backup' }, icon: 'repeat',
    description: 'Try another remote server or the next API key when the active one is rejected, rate limited or down.',
    costNote: 'Uses the API keys of your remote providers. Providers may charge for every tried request that reaches them.',
    testNote: 'Open Models > Backups to add a backup server or key pool, reorder them, and press Reset cooldowns to try keys again.',
  },
  {
    id: 'telegram-bot', title: 'Telegram bot', category: 'key-required', screen: 'Telegram', icon: 'send',
    description: 'Message Atlantis from your Telegram chat and approve actions there.',
    costNote: 'Needs a bot token from BotFather. Telegram accounts and bots are free; internet is required. The bridge runs only in the Atlantis Windows app.',
    testNote: 'Paste the token under Telegram and press Save and check the token, then pair your chat.',
    getKeyLinks: [{ label: 'Get a bot token from @BotFather', url: 'https://t.me/BotFather' }],
  },
  {
    id: 'chat-channels', title: 'Chat channels', category: 'key-required', screen: 'Channels', icon: 'message-square',
    description: 'Answer from Discord, Slack, WhatsApp or Signal with plain text.',
    costNote: 'Needs a bot token, account or QR pairing for the service. Some services charge for business or API access.',
    testNote: 'Open Chat channels to add a channel and use the check and message controls for that service.',
    getKeyLinks: [
      { label: 'Discord bot token', url: 'https://discord.com/developers/applications' },
      { label: 'Slack bot token', url: 'https://api.slack.com/apps?new_app=1' },
      { label: 'WhatsApp token (Meta)', url: 'https://developers.facebook.com/apps/' },
      { label: 'Signal bridge', url: 'https://github.com/bbernhard/signal-cli-rest-api' },
    ],
  },
  {
    id: 'mcp-oauth', title: 'MCP servers with browser sign-in', category: 'oauth', screen: 'McpServers', icon: 'log-in',
    description: 'Tool servers that offer OAuth sign-in, such as calendars, notes and databases.',
    costNote: 'The sign-in is free when that provider offers a free account; some servers need a paid plan.',
    testNote: 'Add the server under MCP tool servers, press Sign in, allow access in the browser, then press Check again.',
  },
  {
    id: 'github', title: 'GitHub', category: 'key-required', screen: 'GitHub', icon: 'github',
    description: 'Read your repos and let Atlantis change its own branches, with your yes for each change.',
    costNote: 'A GitHub account is free for public and private repos on the free plan. Atlantis needs a fine-grained token.',
    testNote: 'Paste a token under GitHub, press Test connection and add the repos Atlantis may use.',
    getKeyLinks: [{ label: 'Create a fine-grained GitHub token', url: 'https://github.com/settings/tokens' }],
  },
  {
    id: 'mcp-local-command', title: 'MCP servers that run a local command', category: 'local', screen: 'McpServers', icon: 'terminal',
    description: 'Start a tool server on this Windows PC with a command such as npx or node.',
    costNote: 'No account or key when the local server needs none. Runs on this PC only.',
    testNote: 'On Windows, import the command server with JSON under MCP tool servers, then press Check again.',
  },
  {
    id: 'hooks', title: 'Hooks', category: 'local', screen: 'Hooks', icon: 'anchor',
    description: 'Run a shell command before or after a tool call, or when a chat starts or ends.',
    costNote: 'Runs local commands on Windows. No account is needed; each run asks for your approval.',
    testNote: 'Add a hook under Hooks, switch it on, then run a chat tool to see the approval dialog and result.',
  },
  {
    id: 'local-api', title: 'Local API for other programs', category: 'local', screen: 'LocalApi', icon: 'terminal',
    description: 'Let other programs on this Windows PC use the active model through an OpenAI-compatible address and ACP.',
    costNote: 'Free and local. Windows only; the server listens on 127.0.0.1 and keeps its token on this PC.',
    testNote: 'Start the server under Local API, then copy the address and token to test from another program.',
  },
  {
    id: 'ssh-hosts', title: 'SSH hosts', category: 'local', screen: 'SshHosts', icon: 'hard-drive',
    description: 'Saved remote computers for SSH commands and SFTP file transfer.',
    costNote: 'Needs a computer you can reach over SSH. No paid service from Atlantis.',
    testNote: 'Add a host under SSH hosts, save its key or password, then press Test.',
  },
  {
    id: 'sandbox-backends', title: 'Code sandbox backends', category: 'local', screen: 'SandboxBackend', icon: 'box',
    description: 'Choose the built-in sandbox, Docker on Windows or a saved SSH host for run_code.',
    costNote: 'The built-in sandbox is free. Docker and SSH run on hardware you already have.',
    testNote: 'Open Code sandbox backend to choose a backend and see what this device supports.',
  },
];

/** Groups the catalogue in the fixed category order; every category is listed even when it has no entries. */
export function connectionsByCategory(entries: readonly ConnectionEntry[] = CONNECTION_ENTRIES) {
  return CONNECTION_CATEGORIES.map((category) => ({
    category,
    entries: entries.filter((entry) => entry.category === category.id),
  }));
}
