#!/usr/bin/env node
/**
 * Builds src/skills/packs/hireyourmck.json from a clone of brianlee0113/hire-your-mck (MIT): consulting-style
 * PowerPoint decks with a source workbook. The skill's own scripts run in the app's Python, which has no internet,
 * so the source re-check script is left out and the instructions say how to check sources with the web tools instead.
 * Run: MCK_REPO=/path/to/clone node scripts/build-skill-pack-mck.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = process.env.MCK_REPO || path.join(process.env.SKILL_REPOS || '/tmp/skill-repos', 'brianlee0113_hire-your-mck');
const from = path.join(repo, 'plugin/skills/hire-your-mck');
const read = (name) => fs.readFileSync(path.join(from, name), 'utf8').replace(/\r\n?/g, '\n');

const FILES = [
  'scripts/check.py', 'scripts/render.py', 'scripts/storyline.schema.json', 'scripts/templates/themes.json',
  ...['__init__.py', '__main__.py', 'grade.py', 'measure.py', 'pptx_render.py', 'tokens.py', 'xlsx_render.py', 'geo/us_states.json', 'geo/world.json'].map((f) => `scripts/renderer/${f}`),
  ...['principles.md', 'archetypes.md', 'spec-guide.md', 'style.md', 'deep-deck.md', 'compile.md'].map((f) => `references/${f}`),
  'examples/example-deck.json', 'examples/showcase.json',
];

/** Swaps a passage and fails loudly if upstream no longer has it, so an update cannot drop an adaptation unnoticed. */
function swap(text, start, end, replacement) {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`SKILL.md no longer has the passage starting "${start.slice(0, 40)}"`);
  return text.slice(0, a) + replacement + text.slice(b);
}

const HOW_TO_RUN = `In Atlantis, run the scripts with activate_skill. Pass the spec as a file and name it in the arguments:

- Check: skill "hire-your-mck", script "scripts/check.py", arguments ["spec.json"], files {"spec.json": "<the whole spec>"}
- Render: skill "hire-your-mck", script "scripts/render.py", arguments ["spec.json", "--out", "."], files {"spec.json": "<the whole spec>"}

The scripts have no internet and need no install. The files a render makes are saved for the person, and the run says where. Read a reference or example with activate_skill before writing the first spec.

`;
const CHECK_SOURCES = `Before rendering a deck with web sources, re-check them (V-05): open each page again with read_url or web_search, confirm the excerpt is still there, and set \`verified\` on that source by hand (\`"by": "verifier"\`). For every one you cannot find, re-quote the passage, correct the value, or replace the source.

`;

const source = read('SKILL.md');
const header = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
const description = /^description:\s*(.*)$/m.exec(header[1])[1].trim();
let body = swap(header[2].trim(), '```\npython <skill>/scripts/check.py', '## Read before you write the spec', HOW_TO_RUN);
body = swap(body, 'Before rendering a deck with web sources', 'Then judge what the script cannot check', CHECK_SOURCES);
if (/verify\.py|pip install/.test(body)) throw new Error('SKILL.md still names something that cannot run in the app.');

const skill = { name: 'hire-your-mck', description, body, userInvocable: true, requires: [], resources: FILES.map((name) => ({ name, text: read(name) })) };
const out = path.join(root, 'src/skills/packs');
fs.writeFileSync(path.join(out, 'hireyourmck.json'), JSON.stringify([skill]));
fs.copyFileSync(path.join(repo, 'LICENSE'), path.join(out, 'LICENSE-hireyourmck.txt'));
console.log(`hireyourmck.json: 1 skill, ${FILES.length} files`);
