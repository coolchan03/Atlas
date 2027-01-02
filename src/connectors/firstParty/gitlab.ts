import { fetchJson, optionalNumber, optionalText, requireText, withQuery } from '../http';
import { requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'GitLab';
const DEFAULT_BASE = 'https://gitlab.com/api/v4';

function apiBase(context: ConnectorActionContext): string {
  return (context.baseUrl ?? DEFAULT_BASE).replace(/\/+$/, '');
}

function projectId(input: unknown): string {
  return encodeURIComponent(requireText(input, 'projectId', PROVIDER));
}

function projectUrl(context: ConnectorActionContext, input: unknown, suffix: string): string {
  return `${apiBase(context)}/projects/${projectId(input)}${suffix}`;
}

async function searchProjects(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['api']);
  const query = optionalText(input, 'query') ?? '';
  const data = await fetchJson<Array<Record<string, any>>>(context, PROVIDER, withQuery(`${apiBase(context)}/projects`, {
    search: query, membership: true, per_page: optionalNumber(input, 'maxResults') ?? 10,
  }), { token: context.accessToken });
  return { projects: (Array.isArray(data) ? data : []).map((project) => ({
    id: Number(project.id) || 0, pathWithNamespace: String(project.path_with_namespace ?? ''),
    url: String(project.web_url ?? ''), description: String(project.description ?? ''),
  })) };
}

async function listIssues(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['api']);
  const state = optionalText(input, 'state') ?? 'opened';
  const data = await fetchJson<Array<Record<string, any>>>(context, PROVIDER, withQuery(projectUrl(context, input, '/issues'), {
    state, per_page: optionalNumber(input, 'maxResults') ?? 10,
  }), { token: context.accessToken });
  return { issues: (Array.isArray(data) ? data : []).map((issue) => ({
    iid: Number(issue.iid) || 0, title: String(issue.title ?? ''), state: String(issue.state ?? ''),
    url: String(issue.web_url ?? ''), author: String(issue.author?.username ?? ''),
  })) };
}

async function listMergeRequests(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['api']);
  const state = optionalText(input, 'state') ?? 'opened';
  const data = await fetchJson<Array<Record<string, any>>>(context, PROVIDER, withQuery(projectUrl(context, input, '/merge_requests'), {
    state, per_page: optionalNumber(input, 'maxResults') ?? 10,
  }), { token: context.accessToken });
  return { mergeRequests: (Array.isArray(data) ? data : []).map((mr) => ({
    iid: Number(mr.iid) || 0, title: String(mr.title ?? ''), state: String(mr.state ?? ''),
    url: String(mr.web_url ?? ''), sourceBranch: String(mr.source_branch ?? ''), targetBranch: String(mr.target_branch ?? ''),
  })) };
}

async function createIssue(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['api']);
  const title = requireText(input, 'title', PROVIDER);
  const description = optionalText(input, 'description');
  const data = await fetchJson<Record<string, any>>(context, PROVIDER, projectUrl(context, input, '/issues'), {
    method: 'POST', token: context.accessToken, body: { title, ...(description ? { description } : {}) },
  });
  return { iid: Number(data.iid) || 0, title: String(data.title ?? title), url: String(data.web_url ?? '') };
}

export const gitlabConnector: ConnectorDefinition = {
  id: 'gitlab',
  name: 'GitLab',
  description: 'Search projects, read or create issues and list merge requests.',
  dataNote: 'Sends project, issue and merge request fields you approve to GitLab. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://gitlab.com/oauth/authorize',
    tokenUrl: 'https://gitlab.com/oauth/token',
    scopes: ['api', 'read_user'], tokenAuthStyle: 'body', tokenRequestFormat: 'form',
  },
  actions: [
    { id: 'searchProjects', name: 'Search GitLab projects', description: 'Search projects you belong to.', risk: 'read', scopes: ['api'], run: searchProjects },
    { id: 'listIssues', name: 'List GitLab issues', description: 'List issues in one project.', risk: 'read', scopes: ['api'], run: listIssues },
    { id: 'listMergeRequests', name: 'List GitLab merge requests', description: 'List merge requests in one project.', risk: 'read', scopes: ['api'], run: listMergeRequests },
    { id: 'createIssue', name: 'Create a GitLab issue', description: 'Create an issue after approval.', risk: 'write', scopes: ['api'], run: createIssue },
  ],
};
