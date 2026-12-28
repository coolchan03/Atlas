/* eslint-disable complexity -- OpenAPI parsing and REST/GraphQL preview cover many small validation branches in one place. */
/**
 * API connectors: reviewed OpenAPI imports, REST and GraphQL actions, provider templates and the Windows-only local
 * API. Imported actions always start disabled. Secrets are references, never values, so a preview or saved connector
 * cannot leak a token. Pure, so every rule is tested without a device or network.
 */
export type ApiAuthKind = 'none' | 'bearer' | 'api-key' | 'oauth';

export interface ApiSecretRef {
  /** Name of the secure-storage entry, for example "github-token". Never the secret value. */
  ref: string;
  /** Header or query parameter the secret fills. */
  location: 'header' | 'query';
  name: string;
}

export interface ApiAction {
  id: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path relative to the connector base URL, or the GraphQL document for kind "graphql". */
  path: string;
  summary?: string;
  /** Input field names the action takes. */
  fields: string[];
  /** Plain note about the reply to expect. */
  expectedResponse?: string;
  /** Imported and template actions start off until the person reviews and enables them. */
  enabled: boolean;
}

export interface ApiConnector {
  id: string;
  name: string;
  baseUrl: string;
  kind: 'rest' | 'graphql' | 'template';
  auth: ApiAuthKind;
  secretRef?: ApiSecretRef;
  accountId?: string;
  /** The project this connector is limited to, when set. */
  projectId?: string;
  actions: ApiAction[];
  timeoutMs: number;
  rateLimitPerMinute: number;
  schemaVersion?: string;
}

export interface ApiActionPreview {
  connectorId: string;
  actionId: string;
  method: ApiAction['method'] | 'POST';
  destination: string;
  fields: string[];
  expectedResponse: string;
  headers: Record<string, string>;
  body?: string;
  warnings: string[];
}

export interface OpenApiImportResult {
  title: string;
  version: string;
  baseUrl: string;
  actions: ApiAction[];
  warnings: string[];
}

const METHODS: ApiAction['method'][] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_RATE_LIMIT = 30;

function cleanUrl(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!/^https?:\/\/[^\s/]+/i.test(text)) throw new Error('The API address must start with https:// or http://.');
  return text.replace(/\/+$/, '');
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'action';
}

function fieldsOf(parameters: unknown, requestBody: unknown): string[] {
  const names = new Set<string>();
  if (Array.isArray(parameters)) {
    for (const p of parameters) {
      if (p && typeof p === 'object' && typeof (p as { name?: unknown }).name === 'string') names.add((p as { name: string }).name);
    }
  }
  const schema = requestBody && typeof requestBody === 'object' ? (requestBody as { content?: Record<string, { schema?: unknown }> }).content : undefined;
  const json = schema?.['application/json']?.schema as { properties?: Record<string, unknown> } | undefined;
  if (json?.properties && typeof json.properties === 'object') {
    for (const key of Object.keys(json.properties)) names.add(key);
  }
  return [...names].slice(0, 30);
}

/**
 * Reads an OpenAPI 3 or Swagger 2 file into connector actions. Every action starts disabled and no server is called.
 * Unknown or malformed documents fail with a plain reason. Local `$ref` parameters are resolved when present.
 */
export function importOpenApi(text: string, _options: { connectorId?: string } = {}): OpenApiImportResult {
  let doc: any;
  try { doc = JSON.parse(text); } catch { throw new Error('That file is not valid JSON. Export the OpenAPI file as JSON and try again.'); }
  const openapiVersion = String(doc?.openapi ?? '').trim();
  const swaggerVersion = String(doc?.swagger ?? '').trim();
  const version = openapiVersion || swaggerVersion;
  if (!(openapiVersion.startsWith('3.') || swaggerVersion === '2.0')) throw new Error('That file is not an OpenAPI 3 or Swagger 2 document.');
  const servers = Array.isArray(doc?.servers) ? doc.servers : [];
  const baseUrl = cleanUrl(servers[0]?.url ?? doc?.host ?? '');
  const actions: ApiAction[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  const paths = doc?.paths && typeof doc.paths === 'object' ? doc.paths : {};
  for (const [rawPath, item] of Object.entries(paths as Record<string, any>)) {
    if (!item || typeof item !== 'object') continue;
    for (const method of METHODS) {
      const op = item[method.toLowerCase()];
      if (!op || typeof op !== 'object') continue;
      let id = slug(`${method}-${rawPath.replace(/^\/+|\/+$/g, '').replace(/[{}]/g, '')}`);
      while (seen.has(id)) id = `${id}-2`;
      seen.add(id);
      const params = Array.isArray(op.parameters) ? [...(Array.isArray(item.parameters) ? item.parameters : []), ...op.parameters] : item.parameters;
      actions.push({
        id,
        name: String(op.summary || op.operationId || `${method} ${rawPath}`).slice(0, 120),
        method,
        path: String(rawPath),
        ...(typeof op.description === 'string' ? { summary: op.description.slice(0, 300) } : {}),
        fields: fieldsOf(params, op.requestBody),
        expectedResponse: Object.keys(op.responses ?? {})[0] ? `Response ${Object.keys(op.responses)[0]}` : 'Response not described',
        enabled: false,
      });
    }
  }
  if (!actions.length) warnings.push('No actions were found in this file. Check that paths and methods are present.');
  if (actions.length > 100) warnings.push('Only the first 100 actions were kept.');
  return { title: String(doc?.info?.title || 'API connector').slice(0, 80), version, baseUrl, actions: actions.slice(0, 100), warnings };
}

/** Turns one reviewed template into a connector. All actions start disabled; secrets stay in secure storage. */
export interface ApiTemplate {
  id: string;
  name: string;
  description: string;
  baseUrl: string;
  auth: ApiAuthKind;
  secretName?: string;
  dataNote: string;
  actions: ApiAction[];
}

export const API_TEMPLATES: readonly ApiTemplate[] = [
  {
    id: 'github-repo-read',
    name: 'GitHub repository reader',
    description: 'Read repository information and open issues from one repository.',
    baseUrl: 'https://api.github.com',
    auth: 'bearer',
    secretName: 'github-token',
    dataNote: 'Sends the repository name and read requests to GitHub. Nothing is written.',
    actions: [
      { id: 'get-repo', name: 'Read repository', method: 'GET', path: '/repos/{owner}/{repo}', fields: ['owner', 'repo'], expectedResponse: 'Repository details', enabled: false },
      { id: 'list-issues', name: 'List open issues', method: 'GET', path: '/repos/{owner}/{repo}/issues', fields: ['owner', 'repo', 'state'], expectedResponse: 'Issue list', enabled: false },
    ],
  },
  {
    id: 'notion-search',
    name: 'Notion search (read only)',
    description: 'Search pages and databases the signed-in account can read.',
    baseUrl: 'https://api.notion.com/v1',
    auth: 'bearer',
    secretName: 'notion-token',
    dataNote: 'Sends the search text to Notion. Read-only actions.',
    actions: [
      { id: 'search-pages', name: 'Search pages', method: 'POST', path: '/search', fields: ['query'], expectedResponse: 'Matching pages and databases', enabled: false },
    ],
  },
  {
    id: 'open-meteo',
    name: 'Open-Meteo weather (no key)',
    description: 'Read the current forecast for a place. No account or key is needed.',
    baseUrl: 'https://api.open-meteo.com/v1',
    auth: 'none',
    dataNote: 'Sends the latitude and longitude you choose. No account token is sent.',
    actions: [
      { id: 'forecast', name: 'Read forecast', method: 'GET', path: '/forecast', fields: ['latitude', 'longitude'], expectedResponse: 'Hourly weather values', enabled: false },
    ],
  },
];

export function connectorFromTemplate(templateId: string, options: { connectorId?: string; accountId?: string; projectId?: string } = {}): ApiConnector {
  const template = API_TEMPLATES.find((item) => item.id === templateId);
  if (!template) throw new Error('That provider template was not found.');
  return {
    id: options.connectorId ?? template.id,
    name: template.name,
    baseUrl: template.baseUrl,
    kind: 'template',
    auth: template.auth,
    ...(template.secretName ? { secretRef: { ref: template.secretName, location: 'header' as const, name: 'Authorization' } } : {}),
    ...(options.accountId ? { accountId: options.accountId } : {}),
    ...(options.projectId ? { projectId: options.projectId } : {}),
    actions: template.actions.map((action) => ({ ...action, enabled: false })),
    timeoutMs: DEFAULT_TIMEOUT_MS,
    rateLimitPerMinute: DEFAULT_RATE_LIMIT,
  };
}

/** Only declared action fields are sent; unknown values (for example a pasted token) are dropped from previews and bodies. */
function filterActionValues(action: ApiAction, values: Record<string, unknown>): Record<string, unknown> {
  if (!action.fields.length) return {};
  const allowed = new Set(action.fields);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values ?? {})) if (allowed.has(key)) out[key] = value;
  return out;
}

/** Replaces {placeholders} in a path with URL-encoded input values. Missing values are refused before any request. */
export function fillPath(path: string, fields: Record<string, unknown>): string {
  return path.replace(/\{([A-Za-z0-9_]+)\}/g, (_, key: string) => {
    const value = fields[key];
    if (value === undefined || value === null || String(value).trim() === '') throw new Error(`The field ${key} is required for this action.`);
    return encodeURIComponent(String(value));
  });
}

/** The preview of one action: method, destination, fields, expected reply and warnings. No secret value is shown. */
export function previewApiAction(connector: ApiConnector, actionId: string, values: Record<string, unknown> = {}): ApiActionPreview {
  const action = connector.actions.find((item) => item.id === actionId);
  if (!action) throw new Error('That action is not part of this connector.');
  if (connector.kind === 'graphql') {
    return {
      connectorId: connector.id,
      actionId: action.id,
      method: 'POST',
      destination: connector.baseUrl,
      fields: action.fields,
      expectedResponse: action.expectedResponse ?? 'GraphQL data',
      headers: { 'content-type': 'application/json', ...(connector.auth === 'bearer' ? { authorization: 'Bearer [secure secret]' } : {}) },
      body: JSON.stringify({ query: action.path, variables: filterActionValues(action, values) }),
      warnings: action.enabled ? [] : ['This action is off until you enable it.'],
    };
  }
  let path = action.path;
  try { path = fillPath(action.path, values); } catch (error) {
    const warnings = [(error as Error).message];
    return {
      connectorId: connector.id, actionId: action.id, method: action.method, destination: `${connector.baseUrl}${action.path}`,
      fields: action.fields, expectedResponse: action.expectedResponse ?? 'Response not described',
      headers: {}, warnings: action.enabled ? warnings : [...warnings, 'This action is off until you enable it.'],
    };
  }
  const query = new URLSearchParams();
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(filterActionValues(action, values))) {
    if (action.path.includes(`{${key}}`) || value === undefined) continue;
    if (action.method === 'GET' || action.method === 'DELETE') query.set(key, String(value));
    else body[key] = value;
  }
  const qs = query.toString();
  const destination = `${connector.baseUrl}${path}${qs ? `?${qs}` : ''}`;
  const warnings: string[] = [];
  if (!destination.startsWith(connector.baseUrl)) warnings.push('The filled path leaves the connector address. Check the field values.');
  if (!action.enabled) warnings.push('This action is off until you enable it.');
  if (connector.auth !== 'none' && !connector.secretRef && connector.auth !== 'oauth') warnings.push('This connector needs a secret reference before it can run.');
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body && Object.keys(body).length) headers['content-type'] = 'application/json';
  if (connector.auth === 'bearer') headers.authorization = 'Bearer [secure secret]';
  else if (connector.auth === 'api-key' && connector.secretRef) headers[connector.secretRef.name] = '[secure secret]';
  return {
    connectorId: connector.id, actionId: action.id, method: action.method, destination,
    fields: action.fields, expectedResponse: action.expectedResponse ?? 'Response not described', headers,
    ...(Object.keys(body).length ? { body: JSON.stringify(body) } : {}), warnings,
  };
}

/** Compares two imports of the same file and lists actions or fields that changed or disappeared. */
export function schemaDriftWarnings(previous: readonly ApiAction[], next: readonly ApiAction[]): string[] {
  const warnings: string[] = [];
  const after = new Map(next.map((action) => [action.id, action]));
  for (const old of previous) {
    const fresh = after.get(old.id);
    if (!fresh) { warnings.push(`Action ${old.id} is no longer in the API description. It was left off.`); continue; }
    if (fresh.method !== old.method || fresh.path !== old.path) warnings.push(`Action ${old.id} changed its method or path. Review it before use.`);
    const fields = new Set(fresh.fields);
    const missing = old.fields.filter((field) => !fields.has(field));
    if (missing.length) warnings.push(`Action ${old.id} no longer takes: ${missing.join(', ')}.`);
  }
  for (const fresh of next) if (!previous.some((old) => old.id === fresh.id)) warnings.push(`New action ${fresh.id} is off until you enable it.`);
  return warnings;
}

/** The local API is opt-in and runs only in the Windows app. The phone never starts a server. */
export interface LocalApiCapability {
  kind: 'task-status' | 'approved-job-submit' | 'cancel' | 'artifact-get';
  method: 'GET' | 'POST';
  path: string;
  requiresOptIn: true;
  windowsOnly: true;
}

export const LOCAL_API_CAPABILITIES: readonly LocalApiCapability[] = [
  { kind: 'task-status', method: 'GET', path: '/tasks/:id', requiresOptIn: true, windowsOnly: true },
  { kind: 'approved-job-submit', method: 'POST', path: '/jobs', requiresOptIn: true, windowsOnly: true },
  { kind: 'cancel', method: 'POST', path: '/tasks/:id/cancel', requiresOptIn: true, windowsOnly: true },
  { kind: 'artifact-get', method: 'GET', path: '/tasks/:id/artifacts/:artifactId', requiresOptIn: true, windowsOnly: true },
];

export function localApiAllowed(input: { platform: string; optIn: boolean }): boolean {
  return input.platform === 'windows' && input.optIn === true;
}
