import { base64UrlEncode } from '../../../src/connectors/base64';
import { CONNECTORS, connectorAction, connectorDefinition } from '../../../src/connectors/catalog';
import type { ConnectorActionContext, ConnectorDefinition } from '../../../src/connectors/types';

function response(body: unknown, status = 200, ok = status < 400) {
  return { ok, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) } as Response;
}

function contextFor(connector: ConnectorDefinition, body: unknown, status = 200): { ctx: ConnectorActionContext; fetchMock: jest.Mock } {
  const fetchMock = jest.fn(async () => response(body, status));
  return {
    ctx: { fetch: fetchMock as any, accessToken: 'token-secret', grantedScopes: [...connector.oauth.scopes] },
    fetchMock,
  };
}

async function call(connector: ConnectorDefinition, actionId: string, input: unknown, body: unknown, status = 200) {
  const { ctx, fetchMock } = contextFor(connector, body, status);
  const result: any = await connectorAction(connector.id, actionId).run(input as Record<string, unknown>, ctx);
  const lastCall = fetchMock.mock.calls[0] as [string, RequestInit] | undefined;
  expect(lastCall).toBeTruthy();
  expect((lastCall?.[1]?.headers as Record<string, string> | undefined)?.Authorization).toBe('Bearer token-secret');
  return { result, fetchMock, url: lastCall?.[0] ?? '', init: lastCall?.[1] ?? {} };
}

it('lists all first-party connectors', () => {
  expect(CONNECTORS.map((c) => c.id)).toEqual(['google', 'microsoft', 'slack', 'notion', 'jira', 'linear', 'github', 'gitlab']);
});

describe('Google connector actions', () => {
  const c = connectorDefinition('google');

  it('searches and reads Gmail, sends mail, searches Drive and reads or creates calendar events', async () => {
    const search = await call(c, 'gmail.search', { query: 'from:sam', maxResults: 5 }, { messages: [{ id: 'm1', threadId: 't1' }] });
    expect(search.result).toEqual({ messages: [{ id: 'm1', threadId: 't1' }] });
    expect(search.url).toContain('q=from%3Asam');
    expect(search.url).toContain('maxResults=5');

    const message = await call(c, 'gmail.getMessage', { messageId: 'm1' }, {
      id: 'm1', threadId: 't1', snippet: 'Hello', payload: { headers: [{ name: 'Subject', value: 'Hi' }, { name: 'From', value: 'sam@example.com' }], parts: [{ mimeType: 'text/plain', body: { data: base64UrlEncode('Hello body') } }] },
    });
    expect(message.result).toMatchObject({ id: 'm1', subject: 'Hi', from: 'sam@example.com', text: 'Hello body' });

    const sent = await call(c, 'gmail.send', { to: 'a@example.com', subject: 'Hi', body: 'Body' }, { id: 'sent-1', threadId: 't2' });
    expect(sent.result).toEqual({ id: 'sent-1', threadId: 't2' });
    expect(sent.url).toContain('/users/me/messages/send');
    expect(sent.init.method).toBe('POST');
    expect(JSON.parse(String(sent.init.body)).raw).toEqual(expect.any(String));

    const drive = await call(c, 'drive.search', { query: "Q3's report" }, { files: [{ id: 'f1', name: 'Q3.pdf', mimeType: 'application/pdf', webViewLink: 'https://drive/f1', modifiedTime: '2027-01-01T00:00:00Z' }] });
    expect(drive.result.files[0]).toMatchObject({ id: 'f1', name: 'Q3.pdf' });
    expect(decodeURIComponent(drive.url)).toContain("Q3\\'s report");

    const events = await call(c, 'calendar.listEvents', { timeMin: '2027-01-01T00:00:00Z', maxResults: 3 }, { items: [{ id: 'e1', summary: 'Meet', start: { dateTime: '2027-01-01T10:00:00Z' }, end: { dateTime: '2027-01-01T11:00:00Z' }, location: 'Room', htmlLink: 'https://cal/e1' }] });
    expect(events.result.events[0]).toMatchObject({ id: 'e1', summary: 'Meet', start: '2027-01-01T10:00:00Z' });
    expect(events.url).toContain('singleEvents=true');

    const created = await call(c, 'calendar.createEvent', { summary: 'Meet', start: '2027-01-01T10:00:00Z', end: '2027-01-01T11:00:00Z', description: 'Sync' }, { id: 'e2', htmlLink: 'https://cal/e2', status: 'confirmed' });
    expect(created.result).toEqual({ id: 'e2', link: 'https://cal/e2', status: 'confirmed' });
    expect(JSON.parse(String(created.init.body)).start).toEqual({ dateTime: '2027-01-01T10:00:00.000Z' });
  });

  it('refuses an action when a needed scope is not granted', async () => {
    const { ctx, fetchMock } = contextFor(c, {});
    ctx.grantedScopes = ['https://www.googleapis.com/auth/gmail.readonly'];
    await expect(connectorAction('google', 'gmail.send').run({ to: 'a@b.c', subject: 's', body: 'b' }, ctx)).rejects.toThrow(/missing permission/i);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(connectorAction('google', 'calendar.createEvent').run({ summary: 's', start: 'bad', end: 'bad' }, contextFor(c, {}).ctx)).rejects.toThrow(/valid date-times/i);
  });
});

describe('Microsoft connector actions', () => {
  const c = connectorDefinition('microsoft');
  it('searches and sends mail, lists calendar events and searches OneDrive', async () => {
    const mail = await call(c, 'mail.search', { query: 'invoice', maxResults: 4 }, { value: [{ id: 'm1', subject: 'Invoice', from: { emailAddress: { address: 'billing@example.com' } }, receivedDateTime: '2027-01-01T00:00:00Z', bodyPreview: 'Due' }] });
    expect(mail.result.messages[0]).toMatchObject({ id: 'm1', subject: 'Invoice', from: 'billing@example.com' });
    expect(mail.url).toContain('%24search=');

    const sent = await call(c, 'mail.send', { to: 'a@example.com', subject: 'Hi', body: 'Hello', cc: 'b@example.com' }, '', 202);
    expect(sent.result).toEqual({ ok: true });
    expect(sent.url).toContain('/me/sendMail');
    expect(JSON.parse(String(sent.init.body)).message.ccRecipients[0].emailAddress.address).toBe('b@example.com');

    const events = await call(c, 'calendar.listEvents', { start: '2027-01-01T00:00:00Z', end: '2027-01-02T00:00:00Z' }, { value: [{ id: 'e1', subject: 'Meet', start: { dateTime: '2027-01-01T10:00:00Z' }, end: { dateTime: '2027-01-01T11:00:00Z' }, webLink: 'https://outlook/e1' }] });
    expect(events.result.events[0]).toMatchObject({ id: 'e1', subject: 'Meet' });

    const files = await call(c, 'drive.search', { query: 'report' }, { value: [{ id: 'f1', name: 'report.docx', webUrl: 'https://onedrive/f1', lastModifiedDateTime: '2027-01-01T00:00:00Z' }] });
    expect(files.result.files[0]).toMatchObject({ id: 'f1', name: 'report.docx' });
    expect(files.url).toContain('/me/drive/root/search');
  });
});

describe('Slack connector actions', () => {
  const c = connectorDefinition('slack');
  it('lists channels, reads history, searches and posts messages', async () => {
    const channels = await call(c, 'channels.list', { maxResults: 5 }, { ok: true, channels: [{ id: 'C1', name: 'general', is_private: false }] });
    expect(channels.result.channels[0]).toEqual({ id: 'C1', name: 'general', isPrivate: false });
    expect(channels.url).toContain('conversations.list');

    const history = await call(c, 'conversations.history', { channelId: 'C1', maxResults: 2 }, { ok: true, messages: [{ ts: '1.2', user: 'U1', text: 'hi' }] });
    expect(history.result.messages[0]).toEqual({ ts: '1.2', user: 'U1', text: 'hi' });

    const search = await call(c, 'search.messages', { query: 'deploy', maxResults: 2 }, { ok: true, messages: { matches: [{ text: 'deploy now', user: 'U1', channel: { name: 'general' }, ts: '1.3' }] } });
    expect(search.result.matches[0]).toMatchObject({ text: 'deploy now', channel: 'general' });

    const post = await call(c, 'chat.postMessage', { channelId: 'C1', text: 'Hello', threadTs: '1.2' }, { ok: true, ts: '9.9', channel: 'C1' });
    expect(post.result).toEqual({ ts: '9.9', channel: 'C1' });
    expect(JSON.parse(String(post.init.body))).toMatchObject({ channel: 'C1', text: 'Hello', thread_ts: '1.2' });

    const { ctx, fetchMock } = contextFor(c, { ok: false, error: 'channel_not_found' });
    await expect(connectorAction('slack', 'chat.postMessage').run({ channelId: 'C1', text: 'Hello' }, ctx)).rejects.toThrow(/channel_not_found/);
    expect(fetchMock).toHaveBeenCalled();
  });
});

describe('Notion connector actions', () => {
  const c = connectorDefinition('notion');
  it('searches, reads a page, queries a database and creates a page', async () => {
    const search = await call(c, 'search', { query: 'roadmap', maxResults: 5 }, { results: [{ id: 'p1', object: 'page', url: 'https://notion.so/p1', properties: { title: { title: [{ plain_text: 'Roadmap' }] } } }] });
    expect(search.result.results[0]).toEqual({ id: 'p1', type: 'page', title: 'Roadmap', url: 'https://notion.so/p1' });
    expect((search.init.headers as Record<string, string>)['Notion-Version']).toBe('2022-06-28');

    const page = await call(c, 'getPage', { pageId: 'p1' }, { id: 'p1', url: 'https://notion.so/p1', properties: { title: { title: [{ plain_text: 'Roadmap' }] } } });
    expect(page.result).toMatchObject({ id: 'p1', title: 'Roadmap', url: 'https://notion.so/p1' });

    const rows = await call(c, 'queryDatabase', { databaseId: 'd1', maxResults: 3 }, { results: [{ id: 'r1', properties: { Name: { title: [{ plain_text: 'Row' }] } }, url: 'https://notion.so/r1' }] });
    expect(rows.result.results[0]).toMatchObject({ id: 'r1', title: 'Row' });

    const created = await call(c, 'createPage', { parentId: 'p1', title: 'New page' }, { id: 'p2', url: 'https://notion.so/p2' });
    expect(created.result).toEqual({ id: 'p2', url: 'https://notion.so/p2' });
    expect(JSON.parse(String(created.init.body))).toMatchObject({ parent: { page_id: 'p1' }, properties: { title: { title: [{ text: { content: 'New page' } }] } } });
    await expect(connectorAction('notion', 'createPage').run({ parentId: 'p1' }, contextFor(c, {}).ctx)).rejects.toThrow(/Provide a title/);
  });
});

describe('Jira connector actions', () => {
  const c = connectorDefinition('jira');
  it('lists sites, searches and reads issues, adds comments and creates issues', async () => {
    const sites = await call(c, 'accessibleResources', {}, [{ id: 'cloud1', name: 'Site', url: 'https://x.atlassian.net', scopes: ['read:jira-work'] }]);
    expect(sites.result.sites[0]).toMatchObject({ id: 'cloud1', name: 'Site' });

    const search = await call(c, 'searchIssues', { cloudId: 'cloud1', jql: 'project = ABC', maxResults: 3 }, { issues: [{ key: 'ABC-1', fields: { summary: 'Bug', status: { name: 'Open' }, assignee: { displayName: 'Sam' }, priority: { name: 'High' }, updated: '2027-01-01' } }] });
    expect(search.result.issues[0]).toMatchObject({ key: 'ABC-1', summary: 'Bug', status: 'Open', assignee: 'Sam' });
    expect(decodeURIComponent(search.url)).toContain('jql=project = ABC');

    const issue = await call(c, 'getIssue', { cloudId: 'cloud1', issueKey: 'ABC-1' }, { key: 'ABC-1', self: 'https://x/rest/api/3/issue/ABC-1', fields: { summary: 'Bug', status: { name: 'Open' }, description: null } });
    expect(issue.result).toMatchObject({ key: 'ABC-1', summary: 'Bug', status: 'Open' });

    const comment = await call(c, 'addComment', { cloudId: 'cloud1', issueKey: 'ABC-1', comment: 'Looking into it' }, { id: '100' });
    expect(comment.result).toEqual({ id: '100', key: 'ABC-1' });
    expect(JSON.parse(String(comment.init.body)).body.content[0].content[0].text).toBe('Looking into it');

    const created = await call(c, 'createIssue', { cloudId: 'cloud1', projectKey: 'ABC', summary: 'New bug', description: 'Steps', issueType: 'Bug' }, { id: '101', key: 'ABC-2', self: 'https://x/rest/api/3/issue/ABC-2' });
    expect(created.result).toMatchObject({ key: 'ABC-2', id: '101' });
    expect(JSON.parse(String(created.init.body)).fields).toMatchObject({ project: { key: 'ABC' }, summary: 'New bug', issuetype: { name: 'Bug' } });
  });
});

describe('Linear connector actions', () => {
  const c = connectorDefinition('linear');
  it('searches and creates issues and reads the viewer', async () => {
    const search = await call(c, 'searchIssues', { query: 'bug', maxResults: 5 }, { data: { issues: { nodes: [{ id: 'i1', identifier: 'ENG-1', title: 'Bug', url: 'https://linear/i1', state: { name: 'Todo' } }] } } });
    expect(search.result.issues[0]).toMatchObject({ identifier: 'ENG-1', title: 'Bug', status: 'Todo' });
    expect(JSON.parse(String(search.init.body)).query).toContain('$title: String!');

    const noQuery = await call(c, 'searchIssues', {}, { data: { issues: { nodes: [] } } });
    expect(JSON.stringify(noQuery.init.body)).not.toContain('$title');
    expect(noQuery.result.issues).toEqual([]);

    const created = await call(c, 'createIssue', { teamId: 'team-1', title: 'New', description: 'Details' }, { data: { issueCreate: { success: true, issue: { id: 'i2', identifier: 'ENG-2', title: 'New', url: 'https://linear/i2' } } } });
    expect(created.result).toMatchObject({ identifier: 'ENG-2', title: 'New' });
    expect(JSON.parse(String(created.init.body)).variables.input).toMatchObject({ teamId: 'team-1', title: 'New', description: 'Details' });

    const viewer = await call(c, 'viewer', {}, { data: { viewer: { id: 'u1', name: 'Sam', email: 'sam@example.com' } } });
    expect(viewer.result).toEqual({ id: 'u1', name: 'Sam', email: 'sam@example.com' });

    const failed = contextFor(c, { errors: [{ message: 'not allowed' }] });
    await expect(connectorAction('linear', 'viewer').run({}, failed.ctx)).rejects.toThrow(/not allowed/);
  });
});

describe('GitHub connector actions', () => {
  const c = connectorDefinition('github');
  it('searches repositories, lists issues and pull requests, and creates issues and pull requests', async () => {
    const repos = await call(c, 'searchRepositories', { query: 'atlas', maxResults: 2 }, { items: [{ full_name: 'coolchan03/Atlas', description: 'App', html_url: 'https://github.com/coolchan03/Atlas', stargazers_count: 7 }] });
    expect(repos.result.repositories[0]).toMatchObject({ fullName: 'coolchan03/Atlas', stars: 7 });
    expect((repos.init.headers as Record<string, string>).Accept).toBe('application/vnd.github+json');

    const issues = await call(c, 'listIssues', { owner: 'coolchan03', repo: 'Atlas', maxResults: 5 }, [{ number: 1, title: 'Bug', state: 'open', html_url: 'https://github.com/o/r/issues/1', user: { login: 'sam' } }, { number: 2, title: 'PR', pull_request: {} }]);
    expect(issues.result.issues).toEqual([{ number: 1, title: 'Bug', state: 'open', url: 'https://github.com/o/r/issues/1', author: 'sam' }]);

    const prs = await call(c, 'listPullRequests', { owner: 'coolchan03', repo: 'Atlas' }, [{ number: 3, title: 'Fix', state: 'open', html_url: 'https://github.com/o/r/pull/3', head: { ref: 'fix' }, base: { ref: 'main' } }]);
    expect(prs.result.pullRequests[0]).toMatchObject({ number: 3, head: 'fix', base: 'main' });

    const created = await call(c, 'createIssue', { owner: 'coolchan03', repo: 'Atlas', title: 'New issue', body: 'Details' }, { number: 4, html_url: 'https://github.com/o/r/issues/4', title: 'New issue' });
    expect(created.result).toMatchObject({ number: 4, url: 'https://github.com/o/r/issues/4' });
    expect(JSON.parse(String(created.init.body))).toMatchObject({ title: 'New issue', body: 'Details' });

    const pr = await call(c, 'createPullRequest', { owner: 'coolchan03', repo: 'Atlas', title: 'PR title', head: 'fix', base: 'main' }, { number: 5, html_url: 'https://github.com/o/r/pull/5', title: 'PR title' });
    expect(pr.result).toMatchObject({ number: 5, title: 'PR title' });
  });
});

describe('GitLab connector actions', () => {
  const c = connectorDefinition('gitlab');
  it('searches projects, lists issues and merge requests, and creates issues', async () => {
    const projects = await call(c, 'searchProjects', { query: 'atlas', maxResults: 2 }, [{ id: 42, path_with_namespace: 'team/atlas', web_url: 'https://gitlab.com/team/atlas', description: 'App' }]);
    expect(projects.result.projects[0]).toMatchObject({ id: 42, pathWithNamespace: 'team/atlas' });
    expect(projects.url).toContain('/projects?');

    const issues = await call(c, 'listIssues', { projectId: '42', state: 'opened' }, [{ iid: 7, title: 'Bug', state: 'opened', web_url: 'https://gitlab.com/team/atlas/-/issues/7', author: { username: 'sam' } }]);
    expect(issues.result.issues[0]).toMatchObject({ iid: 7, title: 'Bug', author: 'sam' });
    expect(issues.url).toContain('/projects/42/issues');

    const mrs = await call(c, 'listMergeRequests', { projectId: 'team/atlas' }, [{ iid: 8, title: 'Fix', state: 'opened', web_url: 'https://gitlab.com/team/atlas/-/merge_requests/8', source_branch: 'fix', target_branch: 'main' }]);
    expect(mrs.result.mergeRequests[0]).toMatchObject({ iid: 8, sourceBranch: 'fix', targetBranch: 'main' });
    expect(mrs.url).toContain('/projects/team%2Fatlas/merge_requests');

    const created = await call(c, 'createIssue', { projectId: '42', title: 'New', description: 'Details' }, { iid: 9, title: 'New', web_url: 'https://gitlab.com/team/atlas/-/issues/9' });
    expect(created.result).toMatchObject({ iid: 9, url: 'https://gitlab.com/team/atlas/-/issues/9' });
    expect(JSON.parse(String(created.init.body))).toMatchObject({ title: 'New', description: 'Details' });
  });
});
