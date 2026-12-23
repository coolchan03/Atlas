#!/usr/bin/env node
/**
 * Copies the second group of open skill libraries bundled with Atlantis into src/skills/packs/*.json.
 *
 * Sources (clone them first under SKILL_REPOS, default /tmp/skill-repos, or point the repo env vars at clones):
 *   SOCIALCRAWL_REPO      socialcrawl/skills                    (MIT)      -> socialcrawl.json
 *   BENAI_REPO            BenAIOS/benai-skills                  (MIT)      -> benai.json
 *   PROFILESPIDER_REPO    spiralcrew-ou/profilespider-agent-skills (MIT)   -> profilespider.json
 *   TIDYFLOW_REPO         tidyflowhq/accounting-firm-skills     (MIT)      -> tidyflow.json
 *   CPA_REPO              adoptai/cpa-skills                    (MIT)      -> cpa.json
 *   BOOKKEEPING_REPO      Receiptor-AI/bookkeeping-skills       (MIT)      -> bookkeeping.json
 *   OPENACCOUNTANT_REPO   openaccountant/skills                 (MIT)      -> openaccountant.json
 *   FINANCESKILLS_REPO    GAJETOso/financeskills                (MIT)      -> financeskills.json
 *   TAXFILER_REPO         chaturchatur/tax-filer                (none)     -> taxfiler.json
 *   LEADRESEARCH_REPO     actrun-ai/awesome-agent-skills        (none)     -> leadresearch.json (one skill only)
 *   B2BOUTREACH_REPO      microsoft/cat-agent-skills            (MIT)      -> b2boutreach.json (one skill only)
 *   INVOICEORGANIZER_REPO CommandCodeAI/agent-skills            (MIT)      -> invoiceorganizer.json (one skill only)
 *
 * Every skill keeps its original instructions and text files. Evaluation files, images, archives and repository
 * machinery are not skills and are left out. Skill names are unique across all packs and the built-in library.
 * Run: node scripts/build-skill-packs-extra.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src/skills/packs');
const base = process.env.SKILL_REPOS || '/tmp/skill-repos';
const repo = (env, folder) => process.env[env] || path.join(base, folder);

const repos = {
  socialcrawl: repo('SOCIALCRAWL_REPO', 'socialcrawl_skills'),
  benai: repo('BENAI_REPO', 'BenAIOS_benai-skills'),
  profilespider: repo('PROFILESPIDER_REPO', 'spiralcrew-ou_profilespider-agent-skills'),
  tidyflow: repo('TIDYFLOW_REPO', 'tidyflowhq_accounting-firm-skills'),
  cpa: repo('CPA_REPO', 'adoptai_cpa-skills'),
  bookkeeping: repo('BOOKKEEPING_REPO', 'Receiptor-AI_bookkeeping-skills'),
  openaccountant: repo('OPENACCOUNTANT_REPO', 'openaccountant_skills'),
  financeskills: repo('FINANCESKILLS_REPO', 'GAJETOso_financeskills'),
  taxfiler: repo('TAXFILER_REPO', 'chaturchatur_tax-filer'),
  leadresearch: repo('LEADRESEARCH_REPO', 'actrun-ai_awesome-agent-skills'),
  b2boutreach: repo('B2BOUTREACH_REPO', 'microsoft_cat-agent-skills'),
  invoiceorganizer: repo('INVOICEORGANIZER_REPO', 'CommandCodeAI_agent-skills'),
};

const TEXT_EXT = new Set(['.md', '.markdown', '.txt', '.csv', '.json', '.yaml', '.yml', '.py', '.js', '.mjs', '.cjs', '.sh', '.ts', '.tsx', '.jsx', '.html', '.css', '.prompt', '.example']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'evals', '__pycache__', 'dist', 'build', 'images', 'image', 'media']);
const SKIP_FILES = new Set(['skill.md', 'metadata.json', 'manifest.json', 'license', 'license.md', 'license.txt', 'readme.md']);
const RESOURCE_LIMITS = { files: 25, bytesEach: 200 * 1024, bytesTotal: 400 * 1024 };

const clean = (v) => String(v).trim().replace(/^(['"])(.*)\1$/s, '$2').trim();
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);

function readHeader(lines) {
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    let value = m[2];
    if (/^[>|][+-]?$/.test(value.trim()) || value.trim() === '') {
      const parts = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) parts.push(lines[++i].trim());
      value = parts.join(' ');
    }
    out[m[1].toLowerCase()] = clean(value);
  }
  return out;
}

function splitSkill(text) {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(source);
  if (!m) return null;
  const header = readHeader(m[1].split('\n'));
  const name = slug(header.name ?? '');
  const description = (header.description ?? '').replace(/\s+/g, ' ').trim();
  const body = m[2].trim();
  if (!name || !description || !body) return null;
  return { name, description: description.slice(0, 1024), body, userInvocable: !/^false$/i.test(header['user-invocable'] ?? '') };
}

function neededPrograms(body) {
  const found = new Set();
  for (const block of body.matchAll(/```(?:bash|sh|shell|zsh|python|py)\b([\s\S]*?)```/g)) {
    const first = block[1].trim().split(/\s+/)[0];
    if (first && !first.startsWith('#') && /^[a-z0-9._-]+$/i.test(first)) found.add(first);
  }
  if (/\bscripts\/[\w./-]+\.(py|sh)\b/i.test(body)) found.add('its scripts');
  return [...found].slice(0, 6);
}

function listFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX' || SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

const relName = (from, file) => path.relative(from, file).split(path.sep).join('/');

/** The skill files in a folder, sorted by path. */
function skillFiles(dir, filter = () => true) {
  if (!fs.existsSync(dir)) return [];
  return listFiles(dir).filter((f) => path.basename(f).toLowerCase() === 'skill.md' && filter(f));
}

/** Text reference files owned by a skill, most relevant first (files the instructions name come first), within limits. */
function readResources(dir, options = {}) {
  const { body = '', includeDirs = null, exclude = () => false } = options;
  const all = [];
  for (const file of listFiles(dir)) {
    const name = relName(dir, file);
    const first = name.split('/')[0];
    if (includeDirs && !includeDirs.includes(first)) continue;
    if (exclude(file, name)) continue;
    if (SKIP_FILES.has(path.basename(file).toLowerCase())) continue;
    if (!TEXT_EXT.has(path.extname(file).toLowerCase())) continue;
    const size = fs.statSync(file).size;
    if (size === 0 || size > RESOURCE_LIMITS.bytesEach) continue;
    all.push({ name, file, size, mentioned: body.includes(name) || body.includes(path.basename(file)) });
  }
  const sorted = all.sort((a, b) => Number(b.mentioned) - Number(a.mentioned) || a.name.localeCompare(b.name));
  const out = [];
  let total = 0;
  for (const entry of sorted) {
    if (out.length >= RESOURCE_LIMITS.files || total + entry.size > RESOURCE_LIMITS.bytesTotal) continue;
    out.push({ name: entry.name, text: fs.readFileSync(entry.file, 'utf8') });
    total += entry.size;
  }
  return out;
}

const finish = (skill, extra = {}) => ({ ...skill, needs: neededPrograms(skill.body), ...extra });

/** A skill from one SKILL.md, with its own folder's text files. */
function fromFile(file, options = {}) {
  const { repoRoot, resourceDir = path.dirname(file), resourceOptions = {} } = options;
  const parsed = splitSkill(fs.readFileSync(file, 'utf8'));
  if (!parsed) throw new Error(`skill did not parse: ${file}`);
  const resources = readResources(resourceDir, { body: parsed.body, ...resourceOptions });
  const source = repoRoot ? relName(repoRoot, file) : path.basename(file);
  return finish(parsed, { ...(resources.length ? { resources } : {}), source });
}

/** Keeps one copy of identical skills and prefers the copy that brings the most reference files. */
function dedupeSame(list) {
  const byKey = new Map();
  for (const entry of list) {
    const hash = crypto.createHash('sha1').update(entry.body).digest('hex');
    const key = `${entry.name}:${hash}`;
    const prev = byKey.get(key);
    const size = (entry.resources ?? []).length;
    if (!prev || size > (prev.resources ?? []).length) byKey.set(key, entry);
  }
  return [...byKey.values()];
}

// --- 1. socialcrawl/skills ---------------------------------------------------------------------------------------
function buildSocialcrawl() {
  return dedupeSame([fromFile(path.join(repos.socialcrawl, 'skills/socialcrawl/SKILL.md'), { repoRoot: repos.socialcrawl })]);
}

// --- 2. BenAIOS/benai-skills -------------------------------------------------------------------------------------
function buildBenai() {
  const files = skillFiles(repos.benai, (f) => !relName(repos.benai, f).startsWith('plugins/all-skills/'));
  return dedupeSame(files.map((file) => fromFile(file, { repoRoot: repos.benai })));
}

// --- 3. spiralcrew-ou/profilespider-agent-skills -----------------------------------------------------------------
function buildProfilespider() {
  return dedupeSame(skillFiles(repos.profilespider).map((file) => fromFile(file, { repoRoot: repos.profilespider })));
}

// --- 4. tidyflowhq/accounting-firm-skills ------------------------------------------------------------------------
function buildTidyflow() {
  return dedupeSame(skillFiles(repos.tidyflow).map((file) => fromFile(file, { repoRoot: repos.tidyflow })));
}

// --- 5. adoptai/cpa-skills ---------------------------------------------------------------------------------------
function buildCpa() {
  return dedupeSame(skillFiles(path.join(repos.cpa, 'skills')).map((file) => fromFile(file, { repoRoot: repos.cpa })));
}

// --- 6. Receiptor-AI/bookkeeping-skills --------------------------------------------------------------------------
function buildBookkeeping() {
  const rootSkill = fromFile(path.join(repos.bookkeeping, 'SKILL.md'), {
    repoRoot: repos.bookkeeping, resourceDir: repos.bookkeeping, resourceOptions: { includeDirs: ['jurisdictions'] },
  });
  const skills = skillFiles(path.join(repos.bookkeeping, 'skills')).map((file) => fromFile(file, { repoRoot: repos.bookkeeping }));
  return dedupeSame([rootSkill, ...skills]);
}

// --- 7. openaccountant/skills ------------------------------------------------------------------------------------
function buildOpenaccountant() {
  const files = skillFiles(repos.openaccountant);
  return dedupeSame(files.map((file) => fromFile(file, { repoRoot: repos.openaccountant })));
}

// --- 8. GAJETOso/financeskills -----------------------------------------------------------------------------------
function buildFinanceskills() {
  return dedupeSame(skillFiles(path.join(repos.financeskills, 'skills')).map((file) => fromFile(file, { repoRoot: repos.financeskills })));
}

// --- 9. chaturchatur/tax-filer -----------------------------------------------------------------------------------
function buildTaxfiler() {
  return dedupeSame([fromFile(path.join(repos.taxfiler, 'SKILL.md'), {
    repoRoot: repos.taxfiler, resourceDir: repos.taxfiler, resourceOptions: { includeDirs: ['references', 'templates', 'agents'] },
  })]);
}

// --- 10. actrun-ai/awesome-agent-skills: lead-research-assistant only ---------------------------------------------
function buildLeadresearch() {
  return dedupeSame([fromFile(path.join(repos.leadresearch, 'lead-research-assistant/SKILL.md'), { repoRoot: repos.leadresearch })]);
}

// --- 11. microsoft/cat-agent-skills: b2b-outreach-suite only ------------------------------------------------------
function buildB2boutreach() {
  return dedupeSame([fromFile(path.join(repos.b2boutreach, 'submissions/b2b-outreach-suite/SKILL.md'), { repoRoot: repos.b2boutreach })]);
}

// --- 12. CommandCodeAI/agent-skills: invoice-organizer only -------------------------------------------------------
function buildInvoiceorganizer() {
  return dedupeSame([fromFile(path.join(repos.invoiceorganizer, 'skills/invoice-organizer/SKILL.md'), { repoRoot: repos.invoiceorganizer })]);
}

// --- Packs, names, licenses --------------------------------------------------------------------------------------
const PACK_DEFS = [
  { id: 'socialcrawl', prefix: 'socialcrawl', title: 'SocialCrawl data', url: 'https://github.com/socialcrawl/skills', license: 'MIT', build: buildSocialcrawl, licenseFile: ['LICENSE'] },
  { id: 'benai', prefix: 'benai', title: 'BenAI skills', url: 'https://github.com/BenAIOS/benai-skills', license: 'MIT', build: buildBenai, licenseFile: ['LICENSE'] },
  { id: 'profilespider', prefix: 'profilespider', title: 'ProfileSpider lead and company research', url: 'https://github.com/spiralcrew-ou/profilespider-agent-skills', license: 'MIT', build: buildProfilespider, licenseFile: ['LICENSE'] },
  { id: 'tidyflow', prefix: 'tidyflow', title: 'Tidyflow accounting firm skills', url: 'https://github.com/tidyflowhq/accounting-firm-skills', license: 'MIT', build: buildTidyflow, licenseFile: ['LICENSE'] },
  { id: 'cpa', prefix: 'cpa', title: 'AdoptAI CPA skills', url: 'https://github.com/adoptai/cpa-skills', license: 'MIT', build: buildCpa, licenseFile: ['LICENSE'] },
  { id: 'bookkeeping', prefix: 'bookkeeping', title: 'Receiptor bookkeeping skills', url: 'https://github.com/Receiptor-AI/bookkeeping-skills', license: 'MIT', build: buildBookkeeping, licenseFile: ['LICENSE'] },
  { id: 'openaccountant', prefix: 'openaccountant', title: 'Open Accountant skills', url: 'https://github.com/openaccountant/skills', license: 'MIT', build: buildOpenaccountant, licenseFile: ['LICENSE'] },
  { id: 'financeskills', prefix: 'financeskills', title: 'Finance skills', url: 'https://github.com/GAJETOso/financeskills', license: 'MIT', build: buildFinanceskills, licenseFile: ['LICENSE'] },
  { id: 'taxfiler', prefix: 'taxfiler', title: 'Tax filer', url: 'https://github.com/chaturchatur/tax-filer', license: 'No license file found', build: buildTaxfiler, licenseFile: [] },
  { id: 'leadresearch', prefix: 'leadresearch', title: 'Lead research assistant', url: 'https://github.com/actrun-ai/awesome-agent-skills/blob/master/lead-research-assistant/SKILL.md', license: 'No license file found', build: buildLeadresearch, licenseFile: [] },
  { id: 'b2boutreach', prefix: 'b2boutreach', title: 'B2B outreach suite', url: 'https://github.com/microsoft/cat-agent-skills/blob/main/submissions/b2b-outreach-suite/SKILL.md', license: 'MIT', build: buildB2boutreach, licenseFile: ['LICENSE'] },
  { id: 'invoiceorganizer', prefix: 'invoiceorganizer', title: 'Invoice organizer', url: 'https://github.com/CommandCodeAI/agent-skills/blob/main/skills/invoice-organizer/SKILL.md', license: 'MIT', build: buildInvoiceorganizer, licenseFile: ['LICENSE'] },
];

/** Names already taken by the built-in library and the first four packs. */
function existingNames() {
  const names = new Set();
  const library = fs.readFileSync(path.join(root, 'src/skills/library.ts'), 'utf8');
  for (const m of library.matchAll(/skill\('([^']+)'/g)) names.add(m[1]);
  for (const pack of ['lead-finder', 'social', 'sellbird', 'easel']) {
    const file = path.join(outDir, `${pack}.json`);
    if (!fs.existsSync(file)) continue;
    for (const skill of JSON.parse(fs.readFileSync(file, 'utf8'))) names.add(skill.name);
  }
  return names;
}

const used = new Map();
for (const name of existingNames()) used.set(name, { pack: 'existing', hash: '' });
const renamed = [];
const duplicates = [];
const packs = {};
const summary = {};

for (const def of PACK_DEFS) {
  const built = def.build();
  const out = [];
  for (const skill of built) {
    const hash = crypto.createHash('sha1').update(skill.body).digest('hex');
    let name = skill.name;
    const prev = used.get(name);
    if (prev) {
      if (prev.hash === hash) { duplicates.push(`${def.id}:${skill.name}`); continue; }
      const stem = `${def.prefix}-${skill.name}`;
      name = stem;
      let n = 2;
      while (used.has(name)) name = `${stem}-${n++}`;
      renamed.push(`${def.id}:${skill.name} -> ${name}`);
    }
    used.set(name, { pack: def.id, hash });
    out.push({ ...skill, name });
  }
  packs[def.id] = out;
  summary[def.id] = out.length;
}

fs.mkdirSync(outDir, { recursive: true });
for (const def of PACK_DEFS) {
  fs.writeFileSync(path.join(outDir, `${def.id}.json`), JSON.stringify(packs[def.id]));
  for (const license of def.licenseFile) {
    const from = path.join(repos[def.id], license);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(outDir, `LICENSE-${def.id}.txt`));
    else console.warn(`missing license ${from}`);
  }
}

const rows = PACK_DEFS.map((def) => `| ${def.title} | ${def.url} | ${def.license} | ${packs[def.id].length} |`).join('\n');
fs.writeFileSync(path.join(outDir, 'ATTRIBUTION.md'), `# Bundled skill packs

These skills are full copies of open skill libraries, kept in their original words. They are bundled as data in
\`src/skills/packs/*.json\` and offered in the Skills screen. Atlantis follows their text instructions; it does not run
their scripts. The first four packs are generated by \`scripts/build-skill-packs.mjs\`; the \`extra\` packs below are
generated by \`scripts/build-skill-packs-extra.mjs\`.

| Pack | Source | License | Skills |
| --- | --- | --- | --- |
| Lead finder | https://github.com/alexgodlewski/ai-skills/tree/main/claude/lead-finder (Alex Godlewski) | MIT | 1 |
| Social media skills | https://github.com/social-media-skills/skills | MIT | 106 |
| Sellbird sales playbooks | https://github.com/ethanplusai/sellbird | AGPL-3.0 | 22 (18 playbooks and 4 prompts) |
| Easel content skills | https://github.com/ZJU-REAL/Easel | Apache-2.0 | 119 (118 skills and the shared toolkit) |
${rows}

License texts are in this folder. The Sellbird skills and prompts are unmodified copies from its \`skills/\` and
\`prompts/\` folders; Atlantis offers them as text guidance and uses its own built-in outreach tools, not Sellbird's server.
The Easel files are unmodified text from \`skills/builtin\` and \`skills/shared\`; image, audio and binary assets are not
skills and are not included.

## Extra packs

The extra packs keep each skill's SKILL.md and its own text reference files, within 25 files and 400 KB per skill. Images,
archives, evaluation files and repository machinery are left out. Copy sources:
- \`socialcrawl/skills\`: one skill from \`skills/socialcrawl\`.
- \`BenAIOS/benai-skills\`: every unique skill, without the duplicate \`all-skills\` folder copies.
- \`spiralcrew-ou/profilespider-agent-skills\`, \`tidyflowhq/accounting-firm-skills\`, \`adoptai/cpa-skills\`,
  \`openaccountant/skills\`, \`GAJETOso/financeskills/skills\`: every skill under the repository.
- \`Receiptor-AI/bookkeeping-skills\`: the root bookkeeping skill with the jurisdiction notes, plus every skill under \`skills/\`.
- \`chaturchatur/tax-filer\`: SKILL.md with \`references/\`, \`templates/\` and \`agents/\`.
- \`actrun-ai/awesome-agent-skills\`: only \`lead-research-assistant\`.
- \`microsoft/cat-agent-skills\`: only \`submissions/b2b-outreach-suite\`.
- \`CommandCodeAI/agent-skills\`: only \`skills/invoice-organizer\`.

No license file was found in the \`actrun-ai/awesome-agent-skills\` repository or the \`chaturchatur/tax-filer\` repository.
Only the single skill linked above is copied from each of them. If a license is added later, copy it as
\`LICENSE-leadresearch.txt\` or \`LICENSE-taxfiler.txt\`.
`);

console.log(JSON.stringify({ packs: summary, duplicatesRemoved: duplicates.length, renamed }));
console.log(`wrote ${Object.values(packs).reduce((n, p) => n + p.length, 0)} extra skills to ${path.relative(root, outDir)}`);
