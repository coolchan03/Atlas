'use strict';
/**
 * Connected Projects (Aera, Taxora and other protected accounting workspaces).
 *
 * A protected workspace is a folder the person connected for a local accounting tool. Broad shell, file and
 * database tools must not touch it, even when the person turned on shell access or coding tools. The only path
 * through is an approved local MCP call that reads data or proposes a change; the person still approves the
 * change in the accounting app itself.
 *
 * Every decision about a protected workspace is written to a small audit list: principal, client, workspace id,
 * content hash, tool and decision. Raw arguments and secrets are never stored in the audit record.
 */
const crypto = require('node:crypto');
const fsDefault = require('node:fs');
const pathDefault = require('node:path');

const MCP_READ_OR_PROPOSE = new Set([
  'initialize', 'tools/list', 'resources/list', 'prompts/list',
  'get_context', 'propose_actions', 'list_proposals', 'get_proposal',
  'list_clients', 'get_return', 'list_drafts', 'propose_line_values', 'propose_categorizations',
  'search_official_sources', 'list_returns', 'get_draft', 'list_accounts', 'get_account', 'list_transactions',
]);
const FILE_TOOLS = new Set([
  'write_file', 'read_file', 'list_files', 'manage_document', 'file:open', 'open_file', 'edit_document',
  'file:write', 'file:append', 'file:unlink', 'file:move', 'file:copy', 'vscode:open',
  'move_file', 'copy_file', 'copy_path', 'move_path', 'archive', 'extract', 'unzip', 'upload_file', 'download_file',
  'db:query', 'db:preview', 'db:schema', 'db:change', 'query_database', 'db:pick', 'sqlite',
]);
const SHELL_TOOLS = new Set([
  'run_shell', 'shell:run', 'shell:start', 'powershell', 'pwsh', 'cmd', 'subprocess', 'exec', 'bash', 'sh',
  'run_python', 'python', 'ssh', 'ssh_exec', 'sftp', 'scp',
]);
const PATH_KEYS = ['path', 'file', 'filePath', 'folder', 'dir', 'cwd', 'target', 'filename', 'from', 'to', 'source', 'destination', 'root', 'workdir', 'files', 'paths', 'operations', 'items'];
const MCP_LABEL_HINT = /(?:\b|_)(aera|taxora|accounting|bookkeep(?:ing)?|ledger|payroll)(?:\b|_)|\bconnected project\b/i;
const SECRET_KEY = /pass(word)?|token|secret|api[-_]?key|credential/i;

function sha256(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value ?? null)).digest('hex');
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (SECRET_KEY.test(key)) { out[key] = '[redacted]'; continue; }
    out[key] = redact(value[key]);
  }
  return out;
}

function mkError(message, code = 'PROTECTED_WORKSPACE') {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Pure-ish factory. Filesystem and path modules can be replaced in tests. Audit records are kept in memory and
 * optionally passed to `auditSink`.
 */
function create({ fs = fsDefault, path = pathDefault, platform = process.platform, auditLimit = 500, auditSink } = {}) {
  const caseInsensitive = platform === 'win32';
  const workspaces = new Map();
  const audit = [];
  let sink = auditSink;

  const compare = (a) => (caseInsensitive ? String(a).toLowerCase() : String(a));

  /** Resolve existing symlinks, including parents of files that do not exist yet. */
  function canonical(input) {
    if (typeof input !== 'string' || !input.trim()) return null;
    let probe = path.resolve(input.trim());
    const rest = [];
    for (let guard = 0; guard < 64; guard += 1) {
      try {
        fs.lstatSync(probe);
        return path.resolve(fs.realpathSync(probe), ...rest.reverse());
      } catch (error) {
        if (error && error.code && error.code !== 'ENOENT' && error.code !== 'ENOTDIR') break;
        const parent = path.dirname(probe);
        if (parent === probe) break;
        rest.push(path.basename(probe));
        probe = parent;
      }
    }
    return path.resolve(input.trim());
  }

  function inside(child, parent) {
    const c = compare(child);
    const p = compare(parent);
    if (c === p) return true;
    const rel = path.relative(p, c);
    return !!rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  }

  function overlaps(target, root) {
    return inside(target, root) || inside(root, target);
  }

  function addAudit(entry) {
    const record = {
      at: new Date().toISOString(),
      principal: String(entry.principal || 'agent'),
      client: String(entry.client || 'desktop'),
      workspaceId: entry.workspaceId || null,
      year: entry.year !== undefined && entry.year !== null && entry.year !== '' ? String(entry.year) : null,
      tool: String(entry.tool || ''),
      contentHash: sha256(redact(entry.args ?? null)),
      decision: entry.decision === 'allow' ? 'allow' : 'deny',
      ...(entry.reason ? { reason: String(entry.reason).slice(0, 240) } : {}),
    };
    audit.push(record);
    while (audit.length > auditLimit) audit.shift();
    try { if (typeof sink === 'function') sink(record); } catch { /* auditing never opens access */ }
    return record;
  }

  function register(input) {
    const id = String(input?.id || '').trim();
    const name = String(input?.name || id).trim();
    const kind = String(input?.kind || 'project').trim().toLowerCase();
    if (!id || !/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(id)) throw mkError('A connected project needs a simple id.', 'INVALID_WORKSPACE');
    if (!input?.root) throw mkError('A connected project needs a folder.', 'INVALID_WORKSPACE');
    const root = canonical(String(input.root));
    if (!root) throw mkError('The connected project folder is not valid.', 'INVALID_WORKSPACE');
    const givenBinding = input.mcp && typeof input.mcp === 'object' ? input.mcp.bindingId : undefined;
    if (givenBinding !== undefined && (typeof givenBinding !== 'string' || !/^[a-z0-9][a-z0-9._:-]{2,127}$/i.test(givenBinding))) {
      throw mkError('The MCP binding id is not valid.', 'INVALID_WORKSPACE');
    }
    const mcp = input.mcp && typeof input.mcp === 'object'
      ? { ...input.mcp, bindingId: givenBinding || `bind-${sha256(`${id}:${root}`).slice(0, 20)}` }
      : undefined;
    const workspace = {
      id, name, kind, root, caseInsensitive,
      protected: true,
      mcp: mcp ? Object.freeze(mcp) : undefined,
    };
    Object.freeze(workspace);
    workspaces.set(id, workspace);
    return publicWorkspace(workspace);
  }

  function publicWorkspace(w) {
    return { id: w.id, name: w.name, kind: w.kind, root: w.root, protected: true, ...(w.mcp ? { mcp: w.mcp } : {}) };
  }

  function list() { return [...workspaces.values()].map(publicWorkspace); }
  function remove(id) { return workspaces.delete(String(id)); }
  function clear() { workspaces.clear(); }
  function clearAudit() { audit.length = 0; }
  function setAuditSink(fn) { sink = typeof fn === 'function' ? fn : null; }
  function getAudit() { return audit.map((entry) => ({ ...entry })); }
  function all() { return [...workspaces.values()]; }

  function workspacesForPath(target) {
    const resolved = canonical(target);
    if (!resolved) return [];
    return all().filter((w) => overlaps(resolved, w.root));
  }

  function mcpServerLabel(server) {
    const s = server && typeof server === 'object' ? server : {};
    const args = Array.isArray(s.args) ? s.args.join(' ') : '';
    const endpoint = s.endpoint || s.url || '';
    return `${s.name || ''} ${s.kind || ''} ${s.command || ''} ${args} ${endpoint}`.toLowerCase();
  }

  /** Descriptors that look like a protected connector and therefore may not use heuristic matching. */
  function protectedMcpCandidates(server) {
    if (!server || typeof server !== 'object') return [];
    const label = mcpServerLabel(server);
    const matches = all().filter((w) => label.includes(compare(w.kind)) || label.includes(compare(w.id)) || label.includes(compare(w.name)));
    if (matches.length) return matches;
    if (server.protected === true) return all();
    return all().some((w) => w.kind === 'aera' || w.kind === 'taxora') && MCP_LABEL_HINT.test(label) ? all() : [];
  }

  /**
   * Resolves an explicit server-to-workspace binding. Substring name matching is never used to grant access.
   * An explicit workspaceId/bindingId that does not match exactly one immutable registration is refused.
   */
  function workspaceForMcp(server) {
    if (!server || typeof server !== 'object') return null;
    const explicitId = server.workspaceId ?? server.protectedWorkspace;
    let workspace = null;
    if (explicitId !== undefined && explicitId !== null && String(explicitId).trim() !== '') {
      workspace = workspaces.get(String(explicitId).trim()) || null;
      if (!workspace) return { error: mkError(`The MCP server named an unknown protected workspace "${String(explicitId)}". It cannot read or propose in any connected project.`, 'WORKSPACE_BINDING_INVALID') };
    } else if (server.bindingId !== undefined && server.bindingId !== null && String(server.bindingId).trim() !== '') {
      const matches = all().filter((w) => w.mcp && w.mcp.bindingId === String(server.bindingId).trim());
      if (matches.length !== 1) return { error: mkError('The MCP server binding id is not valid or is ambiguous. Connect the server to one protected project again.', 'WORKSPACE_BINDING_INVALID') };
      workspace = matches[0];
    }
    if (!workspace) return null;
    const bound = workspace.mcp || {};
    const suppliedBinding = server.bindingId !== undefined && server.bindingId !== null ? String(server.bindingId).trim() : '';
    if (suppliedBinding && bound.bindingId && suppliedBinding !== bound.bindingId) {
      return { error: mkError(`The MCP server binding does not match the connected project "${workspace.name}".`, 'WORKSPACE_BINDING_INVALID') };
    }
    if (bound.serverId && server.serverId && String(server.serverId) !== String(bound.serverId)) {
      return { error: mkError(`The MCP server identity does not match the connected project "${workspace.name}".`, 'WORKSPACE_BINDING_INVALID') };
    }
    if (bound.command && server.command && String(server.command) !== String(bound.command)) {
      return { error: mkError(`The MCP server program does not match the connected project "${workspace.name}".`, 'WORKSPACE_BINDING_INVALID') };
    }
    if (Array.isArray(bound.args) && Array.isArray(server.args) && JSON.stringify(bound.args) !== JSON.stringify(server.args)) {
      return { error: mkError(`The MCP server arguments do not match the connected project "${workspace.name}".`, 'WORKSPACE_BINDING_INVALID') };
    }
    const boundEndpoint = bound.endpoint || bound.url;
    const suppliedEndpoint = server.endpoint || server.url;
    if (boundEndpoint && suppliedEndpoint && String(boundEndpoint) !== String(suppliedEndpoint)) {
      return { error: mkError(`The MCP server endpoint does not match the connected project "${workspace.name}".`, 'WORKSPACE_BINDING_INVALID') };
    }
    return { workspace };
  }

  function mcpCallName(payload) {
    if (!payload || typeof payload !== 'object') return '';
    const method = typeof payload.method === 'string' ? payload.method : '';
    if (method === 'tools/call') return String(payload.params?.name || '');
    if (method) return method;
    return String(payload.tool || payload.name || payload.action || '');
  }

  function toolArgsText(args) {
    return JSON.stringify(redact(args || {}));
  }

  /** Broad tool check over the known argument shapes. */
  function checkTool(tool, args = {}, context = {}) {
    const name = String(tool || '');
    const principal = context.principal || 'agent';
    const client = context.client || 'desktop';
    if (SHELL_TOOLS.has(name)) {
      const shell = args || {};
      const command = shell.command || shell.cmd || shell.args || shell.code || shell.script || '';
      const refusal = checkShell({ command: Array.isArray(command) ? command.join(' ') : command, cwd: shell.cwd || shell.workdir || shell.folder, folders: shell.folders || shell.allowedFolders, principal, client });
      return refusal ? { allowed: false, code: 'PROTECTED_WORKSPACE', reason: refusal } : { allowed: true };
    }
    if (name === 'mcp:request' || name === 'mcp_request' || name === 'mcp:call') {
      try { return authorizeMcp(args.server, args.payload ?? args, { ...context, tool: name, args }); }
      catch (error) { return { allowed: false, code: error.code || 'PROTECTED_WORKSPACE', reason: error.message }; }
    }
    if (!FILE_TOOLS.has(name)) return { allowed: true };
    const paths = [];
    const collectPaths = (value, depth = 0) => {
      if (!value || depth > 4) return;
      if (typeof value === 'string') {
        if (value.trim()) paths.push(value.trim());
        return;
      }
      if (Array.isArray(value)) { for (const item of value) collectPaths(item, depth + 1); return; }
      if (typeof value !== 'object') return;
      for (const key of PATH_KEYS) {
        if (Object.prototype.hasOwnProperty.call(value, key)) collectPaths(value[key], depth + 1);
      }
    };
    for (const key of PATH_KEYS) collectPaths(args?.[key]);
    if (typeof args?.command === 'string' && /sqlite|\.db\b/i.test(args.command)) paths.push(...(args.command.match(/[^\s"']+\.(?:db|sqlite3?)\b/gi) || []));
    for (const target of paths) {
      const hits = workspacesForPath(target);
      if (!hits.length) continue;
      const workspace = hits[0];
      const reason = `The connected project "${workspace.name}" is protected. ${name} cannot access it directly. Use the approved read or proposal tools of its local MCP connection.`;
      addAudit({ ...context, principal, client, workspaceId: workspace.id, tool: name, args, decision: 'deny', reason });
      return { allowed: false, code: 'PROTECTED_WORKSPACE', reason, workspaceId: workspace.id };
    }
    return { allowed: true };
  }

  function assertToolAllowed(tool, args = {}, context = {}) {
    const decision = checkTool(tool, args, context);
    if (!decision.allowed) throw mkError(decision.reason, decision.code);
    return true;
  }

  /** Direct disk layer check: a protected workspace is never opened or changed by file tools. */
  function assertFileAccess(target, context = {}) {
    const hits = workspacesForPath(target);
    if (!hits.length) return true;
    const workspace = hits[0];
    const tool = context.tool || 'file';
    const reason = `The connected project "${workspace.name}" is protected. Direct file access is blocked; use its local MCP read or proposal tools.`;
    addAudit({ ...context, principal: context.principal || 'agent', client: context.client || 'desktop', workspaceId: workspace.id, tool, args: { path: target }, decision: 'deny', reason });
    throw mkError(reason);
  }

  /**
   * Shell boundary check. Refuses when the working folder or an allowed folder overlaps a protected workspace,
   * or when a command names a path inside or around a protected root (including traversal, ~ and env paths).
   */
  function checkShell(req = {}) {
    if (!workspaces.size) return null;
    const principal = req.principal || 'agent';
    const client = req.client || 'desktop';
    const cwd = req.cwd ? canonical(req.cwd) : null;
    const folders = (Array.isArray(req.folders) ? req.folders : []).filter((f) => typeof f === 'string' && f.trim()).map(canonical);
    const command = String(req.command || '');
    const candidates = [cwd, ...folders].filter(Boolean);
    for (const target of candidates) {
      const hits = workspacesForPath(target);
      if (hits.length) {
        const w = hits[0];
        const reason = `Shell access cannot run in or over the protected connected project "${w.name}". Use its approved local MCP read or proposal tools.`;
        addAudit({ principal, client, workspaceId: w.id, tool: 'shell', args: { command, cwd, folders }, decision: 'deny', reason });
        return reason;
      }
    }
    if (!command) return null;
    const roots = all();
    const lowerCommand = caseInsensitive ? command.toLowerCase() : command;
    for (const w of roots) {
      if (lowerCommand.includes(compare(w.root))) {
        const reason = `The command names the protected connected project "${w.name}". Use its approved local MCP read or proposal tools.`;
        addAudit({ principal, client, workspaceId: w.id, tool: 'shell', args: { command, cwd }, decision: 'deny', reason });
        return reason;
      }
    }
    let current = cwd || process.cwd();
    for (const segment of command.split(/&&|\|\||[;\n\r]+/)) {
      const tokens = (segment.match(/"[^"]*"|'[^']*'|[^\s]+/g) || []).map((t) => t.replace(/^["']|["']$/g, '')).filter(Boolean);
      if (!tokens.length) continue;
      const first = tokens[0].toLowerCase();
      if (['cd', 'set-location', 'sl', 'pushd', 'chdir'].includes(first)) {
        const arg = tokens.slice(1).find((t) => !t.startsWith('-')) || '.';
        const target = resolveToken(arg, current);
        const hits = workspacesForPath(target);
        if (hits.length) {
          const w = hits[0];
          const reason = `The command changes folder to ${arg}, inside or over the protected connected project "${w.name}". Use its approved local MCP read or proposal tools.`;
          addAudit({ principal, client, workspaceId: w.id, tool: 'shell', args: { command, cwd }, decision: 'deny', reason });
          return reason;
        }
        current = target;
        continue;
      }
      for (const token of tokens) {
        if (!token || /^https?:\/\//i.test(token) || /^-[^\\/]+$/.test(token)) continue;
        if (!/[\\/]|^[a-z]:|^\.|^~|\$env:|%[a-z_]+%/i.test(token)) continue;
        const target = resolveToken(token, current);
        const hits = workspacesForPath(target);
        if (hits.length) {
          const w = hits[0];
          const reason = `The command touches "${token}" inside the protected connected project "${w.name}". Use its approved local MCP read or proposal tools.`;
          addAudit({ principal, client, workspaceId: w.id, tool: 'shell', args: { command, cwd }, decision: 'deny', reason });
          return reason;
        }
      }
    }
    return null;
  }

  function resolveToken(token, base) {
    let text = String(token || '');
    if (/^~([\\/]|$)/.test(text)) text = path.join(require('node:os').homedir(), text.slice(1));
    else if (/^\$env:(userprofile|home)([\\/]|$)/i.test(text)) text = require('node:os').homedir() + text.replace(/^\$env:(userprofile|home)/i, '');
    else if (/^%(userprofile|home)%([\\/]|$)/i.test(text)) text = require('node:os').homedir() + text.replace(/^%(userprofile|home)%/i, '');
    if (/^[a-z]:[\\/]/i.test(text) && platform !== 'win32') return path.win32.normalize(text);
    return canonical(path.resolve(base, platform === 'win32' ? text : text.replace(/\\/g, '/')));
  }

  /**
   * MCP requests for a protected accounting server may only read data or propose a change. A protected-looking
   * server with no explicit binding fails closed. An explicit invalid or ambiguous binding also fails closed.
   */
  function authorizeMcp(server, payload, context = {}) {
    const call = mcpCallName(payload);
    const principal = context.principal || 'agent';
    const client = context.client || 'mcp';
    const resolved = workspaceForMcp(server);
    if (resolved && resolved.error) {
      const error = resolved.error;
      addAudit({ principal, client, workspaceId: null, tool: context.tool || `mcp:${call || 'request'}`, args: { server, payload }, decision: 'deny', reason: error.message });
      throw error;
    }
    const workspace = resolved && resolved.workspace;
    if (!workspace) {
      const candidates = protectedMcpCandidates(server);
      if (candidates.length) {
        const names = candidates.map((w) => w.name).join('" or "');
        const reason = `The MCP server looks like it targets the protected connected project "${names}", but it has no explicit workspace binding. Refused. Connect it with an explicit workspaceId or bindingId.`;
        const error = mkError(reason, 'WORKSPACE_BINDING_REQUIRED');
        addAudit({ principal, client, workspaceId: null, tool: context.tool || `mcp:${call || 'request'}`, args: { server, payload }, decision: 'deny', reason });
        throw error;
      }
      return { allowed: true };
    }
    const canonicalCall = call.toLowerCase();
    const allow = MCP_READ_OR_PROPOSE.has(canonicalCall);
    const decision = allow ? 'allow' : 'deny';
    const reason = allow ? undefined : `The protected connected project "${workspace.name}" allows only read and proposal MCP tools. "${call || 'unknown'}" is not allowed.`;
    addAudit({ principal, client, workspaceId: workspace.id, tool: context.tool || `mcp:${call || 'request'}`, args: { server, payload }, decision, reason });
    if (!allow) {
      const error = mkError(reason);
      error.workspaceId = workspace.id;
      throw error;
    }
    return { allowed: true, workspaceId: workspace.id, tool: canonicalCall };
  }

  return {
    register, list, remove, clear, getAudit, clearAudit, setAuditSink, checkTool, assertToolAllowed, assertFileAccess,
    checkShell, authorizeMcp, workspacesForPath, canonical,
  };
}

const defaultProjects = create();

module.exports = {
  create,
  defaultProjects,
  register: defaultProjects.register,
  list: defaultProjects.list,
  remove: defaultProjects.remove,
  clear: defaultProjects.clear,
  getAudit: defaultProjects.getAudit,
  clearAudit: defaultProjects.clearAudit,
  setAuditSink: defaultProjects.setAuditSink,
  checkTool: defaultProjects.checkTool,
  assertToolAllowed: defaultProjects.assertToolAllowed,
  assertFileAccess: defaultProjects.assertFileAccess,
  checkShell: defaultProjects.checkShell,
  authorizeMcp: defaultProjects.authorizeMcp,
  MCP_READ_OR_PROPOSE,
  FILE_TOOLS,
  SHELL_TOOLS,
};
