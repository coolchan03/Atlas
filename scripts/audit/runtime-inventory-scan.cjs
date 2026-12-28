'use strict';
/** Static scanners moved out of runtime-inventory.cjs to keep each audit file under the lint size limit. */
const fs = require('node:fs');
const path = require('node:path');

const ACTION_PROPS = /^(onPress|onLongPress|onPressIn|onPressOut|onChangeText|onValueChange|onEndEditing|onSubmitEditing|onKeyPress|onSwipe|onDragEnd|onFocus|onBlur)$/;
const PAN_PROPS = /^(onPanResponderMove|onPanResponderRelease|onPanResponderGrant|onMoveShouldSetPanResponder|onStartShouldSetPanResponder|onResponderMove|onResponderRelease)$/;


function walk(dir, test, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name === '.git') continue;
      walk(full, test, out);
    } else if (test(full)) out.push(full);
  }
  return out;
}

function readText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_error) { return ''; }
}

/** Returns the text of the opening JSX tag that starts at `start` (quote and brace aware). */
function readOpeningTag(source, start) {
  let depth = 0;
  let quote = '';
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote && source[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === '>' && depth === 0) return source.slice(start, i + 1);
  }
  return source.slice(start, start + 800);
}

function attrValue(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*[\`'"]([^\`'"]*)[\`'"]\\s*\\})`));
  return m ? (m[1] || m[2] || m[3] || '').replace(/\s+/g, ' ').trim() : '';
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

function snippet(value, max = 120) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function columnOf(source, index) {
  return index - (source.lastIndexOf('\n', index - 1) + 1) + 1;
}

/** Returns the index of the brace that closes the block opened at `openIndex`, ignoring quoted text. */
function findClosingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let j = openIndex; j < source.length; j += 1) {
    const ch = source[j];
    if (quote) { if (ch === '\\') { j += 1; continue; } if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') { depth -= 1; if (depth === 0) return j; }
  }
  return -1;
}

/** Reads a full handler expression from `start`, with balanced braces and quotes, so empty-block checks stay accurate. */
function readExpression(source, start) {
  let i = start;
  while (i < source.length && /\s/.test(source[i])) i += 1;
  if (source[i] === '{') {
    const innerStart = i + 1;
    const close = findClosingBrace(source, i);
    return snippet(source.slice(innerStart, close < 0 ? innerStart + 220 : close), 220);
  }
  const arrow = source.slice(i, i + 160).match(/^(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*/);
  if (arrow) {
    const bodyStart = i + arrow[0].length;
    if (source[bodyStart] === '{') {
      const close = findClosingBrace(source, bodyStart);
      return close < 0 ? snippet(source.slice(i, bodyStart + 220), 220) : snippet(source.slice(i, close + 1), 220);
    }
    const lineEnd = source.indexOf('\n', bodyStart);
    return snippet(source.slice(i, lineEnd < 0 ? source.length : lineEnd).replace(/,\s*$/, ''), 220);
  }
  const lineEnd = source.indexOf('\n', i);
  return snippet(source.slice(i, lineEnd < 0 ? source.length : lineEnd).replace(/,\s*$/, ''), 220);
}

/** Brace depth at an index, ignoring quoted strings. Used to keep an outer element's props from claiming nested JSX handlers. */
function braceDepthAt(source, index) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < index && i < source.length; i += 1) {
    const ch = source[i];
    if (quote) { if (ch === '\\') { i += 1; continue; } if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
  }
  return depth;
}

/** Extracts every JSX action handler (press, change, submit, swipe, drag, focus, blur). */
function extractJsxActions(source, file) {
  const actions = [];
  const tagPattern = /<[A-Z][A-Za-z0-9_.]*\b/g;
  let match;
  while ((match = tagPattern.exec(source))) {
    const attrs = readOpeningTag(source, match.index);
    const tagName = (attrs.match(/^<([A-Za-z0-9_.]+)/) || [])[1] || 'Component';
    const testId = attrValue(attrs, 'testID') || attrValue(attrs, 'testId') || '';
    const label = attrValue(attrs, 'accessibilityLabel') || attrValue(attrs, 'title') || attrValue(attrs, 'placeholder') || testId || tagName;
    const tagLine = lineOf(source, match.index);
    const propPattern = /\b(on[A-Z][A-Za-z0-9]*)\s*=\s*/g;
    let prop;
    while ((prop = propPattern.exec(attrs))) {
      if (!ACTION_PROPS.test(prop[1])) continue;
      if (braceDepthAt(attrs, prop.index) > 0) continue;
      const handler = readExpression(attrs, prop.index + prop[0].length);
      const offset = match.index + prop.index;
      const line = lineOf(source, offset);
      actions.push({
        id: `jsx:${file}:${line}:${columnOf(source, offset)}:${prop[1]}`,
        file, line, kind: 'jsx', prop: prop[1], handler: handler || '(inline)',
        label, target: tagName, intent: label, tags: [tagName], testId, tagLine,
      });
    }
  }
  return actions;
}

/** Extracts PanResponder / responder handlers written as object properties. */
function extractPanActions(source, file) {
  const actions = [];
  const panPattern = /\b(on[A-Za-z0-9]+)\s*:\s*/g;
  let match;
  while ((match = panPattern.exec(source))) {
    if (!PAN_PROPS.test(match[1])) continue;
    const line = lineOf(source, match.index);
    actions.push({
      id: `pan:${file}:${line}:${columnOf(source, match.index)}:${match[1]}`,
      file, line, kind: 'gesture', prop: match[1], handler: readExpression(source, match.index + match[0].length) || '(inline)',
      label: 'Gesture area', target: 'View', intent: 'Swipe or drag gesture', tags: ['PanResponder'],
    });
  }
  return actions;
}

/** Maps each source file to the first route that mounts it (shared components get route "shared"). */
function routeIndex(routes) {
  const byFile = new Map();
  for (const route of routes) {
    if (route.file && !byFile.has(route.file)) byFile.set(route.file, route);
  }
  return byFile;
}

function extractActions(root, routes) {
  const files = walk(path.join(root, 'src'), (file) => /\.(tsx|jsx)$/.test(file) && !/\.(test|spec)\./.test(file)).sort();
  const byFile = routeIndex(routes);
  const all = [];
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const source = readText(file);
    const route = byFile.get(rel);
    const found = [...extractJsxActions(source, rel), ...extractPanActions(source, rel)];
    for (const item of found) {
      all.push(Object.assign({}, item, {
        route: route ? route.name : 'shared',
        routeFile: route ? rel : null,
        expectedResult: 'UNVERIFIED', actualResult: 'UNVERIFIED', errorResult: 'UNVERIFIED', cancellation: 'UNVERIFIED',
        persistence: 'UNVERIFIED', repeatTest: 'UNVERIFIED', evidence: 'NONE', windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED',
        q1: 'UNVERIFIED', q2: 'UNVERIFIED', q3: 'UNVERIFIED',
      }));
    }
  }
  return all;
}

function declaredScreens(root) {
  const source = readText(path.join(root, 'src/platform/screenManifest.ts'));
  const coreBlock = (source.match(/CORE_SCREENS[^=]*=\s*\[([\s\S]*?)\];/) || [])[1] || '';
  const specialBlock = (source.match(/SPECIAL[^=]*=\s*\{([\s\S]*?)\n\};/) || [])[1] || '';
  const core = [...coreBlock.matchAll(/['"]([A-Za-z0-9_]+)['"]/g)].map((m) => m[1]);
  const special = [...specialBlock.matchAll(/^\s{2}([A-Za-z0-9_]+)\s*:\s*\{/gm)].map((m) => m[1]);
  return { core, special, all: [...new Set([...core, ...special])] };
}

function registryBlock(root) {
  const source = readText(path.join(root, 'src/services/tools/registry.ts'));
  const start = source.indexOf('export const AVAILABLE_TOOLS');
  if (start < 0) return '';
  const end = source.indexOf('\n];', start);
  return end > start ? source.slice(start, end) : source.slice(start);
}

function toolIds(root) {
  const ids = new Set();
  const files = walk(path.join(root, 'src'), (file) => /\.(ts|tsx)$/.test(file) && !/\.(test|spec)\./.test(file));
  for (const file of files) {
    const source = readText(file);
    for (const m of source.matchAll(/\bid:\s*['"]([a-z][a-z0-9_]*)['"]\s*,\s*name:\s*['"][a-z0-9_]+['"](?:\s*,\s*(?:displayName:|hidden:))/g)) ids.add(m[1]);
  }
  // Fallback for a repository with a single registry file only.
  if (!ids.size) for (const m of registryBlock(root).matchAll(/\bid:\s*['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  return [...ids].sort();
}

function resolveImportFile(fromFile, spec) {
  if (!spec.startsWith('.')) return '';
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return '';
}

/** Reads tool ids declared as specs in a module and in the *_SPECS modules it imports. */
function specIdsFromModule(file, seen = new Set()) {
  if (!file || seen.has(file)) return [];
  seen.add(file);
  const source = readText(file);
  const ids = [...source.matchAll(/\bid:\s*['"]([a-z][a-z0-9_]*)['"]\s*,\s*name:\s*['"][a-z0-9_]+['"]/g)].map((m) => m[1]);
  for (const m of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const specNames = m[1].split(',').map((part) => part.trim().split(/\s+as\s+/)[0].trim()).filter((name) => /_SPECS$/.test(name));
    if (!specNames.length) continue;
    const target = resolveImportFile(file, m[2]);
    if (target) ids.push(...specIdsFromModule(target, seen));
  }
  return ids;
}

/** Resolves an imported *_TOOL_IDS or *_TOOL_NAMES set to the ids its dispatch branch answers. */
function importedHandlerIds(root, handlersFile, source) {
  const ids = [];
  const imports = new Map();
  for (const m of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const target = resolveImportFile(handlersFile, m[2]);
    if (!target) continue;
    for (const part of m[1].split(',')) {
      const [original, alias] = part.trim().split(/\s+as\s+/).map((s) => s.trim());
      if (original) imports.set(alias || original, { name: original, target });
    }
  }
  for (const m of source.matchAll(/\b([A-Z][A-Z0-9_]*(?:_TOOL_IDS|_TOOL_NAMES))\.has\(\s*call\.name\s*\)/g)) {
    const entry = imports.get(m[1]);
    if (!entry) continue;
    const moduleSource = readText(entry.target);
    const decl = moduleSource.match(new RegExp(`(?:export\\s+)?const\\s+${entry.name}[^=]*=\\s*new\\s+Set\\s*\\(([\\s\\S]*?)\\)\\s*;`));
    if (!decl) continue;
    const literalBlock = decl[1].trim().startsWith('[') ? decl[1] : '';
    if (literalBlock) {
      for (const id of literalBlock.matchAll(/['"]([a-z][a-z0-9_]*)['"]/g)) ids.push(id[1]);
    } else {
      ids.push(...specIdsFromModule(entry.target));
    }
  }
  return ids;
}

function toolHandlerIds(root) {
  const handlersFile = path.join(root, 'src/services/tools/handlers.ts');
  const source = readText(handlersFile);
  const ids = new Set([...source.matchAll(/case\s+['"]([a-z0-9_]+)['"]\s*:/g)].map((m) => m[1]));
  for (const m of source.matchAll(/call\.name\s*===\s*['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  for (const m of source.matchAll(/call\.name\.startsWith\(\s*['"]([a-z0-9_]+)['"]\s*\)/g)) {
    for (const id of toolIds(root)) if (id.startsWith(m[1])) ids.add(id);
  }
  for (const id of importedHandlerIds(root, handlersFile, source)) ids.add(id);
  return [...ids].sort();
}

/** Reads declared tool requirements. Missing ids are returned by the caller as fail-open gaps. */
function declaredTools(root) {
  const ids = new Set();
  const manifestSource = readText(path.join(root, 'src/platform/toolManifest.ts'));
  const groupsBlock = (manifestSource.match(/const GROUPS[\s\S]*?=\s*\[([\s\S]*?)\n\];/) || [])[1] || '';
  for (const m of groupsBlock.matchAll(/\[\[([\s\S]*?)\]\s*,\s*entry\(/g)) {
    for (const id of m[1].matchAll(/['"]([a-z][a-z0-9_]*)['"]/g)) ids.add(id[1]);
  }
  // Fallback for a single-table toolAvailability.ts with operations/requirement fields.
  const source = readText(path.join(root, 'src/platform/toolAvailability.ts'));
  for (const m of source.matchAll(/^\s{2,6}([a-z0-9_]+)\s*:\s*\{[^}\n]*(?:operations|requirement|kind|dependency)[^}\n]*\}/gm)) ids.add(m[1]);
  for (const m of source.matchAll(/\b(?:registerToolRequirement|declareTool|toolRequirement)\(\s*['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  return [...ids].sort();
}

function parsePacks(root) {
  const dir = path.join(root, 'src/skills/packs');
  if (!fs.existsSync(dir)) return { packCount: 0, skillCount: 0, scriptSkills: 0, packs: [] };
  const packs = [];
  const skills = [];
  let skillCount = 0;
  let scriptSkills = 0;
  for (const name of fs.readdirSync(dir).filter((item) => item.endsWith('.json') && item !== 'easel-shared.json').sort()) {
    let raw;
    try { raw = JSON.parse(readText(path.join(dir, name))); } catch (_error) { raw = []; }
    if (!Array.isArray(raw)) continue;
    let withScripts = 0;
    for (const skill of raw) {
      const body = String(skill && skill.body || '');
      const hasScript = /\bscripts\/[\w./-]+\.(?:py|sh|js|mjs|cjs|ts|rb|pl|ps1|bat|cmd)\b/i.test(body);
      if (hasScript) { withScripts += 1; scriptSkills += 1; }
      const skillName = String(skill && (skill.name || skill.id) || '').trim() || `skill-${skills.length + 1}`;
      skills.push({
        file: name, name: skillName, hasScript, hasBody: body.trim().length > 0,
        description: String(skill && skill.description || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      });
    }
    skillCount += raw.length;
    packs.push({ file: name, count: raw.length, withReferencedScripts: withScripts });
  }
  return { packCount: packs.length, skillCount, scriptSkills, packs, skills };
}

function skillInventory(root) {
  const librarySource = readText(path.join(root, 'src/skills/library.ts'));
  const builtin = [...new Set([...librarySource.matchAll(/\bskill\(\s*['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]))].sort();
  return { builtin, builtinCount: builtin.length, packs: parsePacks(root) };
}

function desktopIpc(root) {
  const handlers = new Set();
  const exposed = new Set();
  const files = walk(path.join(root, 'desktop'), (file) => /\.(cjs|js)$/.test(file) && !/test/.test(file));
  for (const file of files) {
    const source = readText(file);
    if (file.endsWith('extras.cjs')) {
      const blockStart = source.indexOf('const handlers = {');
      if (blockStart >= 0) {
        const end = source.indexOf('\n  };', blockStart);
        const block = end > blockStart ? source.slice(blockStart, end) : source.slice(blockStart);
        for (const m of block.matchAll(/^\s{4}['"]([a-z0-9:_-]+)['"]\s*:/gmi)) handlers.add(m[1]);
      }
    }
    for (const m of source.matchAll(/ipcMain\.handle\(\s*['"]([a-z0-9:_-]+)['"]/gi)) handlers.add(m[1]);
    for (const m of source.matchAll(/\binv\(\s*['"`]([a-z0-9:_-]+)['"`]/gi)) exposed.add(m[1]);
    for (const m of source.matchAll(/ipcRenderer\.(?:invoke|send|sendSync)\(\s*['"]([a-z0-9:_-]+)['"]/gi)) exposed.add(m[1]);
  }
  return { handlers: [...handlers].sort(), exposed: [...exposed].sort() };
}

function keyboardShortcuts(root) {
  const source = readText(path.join(root, 'src/navigation/keyboardShortcuts.ts'));
  const block = (source.match(/export const SHORTCUTS[^=]*=\s*\{([\s\S]*?)\};/) || [])[1] || '';
  return [...block.matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([A-Za-z0-9_]+)['"]/g)].map((m) => ({ combo: m[1], action: m[2] }));
}

/** The folder that owns a source file, for the responsible-module column. */
function moduleOf(file) {
  if (!file) return 'UNVERIFIED';
  const parts = String(file).split('/');
  if (parts[0] === 'src' && parts.length > 2) {
    if (['screens', 'components', 'navigation'].includes(parts[1])) return parts.slice(0, Math.min(3, parts.length - 1)).join('/');
    return parts.slice(0, 2).join('/');
  }
  return parts.length > 1 ? parts.slice(0, -1).join('/') : parts[0];
}

/** Static handler check. It finds empty/TODO handlers; it cannot prove the handler works at runtime. */
function actionImplementation(handler) {
  const text = String(handler || '').replace(/\s+/g, ' ').trim();
  if (!text || text === '(inline)') return 'missing';
  const compact = text.replace(/\s+/g, '');
  if (/^\([^)]*\)=>\{$/.test(compact) || /^\([^)]*\)=>\{\}$/.test(compact)) return 'missing';
  if (/^\([^)]*\)=>(undefined|null)$/.test(compact) || /^(undefined|null)$/.test(compact)) return 'missing';
  if (/\b(TODO|FIXME|not implemented|unimplemented)\b/i.test(text) || /throw new Error\(['"`](not implemented|todo)/i.test(text)) return 'missing';
  if (/\bplaceholder\b|\bno-?op\b/i.test(text)) return 'partial';
  return 'implemented';
}

function routeImplementation(route) {
  return route.mapping === 'resolved' ? 'implemented' : 'missing';
}

/** Built-in agent defaults from the store, the same list the Agents screen uses. */
function agentDefaults(root) {
  const source = readText(path.join(root, 'src/stores/agentStore.ts'));
  const start = source.indexOf('export const DEFAULT_AGENTS');
  if (start < 0) return [];
  const end = source.indexOf('\n];', start);
  const block = end > start ? source.slice(start, end) : source.slice(start);
  const out = [];
  for (const match of block.matchAll(/\n\s{4}id:\s*'([^']+)',\n([\s\S]{0,240}?)\n\s{4}name:\s*'([^']+)'/g)) {
    out.push({
      id: match[1], name: match[3], hidden: /hidden:\s*true/.test(match[2]),
      kind: /kind:\s*'pal'/.test(match[2]) ? 'pal' : 'agent', implementation: 'implemented',
      file: 'src/stores/agentStore.ts',
    });
  }
  return out;
}

/** Widgets the app ships: the workspace widget host and the Home screen widget actions. */
function widgetInventory(root) {
  const widgets = [];
  const dir = path.join(root, 'src/widgets/host/builtin');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => /\.(ts|tsx)$/.test(name) && name !== 'index.ts').sort() : [];
  for (const name of files) {
    const file = `src/widgets/host/builtin/${name}`;
    const source = readText(path.join(root, file));
    for (const match of source.matchAll(/export const ([A-Z0-9_]+_WIDGET)[\s\S]{0,160}?\{\s*\n\s*id:\s*'([^']+)',\s*\n\s*title:\s*'([^']+)'/g)) {
      widgets.push({
        id: match[2], name: match[3], kind: 'host-widget', file,
        implementation: /component:\s*[A-Z]/.test(source) ? 'implemented' : 'missing',
      });
    }
  }
  const homeSource = readText(path.join(root, 'src/screens/HomeScreen/homeShortcutStore.ts'));
  const union = (homeSource.match(/export type HomeWidgetAction\s*=\s*([\s\S]*?);/) || [])[1] || '';
  for (const match of union.matchAll(/'([a-z0-9-]+)'/g)) {
    widgets.push({
      id: match[1], name: `Home widget: ${match[1]}`, kind: 'home-widget-action',
      file: 'src/screens/HomeScreen/homeShortcutStore.ts', implementation: 'implemented',
    });
  }
  return widgets;
}

/** Windows application menus, main-tab long-press actions and context-menu items. */
function menuInventory(root) {
  const menu = [];
  const appMenuPath = path.join(root, 'desktop/lib/applicationMenu.cjs');
  if (fs.existsSync(appMenuPath)) {
    const source = readText(appMenuPath);
    let top = 'Application';
    for (const line of source.split('\n')) {
      const topMatch = line.match(/^ {6}label:\s*'([^']+)',\s*$/);
      if (topMatch) { top = topMatch[1]; continue; }
      const itemMatch = line.match(/\bitem\('([^']+)',\s*'([A-Za-z0-9_]+)'/);
      if (itemMatch) {
        menu.push({
          id: `desktop-menu:${top}:${itemMatch[1]}`, menu: top, label: itemMatch[1], action: itemMatch[2],
          file: 'desktop/lib/applicationMenu.cjs', platformRestrictions: 'Windows desktop only',
          entryPoint: `Windows menu > ${top} > ${itemMatch[1]}`,
        });
        continue;
      }
      const inlineMatch = line.match(/^ {8}\{ label: '([^']+)', (?:click|role):/);
      if (inlineMatch) {
        menu.push({
          id: `desktop-menu:${top}:${inlineMatch[1]}`, menu: top, label: inlineMatch[1], action: 'inline click or role',
          file: 'desktop/lib/applicationMenu.cjs', platformRestrictions: 'Windows desktop only',
          entryPoint: `Windows menu > ${top} > ${inlineMatch[1]}`,
        });
      }
    }
  }
  const navSource = readText(path.join(root, 'src/utils/navBar.ts'));
  const longPress = (navSource.match(/export const TAB_LONG_PRESS[^=]*=\s*\{([\s\S]*?)\n\};/) || [])[1] || '';
  for (const match of longPress.matchAll(/(\w+):\s*\{\s*label:\s*'([^']+)'(?:,[^}]*?(?:screen|link):\s*'([^']+)')?/g)) {
    menu.push({
      id: `tab-long-press:${match[1]}`, menu: 'Main tab long press', label: match[2], action: match[3] || match[2],
      file: 'src/utils/navBar.ts', platformRestrictions: 'UNVERIFIED', entryPoint: `Main tab ${match[1]} · long press`,
    });
  }
  const files = walk(path.join(root, 'src'), (file) => /\.(ts|tsx)$/.test(file) && !/\.(test|spec)\./.test(file));
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const source = readText(file);
    for (const match of source.matchAll(/\{[^{}\n]*\blabel:\s*(['"])([^'"]+)\1[^{}\n]*\bonPress\s*:/g)) {
      menu.push({
        id: `context-menu:${rel}:${lineOf(source, match.index)}:${match[2]}`, menu: 'Context menu',
        label: match[2], action: 'onPress inline', file: rel, line: lineOf(source, match.index),
        platformRestrictions: 'UNVERIFIED', entryPoint: `Context menu · ${match[2]}`,
      });
    }
  }
  return menu;
}

/** Routes no file outside the navigator and route types names. A flag for review, not proof of reachability. */
function unreachableRoutes(root, routes) {
  const files = walk(path.join(root, 'src'), (file) => /\.(ts|tsx|js|jsx)$/.test(file) && !/\.(test|spec)\./.test(file));
  const texts = files.map((file) => ({ rel: path.relative(root, file).replace(/\\/g, '/'), text: readText(file) }));
  const skip = new Set(['src/navigation/AppNavigator.tsx', 'src/navigation/types.ts']);
  const startup = new Set(['Main', 'Onboarding', 'ModelDownload']);
  return routes.filter((route) => {
    const name = route.name || route.route;
    if (!name || startup.has(name) || skip.has(route.file)) return false;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`\\b${escaped}\\b`);
    return !texts.some((item) => !skip.has(item.rel) && item.rel !== route.file && pattern.test(item.text));
  }).map((route) => route.name || route.route);
}

/** The same testID used by more than one control in one file. */
function duplicateTestIds(actions) {
  const counts = new Map();
  for (const action of actions) {
    const id = action.testId;
    if (!id || id.includes('${')) continue;
    const key = `${action.file}|${id}`;
    if (!counts.has(key)) counts.set(key, new Set());
    counts.get(key).add(`${action.tagLine || action.line}`);
  }
  return [...counts.entries()].filter(([, lines]) => lines.size > 1).map(([key]) => key.replace('|', ':'));
}

module.exports = {
  extractJsxActions, extractPanActions, extractActions, declaredScreens, toolIds, toolHandlerIds, declaredTools, parsePacks, skillInventory, desktopIpc, keyboardShortcuts, moduleOf, actionImplementation, routeImplementation, agentDefaults, widgetInventory, menuInventory, unreachableRoutes, duplicateTestIds,
};
