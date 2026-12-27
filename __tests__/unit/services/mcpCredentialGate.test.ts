import { GITHUB_TOKEN_URL, LINEAR_KEY_URL, NOTION_TOKEN_URL, STRIPE_KEY_URL, mcpServerCredentialNeed } from '../../../src/services/mcp/credentialGate';

describe('MCP credential gate', () => {
  it('does not block local commands, servers with their own credentials, or free catalog servers', () => {
    expect(mcpServerCredentialNeed({ url: '', command: 'node', token: '' }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://notes.example.com/mcp', token: 'secret' }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://notes.example.com/mcp', oauth: { clientId: 'c' } }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://notes.example.com/mcp', headers: { Authorization: 'Bearer abc' } }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://mcp.deepwiki.com/mcp' }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://my-own-server.example/mcp' }).needed).toBe(false);
  });

  it('blocks sign-in catalog servers and GitHub token reuse until a token or sign-in exists', () => {
    const notion = mcpServerCredentialNeed({ url: 'https://mcp.notion.com/mcp' });
    expect(notion.needed).toBe(true);
    expect(notion.getKeyUrl).toBe(NOTION_TOKEN_URL);
    expect(mcpServerCredentialNeed({ url: 'https://mcp.linear.app/mcp' }).getKeyUrl).toBe(LINEAR_KEY_URL);
    expect(mcpServerCredentialNeed({ url: 'https://mcp.stripe.com' }).getKeyUrl).toBe(STRIPE_KEY_URL);
    const github = mcpServerCredentialNeed({ url: 'https://api.githubcopilot.com/mcp/' });
    expect(github).toMatchObject({ needed: true, getKeyUrl: GITHUB_TOKEN_URL, getKeyLabel: 'Get a GitHub token' });
    expect(mcpServerCredentialNeed({ url: 'https://api.githubcopilot.com/mcp/', credentialRef: 'github-token' }).needed).toBe(true);
    expect(mcpServerCredentialNeed({
      url: 'https://api.githubcopilot.com/mcp/', credentialRef: 'github-token', githubReuseAllowed: true,
    }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://mcp.notion.com/mcp', headers: { 'x-api-key': 'k' } }).needed).toBe(false);
    expect(mcpServerCredentialNeed({ url: 'https://mcp.notion.com/mcp', headers: { 'x-api-key': '  ' } }).needed).toBe(true);
  });
});
