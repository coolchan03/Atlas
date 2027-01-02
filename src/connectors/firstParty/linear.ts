import { fetchJson, optionalNumber, requireText } from '../http';
import { ConnectorError, requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'Linear';
const GRAPHQL = 'https://api.linear.app/graphql';

async function graphql<T>(context: ConnectorActionContext, query: string, variables: Record<string, unknown>): Promise<T> {
  const data = await fetchJson<{ data?: T; errors?: Array<{ message?: string }> }>(context, PROVIDER, GRAPHQL, {
    method: 'POST', token: context.accessToken, body: { query, variables },
  });
  if (data.errors?.length) throw new ConnectorError(PROVIDER, `Linear refused the request: ${String(data.errors[0]?.message || 'unknown error')}.`);
  if (!data.data) throw new ConnectorError(PROVIDER, 'Linear returned no data.');
  return data.data;
}

async function searchIssues(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['read']);
  const query = typeof (input as { query?: unknown })?.query === 'string' ? String((input as { query?: unknown }).query).trim() : undefined;
  const variable = query ? ', $title: String!' : '';
  const filter = query ? ', filter: { title: { contains: $title } }' : '';
  const data = await graphql<{ issues?: { nodes?: Array<Record<string, any>> } }>(context, `
    query Issues($first: Int!${variable}) {
      issues(first: $first${filter}) {
        nodes { id identifier title url state { name } }
      }
    }`, { first: optionalNumber(input, 'maxResults') ?? 10, ...(query ? { title: query } : {}) });
  return { issues: (data.issues?.nodes ?? []).map((issue) => ({
    id: String(issue.id ?? ''), identifier: String(issue.identifier ?? ''), title: String(issue.title ?? ''),
    url: String(issue.url ?? ''), status: String(issue.state?.name ?? ''),
  })) };
}

async function createIssue(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['write']);
  const teamId = requireText(input, 'teamId', PROVIDER);
  const title = requireText(input, 'title', PROVIDER);
  const description = typeof (input as { description?: unknown })?.description === 'string' ? String((input as { description?: unknown }).description) : undefined;
  const data = await graphql<{ issueCreate?: { success?: boolean; issue?: Record<string, any> } }>(context, `
    mutation CreateIssue($input: IssueCreateInput!) {
      issueCreate(input: $input) { success issue { id identifier title url } }
    }`, { input: { teamId, title, ...(description ? { description } : {}) } });
  if (!data.issueCreate?.success) throw new ConnectorError(PROVIDER, 'Linear did not create the issue.');
  const issue = data.issueCreate.issue ?? {};
  return { id: String(issue.id ?? ''), identifier: String(issue.identifier ?? ''), title: String(issue.title ?? ''), url: String(issue.url ?? '') };
}

async function viewer(_input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['read']);
  const data = await graphql<{ viewer?: Record<string, unknown> }>(context, 'query Viewer { viewer { id name email } }', {});
  return { id: String(data.viewer?.id ?? ''), name: String(data.viewer?.name ?? ''), email: String(data.viewer?.email ?? '') };
}

export const linearConnector: ConnectorDefinition = {
  id: 'linear',
  name: 'Linear',
  description: 'Search issues, read the current user and create issues in Linear.',
  dataNote: 'Sends the issue and team fields you approve to Linear. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://linear.app/oauth/authorize',
    tokenUrl: 'https://api.linear.app/oauth/token',
    scopes: ['read', 'write'], tokenAuthStyle: 'body', tokenRequestFormat: 'form',
    extraAuthParams: { actor: 'user' },
  },
  actions: [
    { id: 'searchIssues', name: 'Search Linear issues', description: 'Find issues by title.', risk: 'read', scopes: ['read'], run: searchIssues },
    { id: 'createIssue', name: 'Create a Linear issue', description: 'Create an issue after approval.', risk: 'write', scopes: ['write'], run: createIssue },
    { id: 'viewer', name: 'Read the Linear user', description: 'Show the signed-in Linear user.', risk: 'read', scopes: ['read'], run: viewer },
  ],
};
