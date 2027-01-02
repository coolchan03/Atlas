import { fetchJson, optionalNumber, optionalText, requireText, withQuery } from '../http';
import { requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'Jira';
const SCOPES = ['read:jira-work', 'write:jira-work', 'offline_access'] as const;

function jiraBase(context: ConnectorActionContext, input: unknown): string {
  const cloudId = requireText(input, 'cloudId', PROVIDER);
  return `https://api.atlassian.com/ex/jira/${encodeURIComponent(cloudId)}/rest/api/3`;
}

function adfParagraph(text: string) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

async function accessibleResources(_input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['read:jira-work']);
  const data = await fetchJson<Array<Record<string, unknown>>>(context, PROVIDER, 'https://api.atlassian.com/oauth/token/accessible-resources', { token: context.accessToken });
  return { sites: (Array.isArray(data) ? data : []).map((site) => ({
    id: String(site.id ?? ''), name: String(site.name ?? ''), url: String(site.url ?? ''),
    scopes: Array.isArray(site.scopes) ? site.scopes.map(String) : [],
  })) };
}

async function searchIssues(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['read:jira-work']);
  const base = jiraBase(context, input);
  const url = withQuery(`${base}/search`, {
    jql: optionalText(input, 'jql') ?? 'order by updated DESC', maxResults: optionalNumber(input, 'maxResults') ?? 10,
    fields: 'summary,status,assignee,priority,updated',
  });
  const data = await fetchJson<{ issues?: Array<Record<string, any>> }>(context, PROVIDER, url, { token: context.accessToken });
  return { issues: (data.issues ?? []).map((issue) => ({
    key: String(issue.key ?? ''), summary: String(issue.fields?.summary ?? ''),
    status: String(issue.fields?.status?.name ?? ''), assignee: String(issue.fields?.assignee?.displayName ?? ''),
    priority: String(issue.fields?.priority?.name ?? ''), updated: String(issue.fields?.updated ?? ''),
  })) };
}

async function getIssue(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['read:jira-work']);
  const base = jiraBase(context, input);
  const key = requireText(input, 'issueKey', PROVIDER);
  const data = await fetchJson<Record<string, any>>(context, PROVIDER, `${base}/issue/${encodeURIComponent(key)}`, { token: context.accessToken });
  return {
    key: String(data.key ?? key), summary: String(data.fields?.summary ?? ''), description: data.fields?.description ?? null,
    status: String(data.fields?.status?.name ?? ''), url: String(data.self ?? ''),
  };
}

async function addComment(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['write:jira-work']);
  const base = jiraBase(context, input);
  const key = requireText(input, 'issueKey', PROVIDER);
  const comment = requireText(input, 'comment', PROVIDER);
  const data = await fetchJson<Record<string, any>>(context, PROVIDER, `${base}/issue/${encodeURIComponent(key)}/comment`, {
    method: 'POST', token: context.accessToken, body: { body: adfParagraph(comment) },
  });
  return { id: String(data.id ?? ''), key };
}

async function createIssue(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['write:jira-work']);
  const base = jiraBase(context, input);
  const projectKey = requireText(input, 'projectKey', PROVIDER);
  const summary = requireText(input, 'summary', PROVIDER);
  const description = optionalText(input, 'description');
  const data = await fetchJson<Record<string, unknown>>(context, PROVIDER, `${base}/issue`, {
    method: 'POST', token: context.accessToken,
    body: { fields: {
      project: { key: projectKey }, summary, issuetype: { name: optionalText(input, 'issueType') ?? 'Task' },
      ...(description ? { description: adfParagraph(description) } : {}),
    } },
  });
  return { id: String(data.id ?? ''), key: String(data.key ?? ''), url: String(data.self ?? '') };
}

export const jiraConnector: ConnectorDefinition = {
  id: 'jira',
  name: 'Jira',
  description: 'Search and update Jira issues in your Atlassian sites.',
  dataNote: 'Sends the issue, comment and project fields you approve to Atlassian. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://auth.atlassian.com/authorize',
    tokenUrl: 'https://auth.atlassian.com/oauth/token',
    scopes: SCOPES, pkce: false, tokenAuthStyle: 'body', tokenRequestFormat: 'form',
    extraAuthParams: { audience: 'api.atlassian.com', prompt: 'consent' },
  },
  actions: [
    { id: 'accessibleResources', name: 'List Jira sites', description: 'List Atlassian sites this connection can use.', risk: 'read', scopes: ['read:jira-work'], run: accessibleResources },
    { id: 'searchIssues', name: 'Search Jira issues', description: 'Search with JQL.', risk: 'read', scopes: ['read:jira-work'], run: searchIssues },
    { id: 'getIssue', name: 'Read a Jira issue', description: 'Read one issue by key.', risk: 'read', scopes: ['read:jira-work'], run: getIssue },
    { id: 'addComment', name: 'Comment on a Jira issue', description: 'Add a comment after approval.', risk: 'write', scopes: ['write:jira-work'], run: addComment },
    { id: 'createIssue', name: 'Create a Jira issue', description: 'Create an issue after approval.', risk: 'write', scopes: ['write:jira-work'], run: createIssue },
  ],
};
