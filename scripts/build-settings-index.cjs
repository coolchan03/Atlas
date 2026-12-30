#!/usr/bin/env node
/**
 * Builds src/search/settingsIndex.generated.ts: every setting in the app (switches, sliders, labelled choices), with the words on it and the
 * screen it is on, so the home search finds single settings ("passphrase lock", "temperature"), not only whole pages.
 *
 * How: reads the screens the navigator mounts (AppNavigator.tsx, extraScreens.ts and the tab pages), follows the imports
 * from each screen to the files it shows, and reads the label of each Switch, SliderSetting and SettingSlider in those files.
 *
 * Run: node scripts/build-settings-index.cjs          (writes the file)
 *      node scripts/build-settings-index.cjs --check  (fails if the file is out of date; the jest test runs this)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(SRC, 'search', 'settingsIndex.generated.ts');
const TAB_ROUTES = { home: 'HomeTab', chats: 'ChatsTab', workspace: 'ProjectsTab', models: 'ModelsTab', settings: 'SettingsTab', brief: 'BriefTab' };

const read = (f) => fs.readFileSync(f, 'utf8');
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts') && !e.name.includes('.generated.')) out.push(p);
  }
  return out;
}
function resolve(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}
/** Imported name to file, for one file. */
function importsOf(file, text) {
  const names = new Map();
  const files = new Set();
  for (const m of text.matchAll(/import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
    const target = resolve(file, m[2]);
    if (!target) continue;
    if (!/^\s*type\b/.test(m[0].slice(6))) files.add(target);
    for (const n of m[1].replace(/[{}]/g, ',').split(',')) {
      const name = n.trim().split(/\s+as\s+/).pop();
      if (name && /^\w+$/.test(name)) names.set(name, target);
    }
  }
  return { names, files };
}

/** Follows barrel files ("export { X } from './x'", "export * from './x'") to the file that defines a name. */
function definer(file, name, depth = 0) {
  if (depth > 5) return file;
  const text = read(file);
  const lazy = text.match(new RegExp(`export\\s+const\\s+${name}\\s*=\\s*lazyScreen\\([\\s\\S]{0,300}?require\\(['"]([^'"]+)['"]\\)`));
  if (lazy) {
    const target = resolve(file, lazy[1]);
    if (target) return definer(target, name, depth + 1);
  }
  if (new RegExp(`export\\s+(?:const|function|class|default)\\s+${name}\\b`).test(text)) return file;
  for (const m of text.matchAll(/export\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g)) {
    const names = m[1].split(',').map((n) => n.trim().split(/\s+as\s+/));
    const hit = names.find((n) => (n[1] || n[0]) === name);
    const target = hit && resolve(file, m[2]);
    if (target) return definer(target, hit[0], depth + 1);
  }
  for (const m of text.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    const target = resolve(file, m[1]);
    if (!target) continue;
    const found = definer(target, name, depth + 1);
    if (found !== target || new RegExp(`\\b${name}\\b`).test(read(target))) return found;
  }
  return file;
}

/**
 * A route wrapped for the tablet side panel (withBeside(Screen) in src/tablet) shows the same screen, so index the screen
 * it wraps, not the wrapper's file (which imports every wrapped screen).
 */
function unwrapped(file, name) {
  const text = read(file);
  const m = text.match(new RegExp(`(?:export\\s+const\\s+)?${name}\\s*[:=]\\s*(?:withBeside|wrap)\\((\\w+)`));
  if (!m) return file;
  const target = importsOf(file, text).names.get(m[1]);
  return target ? definer(target, m[1]) : file;
}

/** Route name to the file of its component. */
function screens() {
  const out = new Map();
  const nav = path.join(SRC, 'navigation', 'AppNavigator.tsx');
  const navText = read(nav);
  const navImports = importsOf(nav, navText).names;
  for (const m of navText.matchAll(/<RootStack\.Screen\s+name="(\w+)"((?:(?!<RootStack)[\s\S]){0,300}?)component=\{(\w+)(?:\.(\w+))?/g)) {
    const f = navImports.get(m[3]);
    if (f) out.set(m[1], unwrapped(definer(f, m[3]), m[4] || m[3]));
  }
  const tabs = navText.match(/const TAB_PAGES[^=]*=\s*\{([\s\S]*?)\};/);
  if (tabs) for (const m of tabs[1].matchAll(/(\w+):\s*(\w+)/g)) {
    const f = navImports.get(m[2]);
    if (f && TAB_ROUTES[m[1]]) out.set(TAB_ROUTES[m[1]], definer(f, m[2]));
  }
  const extra = path.join(SRC, 'extraScreens.ts');
  const extraText = read(extra);
  const extraImports = importsOf(extra, extraText).names;
  for (const m of extraText.matchAll(/registerScreen\(\{\s*name:\s*'(\w+)',\s*component:\s*(\w+)/g)) {
    const f = extraImports.get(m[2]);
    if (f) out.set(m[1], definer(f, m[2]));
  }
  return out;
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const usable = (s) => s && s.length >= 3 && s.length <= 60 && !/[{}<>$`]/.test(s) && /[A-Za-z]/.test(s);

/** The words on each switch and slider in one file. */
function labelsIn(text) {
  const labels = [];
  for (const m of text.matchAll(/<(?:SliderSetting|SettingSlider)\b[\s\S]{0,400}?\b(?:label|title)=["']([^"']+)["']/g)) labels.push(clean(m[1]));
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (!/<Switch\b/.test(line)) return;
    const own = lines.slice(i, i + 12).join(' ').match(/accessibilityLabel=["']([^"']+)["']/);
    // The switch's own spoken name, and also the heading over the row, so search finds either.
    if (own && usable(clean(own[1]))) labels.push(clean(own[1]));
    const before = lines.slice(Math.max(0, i - 8), i).join('\n');
    const texts = [...before.matchAll(/<Text\b[^>]*>([^<{}]+)<\/Text>/g)].map((t) => clean(t[1])).filter(usable);
    // The label is the first plain text in the row; a hint under it comes after.
    const label = texts.find((t, k) => k === 0 || !/[.,]$/.test(t)) || texts[0];
    if (label) labels.push(label);
  });
  // Rows built by hand: a label next to a control (choices, chips, a picker), on a screen that has controls.
  if (/<Switch\b|<SliderSetting|<SettingSlider|onValueChange|SegmentedControl|<Chip\b|accessibilityState=\{\{\s*selected/.test(text)) {
    for (const m of text.matchAll(/<Text\s+style=\{\[?styles\.(?:label|settingLabel|rowLabel|toggleLabel|optionLabel|switchLabel)\b[^>]*>([^<{}]+)<\/Text>/g)) labels.push(clean(m[1]));
  }
  return labels.filter((l) => usable(l) && !/[.:!?]$/.test(l));
}

function build() {
  const files = walk(SRC);
  const graph = new Map(files.map((f) => [f, importsOf(f, read(f)).files]));
  const routes = screens();
  const screenFiles = new Map();
  for (const [route, f] of routes) screenFiles.set(f, [...(screenFiles.get(f) || []), route]);
  const entries = new Map();
  for (const [file, owners] of screenFiles) {
    // Follow imports from the screen, but stop at other screens: their settings belong to them.
    const seen = new Set([file]);
    const queue = [file];
    while (queue.length) {
      const f = queue.shift();
      for (const label of labelsIn(read(f))) {
        for (const route of owners) {
          const key = `${route}|${label.toLowerCase()}`;
          if (!entries.has(key)) entries.set(key, { label, route });
        }
      }
      for (const next of graph.get(f) || []) {
        if (seen.has(next) || (screenFiles.has(next) && next !== file)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
  }
  // A tab page and its full-screen twin (Daily brief) share their settings; keep the full screen.
  const byLabel = new Map();
  for (const e of entries.values()) byLabel.set(e.label.toLowerCase(), [...(byLabel.get(e.label.toLowerCase()) || []), e.route]);
  for (const [key, e] of entries) if (/Tab$/.test(e.route) && byLabel.get(e.label.toLowerCase()).some((r) => !/Tab$/.test(r))) entries.delete(key);
  const list = [...entries.values()].sort((a, b) => a.route.localeCompare(b.route) || a.label.localeCompare(b.label));
  return `/**
 * Made by scripts/build-settings-index.cjs. Do not edit by hand: run "node scripts/build-settings-index.cjs".
 * Each setting in the app (switches, sliders and labelled choices), with the screen it is on.
 */
export const SETTINGS_INDEX: ReadonlyArray<{ label: string; route: string }> = [
${list.map((e) => `  { label: ${JSON.stringify(e.label)}, route: ${JSON.stringify(e.route)} },`).join('\n')}
];
`;
}

const text = build();
if (process.argv.includes('--check')) {
  const current = fs.existsSync(OUT) ? read(OUT) : '';
  if (current !== text) { console.error('settingsIndex.generated.ts is out of date. Run: node scripts/build-settings-index.cjs'); process.exit(1); }
} else {
  fs.writeFileSync(OUT, text);
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
}
