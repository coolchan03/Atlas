/** OpenAPI 3 / Swagger 2 JSON import into hub actions. Imported actions start disabled and never contain secrets. */

export const OPENAPI_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type OpenApiMethod = typeof OPENAPI_METHODS[number];
const PARAM_LOCATIONS = ['path', 'query', 'header', 'cookie'] as const;
type ParamLocation = typeof PARAM_LOCATIONS[number];

export interface OpenApiParameter {
  name: string;
  in: ParamLocation;
  required: boolean;
  type?: string;
  description?: string;
}

export interface OpenApiAction {
  id: string;
  name: string;
  method: OpenApiMethod;
  path: string;
  summary?: string;
  parameters: OpenApiParameter[];
  requestBodyFields: string[];
  /** Each object is one AND group; the list is OR between groups, as OpenAPI defines security. */
  security: Array<Record<string, string[]>>;
  requiresAuth: boolean;
  enabled: false;
}

export interface OpenApiImportResult {
  title: string;
  version: string;
  baseUrl: string;
  actions: OpenApiAction[];
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function httpUrl(value: unknown, label: string): string {
  const url = text(value);
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error(`${label} must start with https:// or http://.`);
  return url.replace(/\/+$/, '');
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 52) || 'action';
}

function resolveLocalRef(doc: Record<string, unknown>, value: unknown, depth = 0): unknown {
  if (depth > 5 || !isRecord(value) || typeof value.$ref !== 'string') return value;
  const ref = value.$ref;
  if (!ref.startsWith('#/')) throw new Error(`Only local OpenAPI references are supported (${ref.slice(0, 80)}).`);
  let current: unknown = doc;
  for (const rawPart of ref.slice(2).split('/')) {
    const part = rawPart.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!isRecord(current) || !(part in current)) throw new Error(`OpenAPI reference not found: ${ref.slice(0, 80)}`);
    current = current[part];
  }
  return resolveLocalRef(doc, current, depth + 1);
}

function baseUrlOf(doc: Record<string, unknown>, override?: string): string {
  if (override !== undefined) return httpUrl(override, 'baseUrl');
  const servers = Array.isArray(doc.servers) ? doc.servers : [];
  const first = isRecord(servers[0]) ? servers[0] : null;
  if (first?.url) {
    const raw = text(first.url);
    if (raw.startsWith('/')) {
      throw new Error('The OpenAPI server URL is relative. Pass the full server baseUrl explicitly.');
    }
    return httpUrl(raw, 'OpenAPI server URL');
  }
  const host = text(doc.host);
  if (host) {
    const schemes = Array.isArray(doc.schemes) ? doc.schemes.filter((s): s is string => typeof s === 'string') : [];
    const scheme = schemes.includes('https') ? 'https' : schemes[0] || 'https';
    const path = text(doc.basePath) || '';
    return httpUrl(`${scheme}://${host}${path}`, 'Swagger host');
  }
  throw new Error('The OpenAPI document has no server URL. Add a servers entry or pass baseUrl.');
}

function parseParameters(doc: Record<string, unknown>, raw: unknown): OpenApiParameter[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<string, OpenApiParameter>();
  for (const unresolved of raw) {
    const item = resolveLocalRef(doc, unresolved);
    if (!isRecord(item)) continue;
    const name = text(item.name);
    const location = text(item.in) as ParamLocation;
    if (!name || !PARAM_LOCATIONS.includes(location)) continue;
    const schema = isRecord(item.schema) ? item.schema : undefined;
    const type = text(schema?.type ?? item.type);
    const description = text(item.description).slice(0, 240);
    byKey.set(`${location}:${name}`, {
      name, in: location, required: location === 'path' || item.required === true,
      ...(type ? { type } : {}), ...(description ? { description } : {}),
    });
  }
  return [...byKey.values()].slice(0, 60);
}

function schemaProperties(doc: Record<string, unknown>, schema: unknown): string[] {
  const resolved = resolveLocalRef(doc, schema);
  if (!isRecord(resolved)) return [];
  const properties = resolved.properties;
  if (isRecord(properties)) return Object.keys(properties).slice(0, 60);
  const allOf = resolved.allOf;
  if (Array.isArray(allOf)) return Array.from(new Set(allOf.flatMap((part) => schemaProperties(doc, part)))).slice(0, 60);
  return [];
}

function requestFields(doc: Record<string, unknown>, op: Record<string, unknown>, params: OpenApiParameter[]): string[] {
  const fields = new Set<string>(params.filter((param) => param.in === 'query' || param.in === 'path').map((param) => param.name));
  const body = resolveLocalRef(doc, op.requestBody);
  if (isRecord(body) && isRecord(body.content)) {
    const content = body.content;
    const media = isRecord(content['application/json']) ? content['application/json'] : Object.values(content).find(isRecord);
    if (isRecord(media)) for (const key of schemaProperties(doc, media.schema)) fields.add(key);
  }
  if (Array.isArray(op.parameters)) {
    for (const unresolved of op.parameters) {
      const param = resolveLocalRef(doc, unresolved);
      if (isRecord(param) && text(param.in) === 'body') for (const key of schemaProperties(doc, param.schema)) fields.add(key);
    }
  }
  return [...fields].slice(0, 80);
}

function buildAction(doc: Record<string, unknown>, items: {
  method: OpenApiMethod; rawPath: string; pathItem: Record<string, unknown>; op: Record<string, unknown>; documentSecurity: unknown; id: string;
}): OpenApiAction {
  const { method, rawPath, pathItem, op, documentSecurity, id } = items;
  const combinedParams = [...(Array.isArray(pathItem.parameters) ? pathItem.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])];
  const parameters = parseParameters(doc, combinedParams);
  const security = parseSecurity(doc, op.security !== undefined ? op.security : documentSecurity);
  const requiresAuth = security.some((group) => Object.keys(group).length > 0);
  const summary = text(op.summary ?? op.operationId ?? `${method} ${rawPath}`).slice(0, 120);
  const description = text(op.description).slice(0, 300);
  return {
    id, name: summary, method, path: rawPath, ...(description ? { summary: description } : {}),
    parameters, requestBodyFields: requestFields(doc, op, parameters), security, requiresAuth, enabled: false,
  };
}

function parseSecurity(doc: Record<string, unknown>, raw: unknown): Array<Record<string, string[]>> {
  const resolved = resolveLocalRef(doc, raw);
  if (!Array.isArray(resolved)) return [];
  const out: Array<Record<string, string[]>> = [];
  for (const group of resolved) {
    if (!isRecord(group)) continue;
    const entry: Record<string, string[]> = {};
    for (const [scheme, scopes] of Object.entries(group)) {
      if (Array.isArray(scopes)) entry[scheme] = scopes.map((scope) => String(scope));
      else if (scopes === undefined) entry[scheme] = [];
    }
    if (Object.keys(entry).length > 0) out.push(entry);
  }
  return out;
}

/** Parses an OpenAPI 3 or Swagger 2 JSON document. Every imported action starts disabled. */
export function importOpenApiJson(input: string | Record<string, unknown>, options: { baseUrl?: string } = {}): OpenApiImportResult {
  let doc: Record<string, unknown>;
  if (typeof input === 'string') {
    let parsed: unknown;
    try { parsed = JSON.parse(input); } catch { throw new Error('That file is not valid JSON. Export the OpenAPI file as JSON and try again.'); }
    if (!isRecord(parsed)) throw new Error('The OpenAPI document must be a JSON object.');
    doc = parsed;
  } else if (isRecord(input)) doc = input;
  else throw new Error('The OpenAPI document must be a JSON object.');

  const openapiVersion = text(doc.openapi);
  const swaggerVersion = text(doc.swagger);
  if (!(openapiVersion.startsWith('3.') || swaggerVersion === '2.0')) throw new Error('That file is not an OpenAPI 3 or Swagger 2 document.');
  const version = openapiVersion || swaggerVersion;
  const baseUrl = baseUrlOf(doc, options.baseUrl);
  const info = isRecord(doc.info) ? doc.info : {};
  const title = text(info.title).slice(0, 100) || 'OpenAPI connector';
  const warnings: string[] = [];
  const actions: OpenApiAction[] = [];
  const seenIds = new Set<string>();
  const paths = isRecord(doc.paths) ? doc.paths : {};
  const documentSecurity = doc.security;

  for (const [rawPath, unresolvedPath] of Object.entries(paths)) {
    const pathItem = resolveLocalRef(doc, unresolvedPath);
    if (!isRecord(pathItem)) continue;
    for (const method of OPENAPI_METHODS) {
      const op = pathItem[method.toLowerCase()];
      if (!isRecord(op)) continue;
      let id = slug(`${method}-${rawPath.replace(/^\/+|\/+$/g, '').replace(/[{}]/g, '')}`);
      while (seenIds.has(id)) id = `${id}-2`;
      seenIds.add(id);
      actions.push(buildAction(doc, { method, rawPath, pathItem, op, documentSecurity, id }));
      if (actions.length >= 100) break;
    }
    if (actions.length >= 100) { warnings.push('Only the first 100 actions were kept.'); break; }
  }
  if (!actions.length) warnings.push('No actions were found in this file. Check that paths and methods are present.');
  return { title, version, baseUrl, actions, warnings };
}
