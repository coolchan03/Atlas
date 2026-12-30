#!/usr/bin/env node
/**
 * Copies the full open skill libraries bundled with Atlantis into src/skills/packs/*.json.
 *
 * Sources (clone them first, or point the env vars at existing clones):
 *   AI_SKILLS_REPO  alexgodlewski/ai-skills  (MIT)          -> claude/lead-finder
 *   SOCIAL_REPO     social-media-skills/skills (MIT)        -> skills/*\/SKILL.md + references
 *   SELLBIRD_REPO   ethanplusai/sellbird (AGPL-3.0)         -> skills/*.md + prompts/*.md
 *   EASEL_REPO      ZJU-REAL/Easel (Apache-2.0)             -> skills/builtin + skills/shared
 *
 * Every skill keeps its original instructions and text files. Evaluation files and other repository machinery
 * are not skills and are left out. Run: node scripts/build-skill-packs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src/skills/packs');
const src = (env, fallback) => process.env[env] || fallback;
const repos = {
  ai: src('AI_SKILLS_REPO', '/tmp/audit-ai-skills'),
  social: src('SOCIAL_REPO', '/tmp/audit-social'),
  sellbird: src('SELLBIRD_REPO', '/tmp/audit-sellbird'),
  easel: src('EASEL_REPO', '/tmp/audit-easel'),
};

const TEXT_EXT = new Set(['.md', '.markdown', '.txt', '.csv', '.json', '.yaml', '.yml', '.py', '.js', '.mjs', '.cjs', '.sh', '.ts', '.tsx', '.jsx', '.html', '.css', '.prompt', '.example']);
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
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__MACOSX' || entry.name === 'evals') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

const relName = (base, file) => path.relative(base, file).split(path.sep).join('/');

function readResources(folder, skipSkill = true) {
  const out = [];
  for (const file of listFiles(folder)) {
    const name = relName(folder, file);
    if (skipSkill && /(^|\/)SKILL\.md$/i.test(name)) continue;
    if (!TEXT_EXT.has(path.extname(file).toLowerCase())) continue;
    out.push({ name, text: fs.readFileSync(file, 'utf8') });
  }
  return out;
}

const finish = (skill, extra = {}) => ({
  ...skill,
  needs: neededPrograms(skill.body),
  ...extra,
});

// --- 1. alexgodlewski/ai-skills: claude/lead-finder -------------------------------------------------------------
function buildLeadFinder() {
  const dir = path.join(repos.ai, 'claude/lead-finder');
  const file = path.join(dir, 'SKILL.md');
  const parsed = splitSkill(fs.readFileSync(file, 'utf8'));
  if (!parsed) throw new Error('lead-finder SKILL.md did not parse');
  const resources = readResources(dir, true).filter((r) => /\.(md|txt)$/i.test(r.name));
  return [finish(parsed, resources.length ? { resources } : {})];
}

// --- 2. social-media-skills/skills ------------------------------------------------------------------------------
function buildSocial() {
  const base = path.join(repos.social, 'skills');
  const out = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(base, entry.name);
    const file = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const parsed = splitSkill(fs.readFileSync(file, 'utf8'));
    if (!parsed) throw new Error(`social skill did not parse: ${file}`);
    const resources = readResources(dir, true);
    out.push(finish(parsed, resources.length ? { resources } : {}));
  }
  return out;
}

// --- 3. ethanplusai/sellbird ------------------------------------------------------------------------------------
function buildSellbird() {
  const docsDir = path.join(repos.sellbird, 'skills');
  const promptsDir = path.join(repos.sellbird, 'prompts');
  const out = [];
  const resources = [];
  const summary = (body, fallback) => {
    const text = body.replace(/^#+\s*/m, '').replace(/```[\s\S]*?```/g, ' ');
    const firstPara = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).find((p) => p && !p.startsWith('#')) || fallback;
    return firstPara.slice(0, 700);
  };
  const add = (dir, prefix, kind) => {
    for (const name of fs.readdirSync(dir).sort()) {
      if (!name.endsWith('.md')) continue;
      const raw = fs.readFileSync(path.join(dir, name), 'utf8').trim();
      const base = slug(name.replace(/\.md$/i, ''));
      const title = (/^#\s+(.+)$/m.exec(raw)?.[1] || base.replace(/-/g, ' ')).trim();
      const text = summary(raw, title);
      const skillName = `${prefix}${base}`;
      const description = (kind === 'prompt'
        ? `Sellbird ${base} agent prompt for running sales outreach: ${text}`
        : `Sellbird sales playbook on ${title.toLowerCase()}: ${text}`).slice(0, 1024);
      out.push(finish({ name: skillName, description, body: raw, userInvocable: true }, { source: `${kind === 'prompt' ? 'prompts' : 'skills'}/${name}` }));
      resources.push({ name: `sellbird/${kind === 'prompt' ? 'prompts' : 'skills'}/${name}`, text: raw });
    }
  };
  add(docsDir, 'sellbird-', 'skill');
  add(promptsDir, 'sellbird-prompt-', 'prompt');
  return { skills: out, resources };
}

// --- 4. ZJU-REAL/Easel ------------------------------------------------------------------------------------------
function buildEasel() {
  const base = path.join(repos.easel, 'skills/builtin');
  const sharedDir = path.join(repos.easel, 'skills/shared');
  const sharedFiles = readResources(sharedDir, false).filter((r) => !/^README\.md$/i.test(r.name) || true);
  const shared = Object.fromEntries(sharedFiles.map((r) => [r.name, r.text]));
  const sharedKeys = Object.keys(shared);
  const out = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(base, entry.name);
    const file = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const parsed = splitSkill(fs.readFileSync(file, 'utf8'));
    if (!parsed) throw new Error(`easel skill did not parse: ${file}`);
    const local = readResources(dir, true);
    const localNames = new Set(local.map((r) => r.name));
    const refs = new Set();
    for (const m of parsed.body.matchAll(/(?:skills\/shared\/)?((?:references|scripts)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/g)) {
      const key = m[1];
      if (!localNames.has(key) && shared[key]) refs.add(key);
    }
    for (const key of sharedKeys) {
      if (!key.includes('/') && !localNames.has(key) && new RegExp(`(^|[^A-Za-z0-9_./-])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm').test(parsed.body)) refs.add(key);
    }
    const resources = local;
    const name = `easel-${parsed.name}`;
    const extra = { resources: resources.length ? resources : undefined, shared: [...refs] };
    if (!extra.resources) delete extra.resources;
    if (!extra.shared.length) delete extra.shared;
    out.push(finish({ ...parsed, name }, extra));
  }
  // All shared files, so nothing from the Easel library is left out.
  const toolkit = finish({
    name: 'easel-shared-toolkit',
    description: 'Reference guide and helper scripts shared by the Easel content skills: copy frameworks, hook and title formulas, voice casting, hotlist APIs, scoring dimensions, content pillars and cadence, plus publishing and media tool scripts.',
    body: 'Use this when an Easel content skill refers to shared references or helper scripts. The files are kept with this skill. Atlantis runs a script where it can; otherwise read it as a guide. Shared files:\n' + sharedKeys.map((k) => `- ${k}`).join('\n'),
    userInvocable: true,
  }, { shared: sharedKeys });
  out.push(toolkit);
  return { skills: out, shared };
}

// --- Write ------------------------------------------------------------------------------------------------------
fs.mkdirSync(outDir, { recursive: true });
const leadFinder = buildLeadFinder();
const social = buildSocial();
const sellbird = buildSellbird();
const easel = buildEasel();

const existing = fs.readFileSync(path.join(root, 'src/skills/library.ts'), 'utf8');
const removedExisting = ['lead-finder', 'brand-profile', 'social-content-calendar'];
const staticNames = new Set([...existing.matchAll(/skill\('([^']+)'/g)].map((m) => m[1]).filter((n) => !removedExisting.includes(n)));
const all = [
  ...leadFinder,
  ...social.map((s) => ({ ...s, name: s.name })),
  ...sellbird.skills,
  ...easel.skills,
];
const seen = new Map();
for (const skill of all) {
  const prev = seen.get(skill.name);
  if (prev) throw new Error(`Duplicate bundled skill name ${skill.name}: ${prev} and ${skill.source || '?'}`);
  if (staticNames.has(skill.name)) throw new Error(`Bundled skill ${skill.name} collides with an existing library skill`);
  seen.set(skill.name, skill.source || 'pack');
}

const writeJson = (name, value) => fs.writeFileSync(path.join(outDir, name), JSON.stringify(value));
writeJson('lead-finder.json', leadFinder);
writeJson('social.json', social);
writeJson('sellbird.json', sellbird.skills.map((s) => ({ ...s, source: s.source })));
writeJson('easel-shared.json', easel.shared);
writeJson('easel.json', easel.skills);

copyLicense('LICENSE-ai-skills.txt', path.join(repos.ai, 'LICENSE'));
copyLicense('LICENSE-social-media-skills.txt', path.join(repos.social, 'LICENSE'));
copyLicense('LICENSE-sellbird.txt', path.join(repos.sellbird, 'LICENSE'));
copyLicense('LICENSE-easel.txt', path.join(repos.easel, 'LICENSE'));

fs.writeFileSync(path.join(outDir, 'ATTRIBUTION.md'), `# Bundled skill packs

These skills are full copies of open skill libraries, kept in their original words. They are bundled as data in
\`src/skills/packs/*.json\` and offered in the Skills screen. Atlantis follows their text instructions and runs their own
scripts where it can: in the app's built-in Python, or on your computer in the Windows app after you approve. Generated by \`scripts/build-skill-packs.mjs\`.

| Pack | Source | License | Skills |
| --- | --- | --- | --- |
| Lead finder | https://github.com/alexgodlewski/ai-skills/tree/main/claude/lead-finder (Alex Godlewski) | MIT | ${leadFinder.length} |
| Social media skills | https://github.com/social-media-skills/skills | MIT | ${social.length} |
| Sellbird sales playbooks | https://github.com/ethanplusai/sellbird | AGPL-3.0 | ${sellbird.skills.length} (18 playbooks and 4 prompts) |
| Easel content skills | https://github.com/ZJU-REAL/Easel | Apache-2.0 | ${easel.skills.length} (118 skills and the shared toolkit) |

License texts are in this folder. The Sellbird skills and prompts are unmodified copies from its \`skills/\` and
\`prompts/\` folders; Atlantis offers them as text guidance and uses its own built-in outreach tools, not Sellbird's server.
The Easel files are unmodified text from \`skills/builtin\` and \`skills/shared\`; image, audio and binary assets are not
skills and are not included.
`);

const summary = { leadFinder: leadFinder.length, social: social.length, sellbird: sellbird.skills.length, easel: easel.skills.length, shared: Object.keys(easel.shared).length };
console.log(JSON.stringify(summary));
console.log(`wrote ${all.length} bundled skills to ${path.relative(root, outDir)}`);

function copyLicense(name, from) {
  if (fs.existsSync(from)) fs.copyFileSync(from, path.join(outDir, name));
  else console.warn(`missing license ${from}`);
}
