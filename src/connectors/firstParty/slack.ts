import { fetchJson, isUnknownRecord, optionalNumber, optionalText, requireText, withQuery, type QueryValue } from '../http';
import { ConnectorError, requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'Slack';
const API = 'https://slack.com/api';
const SCOPES = ['channels:read', 'groups:read', 'im:read', 'im:history', 'chat:write', 'search:read'] as const;

function slackHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

async function slackGet<T extends Record<string, unknown>>(context: ConnectorActionContext, method: string, query: Record<string, QueryValue>): Promise<T> {
  const data = await fetchJson<T & { ok?: boolean; error?: string }>(context, PROVIDER, withQuery(`${API}/${method}`, query), { token: context.accessToken, headers: slackHeaders(context.accessToken) });
  if (data.ok !== true) throw new ConnectorError(PROVIDER, `Slack refused the request: ${String(data.error || 'unknown error')}.`);
  return data;
}

async function listChannels(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['channels:read']);
  const data = await slackGet<{ channels?: Array<Record<string, unknown>> }>(context, 'conversations.list', {
    types: 'public_channel,private_channel', limit: optionalNumber(input, 'maxResults') ?? 20, exclude_archived: true,
  });
  return { channels: (data.channels ?? []).map((channel) => ({ id: String(channel.id ?? ''), name: String(channel.name ?? ''), isPrivate: channel.is_private === true })) };
}

async function channelHistory(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['im:history', 'channels:read']);
  const channel = requireText(input, 'channelId', PROVIDER);
  const data = await slackGet<{ messages?: Array<Record<string, unknown>> }>(context, 'conversations.history', { channel, limit: optionalNumber(input, 'maxResults') ?? 20 });
  return { messages: (data.messages ?? []).map((message) => ({
    ts: String(message.ts ?? ''), user: String(message.user ?? ''), text: String(message.text ?? ''),
  })) };
}

async function searchMessages(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['search:read']);
  const query = requireText(input, 'query', PROVIDER);
  const data = await slackGet<{ messages?: { matches?: Array<Record<string, unknown>> } }>(context, 'search.messages', { query, count: optionalNumber(input, 'maxResults') ?? 20 });
  return { matches: (data.messages?.matches ?? []).map((match) => {
    const channel = isUnknownRecord(match.channel) ? match.channel : null;
    return { text: String(match.text ?? ''), user: String(match.user ?? ''), channel: String(channel?.name ?? ''), ts: String(match.ts ?? '') };
  }) };
}

async function postMessage(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['chat:write']);
  const channel = requireText(input, 'channelId', PROVIDER);
  const text = requireText(input, 'text', PROVIDER);
  const data = await fetchJson<{ ok?: boolean; error?: string; ts?: string; channel?: string }>(context, PROVIDER, `${API}/chat.postMessage`, {
    method: 'POST', token: context.accessToken, headers: slackHeaders(context.accessToken),
    body: { channel, text, ...(optionalText(input, 'threadTs') ? { thread_ts: optionalText(input, 'threadTs') } : {}) },
  });
  if (data.ok !== true) throw new ConnectorError(PROVIDER, `Slack refused the message: ${String(data.error || 'unknown error')}.`);
  return { ts: String(data.ts ?? ''), channel: String(data.channel ?? channel) };
}

export const slackConnector: ConnectorDefinition = {
  id: 'slack',
  name: 'Slack',
  description: 'Search and send messages in Slack workspaces.',
  dataNote: 'Sends the channel, message and search text you approve to Slack. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://slack.com/oauth/v2/authorize',
    tokenUrl: 'https://slack.com/api/oauth.v2.access',
    scopes: SCOPES, tokenAuthStyle: 'body', tokenRequestFormat: 'form',
  },
  actions: [
    { id: 'channels.list', name: 'List Slack channels', description: 'List channels the connection can see.', risk: 'read', scopes: ['channels:read'], run: listChannels },
    { id: 'conversations.history', name: 'Read Slack channel history', description: 'Read recent messages in one channel.', risk: 'read', scopes: ['im:history', 'channels:read'], run: channelHistory },
    { id: 'search.messages', name: 'Search Slack messages', description: 'Search messages in the workspace.', risk: 'read', scopes: ['search:read'], run: searchMessages },
    { id: 'chat.postMessage', name: 'Send a Slack message', description: 'Post a message after approval.', risk: 'send', scopes: ['chat:write'], run: postMessage },
  ],
};
