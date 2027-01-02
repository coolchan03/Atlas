import { fetchJson, isUnknownRecord, optionalNumber, optionalText, requireText } from '../http';
import { ConnectorError, requireConnectorScopes, type ConnectorActionContext, type ConnectorDefinition } from '../types';

const PROVIDER = 'Notion';
const BASE = 'https://api.notion.com/v1';
const VERSION_HEADERS = { 'Notion-Version': '2022-06-28' };

function notionTitle(properties: unknown): string {
  if (!isUnknownRecord(properties)) return '';
  for (const value of Object.values(properties)) {
    if (!isUnknownRecord(value) || !Array.isArray(value.title)) continue;
    const text = value.title.map((part) => isUnknownRecord(part) && typeof part.plain_text === 'string' ? part.plain_text : '').join('');
    if (text) return text;
  }
  return '';
}

async function notionRequest<T>(context: ConnectorActionContext, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  return fetchJson<T>(context, PROVIDER, `${BASE}${path}`, {
    ...init, token: context.accessToken, headers: VERSION_HEADERS,
  });
}

async function searchPages(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, []);
  const data = await notionRequest<{ results?: Array<Record<string, any>> }>(context, '/search', {
    method: 'POST', body: { ...(optionalText(input, 'query') ? { query: optionalText(input, 'query') } : {}), page_size: optionalNumber(input, 'maxResults') ?? 10 },
  });
  return { results: (data.results ?? []).map((item) => ({
    id: String(item.id ?? ''), type: String(item.object ?? ''), title: notionTitle(item.properties), url: String(item.url ?? ''),
  })) };
}

async function getPage(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, []);
  const pageId = requireText(input, 'pageId', PROVIDER);
  const data = await notionRequest<Record<string, any>>(context, `/pages/${encodeURIComponent(pageId)}`);
  return { id: String(data.id ?? pageId), title: notionTitle(data.properties), url: String(data.url ?? ''), properties: data.properties ?? {} };
}

async function queryDatabase(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, []);
  const databaseId = requireText(input, 'databaseId', PROVIDER);
  const data = await notionRequest<{ results?: Array<Record<string, any>> }>(context, `/databases/${encodeURIComponent(databaseId)}/query`, {
    method: 'POST', body: { page_size: optionalNumber(input, 'maxResults') ?? 10 },
  });
  return { results: (data.results ?? []).map((item) => ({ id: String(item.id ?? ''), title: notionTitle(item.properties), url: String(item.url ?? '') })) };
}

async function createPage(input: unknown, context: ConnectorActionContext) {
  requireConnectorScopes(context, PROVIDER, []);
  const parentId = requireText(input, 'parentId', PROVIDER);
  const title = optionalText(input, 'title');
  const propertiesInput = isUnknownRecord((input as Record<string, unknown>)?.properties) ? (input as Record<string, unknown>).properties : null;
  if (!title && !propertiesInput) throw new ConnectorError(PROVIDER, 'Provide a title or properties to create the page.');
  const parentType = optionalText(input, 'parentType') === 'database' ? 'database_id' : 'page_id';
  const properties = propertiesInput ?? { title: { title: [{ text: { content: title ?? '' } }] } };
  const data = await notionRequest<Record<string, any>>(context, '/pages', {
    method: 'POST', body: { parent: { [parentType]: parentId }, properties },
  });
  return { id: String(data.id ?? ''), url: String(data.url ?? '') };
}

export const notionConnector: ConnectorDefinition = {
  id: 'notion',
  name: 'Notion',
  description: 'Search pages and databases, and create pages in Notion.',
  dataNote: 'Sends the search, page and database fields you approve to Notion. Tokens stay on this device.',
  oauth: {
    authorizeUrl: 'https://api.notion.com/v1/oauth/authorize',
    tokenUrl: 'https://api.notion.com/v1/oauth/token',
    scopes: [], pkce: false, tokenAuthStyle: 'basic', tokenRequestFormat: 'json',
    extraAuthParams: { owner: 'user' },
  },
  actions: [
    { id: 'search', name: 'Search Notion', description: 'Search pages and databases shared with the connection.', risk: 'read', scopes: [], run: searchPages },
    { id: 'getPage', name: 'Read a Notion page', description: 'Read one page and its properties.', risk: 'read', scopes: [], run: getPage },
    { id: 'queryDatabase', name: 'Query a Notion database', description: 'List rows in one database.', risk: 'read', scopes: [], run: queryDatabase },
    { id: 'createPage', name: 'Create a Notion page', description: 'Create a page after approval.', risk: 'write', scopes: [], run: createPage },
  ],
};
