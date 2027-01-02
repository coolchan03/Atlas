'use strict';
/**
 * Hard-deny policy for Windows operating-system components. This module is pure path analysis and runs in the
 * trusted host before any process starts or any file changes. It is used by the file system layer, the shell
 * preflight, PowerShell helper inputs, archive extraction and native dialogs.
 *
 * It rejects ambiguous spellings instead of guessing: device paths, UNC paths, alternate data streams, unresolved
 * environment variables and unresolved short names. Case, forward slashes, dot segments, trailing dots/spaces and
 * known short aliases are normalized before the protected check. On Windows, callers pass canonical real paths
 * (symlinks and junctions resolved through fs.realpathSync) so links cannot point into a protected area.
 */

const PROTECTED_TOP = new Set([
  'windows', 'system32', 'syswow64', 'winsxs', 'windowsapps', 'boot', 'recovery', 'efi',
  'system volume information', '$recycle.bin', 'config.msi', 'pagefile.sys', 'hiberfil.sys',
  'swapfile.sys', 'bootmgr', 'bootnxt', 'ntldr', 'windows.old',
]);

const PROTECTED_ANY_DEPTH = new Set(['system32', 'syswow64', 'winsxs', 'windowsapps']);
const PROTECTED_PROGRAM_COMBOS = new Set([
  'program files\\windowsapps', 'program files (x86)\\windowsapps',
  'program files\\windows defender', 'program files (x86)\\windows defender',
  'program files\\windows nt', 'program files\\windows mail', 'program files\\windows media player',
  'program files\\common files\\system', 'program files (x86)\\common files\\system',
  'program files\\internet explorer', 'program files (x86)\\internet explorer',
  'program data\\microsoft\\windows', 'programdata\\microsoft\\windows',
  'programdata\\microsoft\\crypto', 'programdata\\microsoft\\protect',
  'programdata\\microsoft\\device guard', 'programdata\\microsoft\\windows defender',
  'programdata\\microsoft\\passport', 'programdata\\microsoft\\ssh',
  'programdata\\microsoft\\system certificates', 'programdata\\microsoft\\dot3svc',
]);

const SHORT_ALIASES = new Map([
  ['progra~1', 'program files'], ['progra~2', 'program files (x86)'],
  ['progra~3', 'program files'], ['progra~4', 'program files (x86)'],
  ['windo~1', 'windows'], ['window~1', 'windows'], ['window~2', 'windows'], ['windo~2', 'windows'],
  ['syste~1', 'system32'], ['system~1', 'system32'],
  ['syswow~1', 'syswow64'], ['syswow~2', 'syswow64'],
  ['winsxs~1', 'winsxs'], ['winsxs~2', 'winsxs'],
  ['window~3', 'windowsapps'], ['window~4', 'windowsapps'],
]);

const ENV_REF = /%[A-Za-z_][A-Za-z0-9_()]*%|\$env:[A-Za-z_][A-Za-z0-9_]*|\$\{env:[^}]+\}/gi;

function defaultEnv(extra) {
  const base = {
    SystemRoot: 'C:\\Windows', windir: 'C:\\Windows', SystemDrive: 'C:',
    ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)',
    ProgramData: 'C:\\ProgramData', PUBLIC: 'C:\\Users\\Public', USERPROFILE: 'C:\\Users\\User',
  };
  for (const [key, value] of Object.entries(process.env)) if (!(key in base) && value) base[key] = value;
  return { ...base, ...(extra || {}) };
}

function expandEnv(input, env = {}) {
  const values = defaultEnv(env);
  const unknown = [];
  const text = String(input ?? '').replace(ENV_REF, (match) => {
    let name;
    if (match.startsWith('%')) name = match.slice(1, -1);
    else if (/^\$\{env:/i.test(match)) name = match.slice(6, -1);
    else name = match.slice(5);
    const key = Object.keys(values).find((k) => k.toLowerCase() === name.toLowerCase());
    if (!key || values[key] === undefined || values[key] === '') { unknown.push(match); return match; }
    return String(values[key]);
  });
  return { text, unknown };
}

function ambiguousReason(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return 'The path is empty.';
  if (raw.includes('\0')) return 'The path contains a null character.';
  if (/^\\\\[?.]\\/.test(raw) || /^\\Device\\/i.test(raw) || /^\\\\\.\\/.test(raw) || /^\/\/[?.]\//.test(raw)) {
    return 'Windows device paths are not allowed.';
  }
  if (/^[A-Za-z]:[^\\/]/.test(raw)) return 'Drive-relative Windows paths are ambiguous.';
  if (/^\\\\/.test(raw)) return 'UNC network paths are not allowed for this action.';
  const slash = raw.replace(/\//g, '\\');
  const driveMatch = /^([A-Za-z]:)(.*)$/.exec(slash);
  const afterDrive = driveMatch ? driveMatch[2] : slash;
  if ((driveMatch || raw.startsWith('\\')) && afterDrive.includes(':')) return 'Windows alternate data streams are not allowed.';
  return '';
}

function splitSegments(rest) {
  const parts = [];
  for (const raw of String(rest).split('\\')) {
    const seg = raw.replace(/[. ]+$/g, '').trim();
    if (!seg || seg === '.') continue;
    if (seg === '..') { parts.pop(); continue; }
    parts.push(seg);
  }
  return parts;
}

function normalizeSegment(seg) {
  const lower = seg.toLowerCase();
  return SHORT_ALIASES.get(lower) || lower;
}

function protectedCombo(segments) {
  if (!segments.length) return '';
  const first = segments[0];
  if (segments.some((seg) => PROTECTED_ANY_DEPTH.has(seg))) {
    return segments.find((seg) => PROTECTED_ANY_DEPTH.has(seg)) || 'system folder';
  }
  if (PROTECTED_TOP.has(first)) return first;
  const two = segments.slice(0, 2).join('\\');
  if (PROTECTED_PROGRAM_COMBOS.has(two)) return two;
  const three = segments.slice(0, 3).join('\\');
  if (segments[0] === 'users' && segments.length >= 5) {
    const rest = segments.slice(2).join('\\');
    if (/appdata\\(?:local|roaming)\\microsoft\\(?:windows\\systemcertificates|crypto|protect|credentials|system certificates)/.test(rest)) {
      return 'user security certificate store';
    }
  }
  if (PROTECTED_PROGRAM_COMBOS.has(three)) return three;
  if (segments[0] === 'program files' || segments[0] === 'program files (x86)') {
    if (segments[1] && segments[1].startsWith('windows')) return segments.slice(0, 2).join('\\');
  }
  return '';
}

/**
 * Returns a plain reason when the path is a protected Windows area or cannot be checked safely; otherwise null.
 * Pure string check apart from environment lookup. Pass `env` in tests for stable results.
 */
function protectedReason(input, options = {}) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return null;
  const { text, unknown } = expandEnv(raw, options.env);
  if (unknown.length) return `That path uses an environment variable that cannot be resolved safely (${unknown[0]}).`;
  const ambiguous = ambiguousReason(text);
  if (ambiguous) return `That path is not allowed: ${ambiguous}`;
  let slash = text.replace(/\//g, '\\');
  const drive = /^[A-Za-z]:/.exec(slash);
  const rootRelative = !drive && slash.startsWith('\\');
  if (!drive && !rootRelative && !slash.includes('\\')) {
    // A plain name (for example a command word or file name) is not a path.
    return null;
  }
  if (drive) slash = slash.slice(2);
  if (slash.startsWith('\\')) slash = slash.slice(1);
  const segments = splitSegments(slash).map(normalizeSegment);
  if (segments.some((seg) => /~\d+$/.test(seg) || /~\d+\./.test(seg))) {
    return 'That path contains a short-name path that cannot be checked safely. Use the full folder name.';
  }
  const combo = protectedCombo(segments);
  if (combo) {
    const label = /^[a-z]+$/.test(combo) && PROTECTED_ANY_DEPTH.has(combo) ? combo.toUpperCase() : combo;
    return `That path is a protected Windows system area (${label}). Atlantis never deletes, changes or takes ownership of Windows system components.`;
  }
  return null;
}

function assertNotProtected(input, options = {}) {
  const reason = protectedReason(input, options);
  if (reason) {
    const error = new Error(reason);
    error.code = 'EACCES';
    error.protectedPath = true;
    throw error;
  }
  return true;
}

/** Scans a PowerShell helper input object for protected or ambiguous paths before a process starts. */
function findProtectedInValue(value, options = {}, depth = 0, seen = new Set()) {
  if (depth > 8 || value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const reason = protectedReason(value, options);
    return reason;
  }
  if (typeof value !== 'object' || seen.has(value)) return null;
  seen.add(value);
  const items = Array.isArray(value) ? value : Object.values(value);
  for (const item of items) {
    const reason = findProtectedInValue(item, options, depth + 1, seen);
    if (reason) return reason;
  }
  return null;
}

/**
 * Checks a shell/PowerShell command string for protected Windows paths before the process starts.
 * Looks at drive paths, env-expanded paths, namespace/device paths and root/relative reserved paths.
 */
function commandMentionsProtected(command, options = {}) {
  const raw = String(command || '');
  if (!raw.trim()) return null;
  const candidates = new Set();
  const add = (value) => {
    const token = String(value || '').trim().replace(/^[\s"'`(,=]+|[\s"'`),;|&<>]+$/g, '').replace(/^[0-9]*>+/, '');
    if (token) candidates.add(token);
  };
  const drivePath = /(?:\\\\[?.]\\[A-Za-z]:[\\/]|[A-Za-z]:[\\/])[^"'`|&;<>()\r\n]*/g;
  for (const match of raw.match(drivePath) || []) {
    // One match can run across an unquoted argument boundary; split before the next path/argument.
    for (const part of match.split(/\s+(?=[A-Za-z]:[\\/]|\\\\|[%$])/)) add(part);
  }
  const envPath = /(?:%[A-Za-z_][A-Za-z0-9_()]*%|\$env:[A-Za-z_][A-Za-z0-9_]*)(?:[\\/][^"'`|&;<>()\r\n]*)?/gi;
  for (const match of raw.match(envPath) || []) add(match);
  const slashToken = /[^\s"'`|&;<>()]+[\\/][^\s"'`|&;<>()]*/g;
  for (const match of raw.match(slashToken) || []) add(match);
  const namespacePath = /(?:\\\\[?.]\\|\\Device\\)[^\s"'`|&;<>()]*/gi;
  for (const match of raw.match(namespacePath) || []) add(match);
  for (const candidate of candidates) {
    if (/^https?:\/\//i.test(candidate)) continue;
    const { text, unknown } = expandEnv(candidate, options.env);
    if (unknown.length && /[\\/]/.test(candidate)) {
      return `The command uses ${unknown[0]}, which cannot be resolved safely. Use a full plain path.`;
    }
    const reason = protectedReason(text.replace(/^[0-9]*>+/, ''), options);
    if (reason) return `The command mentions a protected Windows area: ${reason}`;
  }
  return null;
}

module.exports = {
  protectedReason, assertNotProtected, commandMentionsProtected, findProtectedInValue, expandEnv,
  PROTECTED_TOP, PROTECTED_ANY_DEPTH,
};
