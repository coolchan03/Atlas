import { fetchJson, optionalNumber, optionalText, requireText, withQuery } from '../http';
import { requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'GitHub';
const BASE = 'https://api.github.com';
const HEADERS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };

async function github<T>(context: ConnectorActionContext, path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  const url = withQuery(`${BASE}${path}`, init.query ?? {});
  return fetchJson<T>(context, PROVIDER, url, { method: init.method, body: init.body, token: context.accessToken, headers: HEADERS });
}

function repoPath(input: unknown, suffix: string): string {
  const owner = requireText(input, 'owner', PROVIDER);
  const repo = requireText(input, 'repo', PROVIDER);
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${suffix}`;
}

async function searchRepositories(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['repo']);
  const query = requireText(input, 'query', PROVIDER);
  const data = await github<{ items?: Array<Record<string, any>> }>(context, '/search/repositories', { query: { q: query, per_page: optionalNumber(input, 'maxResults') ?? 10 } });
  return { repositories: (data.items ?? []).map((repo) => ({
    fullName: String(repo.full_name ?? ''), description: String(repo.description ?? ''), url: String(repo.html_url ?? ''),
    stars: Number(repo.stargazers_count) || 0,
  })) };
}

async function listIssues(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['repo']);
  const state = optionalText(input, 'state') ?? 'open';
  const data = await github<Array<Record<string, any>>>(context, repoPath(input, '/issues'), { query: { state, per_page: optionalNumber(input, 'maxResults') ?? 10 } });
  return { issues: (Array.isArray(data) ? data : []).filter((issue) => !issue.pull_request).map((issue) => ({
    number: Number(issue.number) || 0, title: String(issue.title ?? ''), state: String(issue.state ?? ''),
    url: String(issue.html_url ?? ''), author: String(issue.user?.login ?? ''),
  })) };
}

async function listPullRequests(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['repo']);
  const state = optionalText(input, 'state') ?? 'open';
  const data = await github<Array<Record<string, any>>>(context, repoPath(input, '/pulls'), { query: { state, per_page: optionalNumber(input, 'maxResults') ?? 10 } });
  return { pullRequests: (Array.isArray(data) ? data : []).map((pr) => ({
    number: Number(pr.number) || 0, title: String(pr.title ?? ''), state: String(pr.state ?? ''),
    url: String(pr.html_url ?? ''), head: String(pr.head?.ref ?? ''), base: String(pr.base?.ref ?? ''),
  })) };
}

async function createIssue(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['repo']);
  const title = requireText(input, 'title', PROVIDER);
  const body = optionalText(input, 'body');
  const data = await github<Record<string, any>>(context, repoPath(input, '/issues'), {
    method: 'POST', body: { title, ...(body ? { body } : {}) },
  });
  return { number: Number(data.number) || 0, url: String(data.html_url ?? ''), title: String(data.title ?? title) };
}

async function createPullRequest(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, ['repo']);
  const title = requireText(input, 'title', PROVIDER);
  const head = requireText(input, 'head', PROVIDER);
  const base = requireText(input, 'base', PROVIDER);
  const body = optionalText(input, 'body');
  const data = await github<Record<string, any>>(context, repoPath(input, '/pulls'), {
    method: 'POST', body: { title, head, base, ...(body ? { body } : {}) },
  });
  return { number: Number(data.number) || 0, url: String(data.html_url ?? ''), title: String(data.title ?? title) };
}

export const githubConnector: ConnectorDefinition = {
  id: 'github',
  name: 'GitHub',
  description: 'Search repositories and read or create issues and pull requests.',
  dataNote: 'Sends repository, issue and pull request fields you approve to GitHub. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scopes: ['repo', 'read:user'], tokenAuthStyle: 'body', tokenRequestFormat: 'form',
    tokenHeaders: { Accept: 'application/json' },
  },
  actions: [
    { id: 'searchRepositories', name: 'Search GitHub repositories', description: 'Search public and private repositories.', risk: 'read', scopes: ['repo'], run: searchRepositories },
    { id: 'listIssues', name: 'List GitHub issues', description: 'List issues in one repository.', risk: 'read', scopes: ['repo'], run: listIssues },
    { id: 'listPullRequests', name: 'List GitHub pull requests', description: 'List pull requests in one repository.', risk: 'read', scopes: ['repo'], run: listPullRequests },
    { id: 'createIssue', name: 'Create a GitHub issue', description: 'Create an issue after approval.', risk: 'write', scopes: ['repo'], run: createIssue },
    { id: 'createPullRequest', name: 'Create a GitHub pull request', description: 'Open a pull request after approval.', risk: 'write', scopes: ['repo'], run: createPullRequest },
  ],
};
