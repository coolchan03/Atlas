#!/usr/bin/env node
/**
 * Adds the script files a bundled skill names but that live in a sibling skill upstream, so the skill has everything
 * it runs. Run it after scripts/build-skill-packs*.mjs: SKILL_REPOS=/path/to/clones node scripts/complete-skill-scripts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.SKILL_REPOS || '/tmp/skill-repos';
const EASEL = 'ZJU-REAL_Easel/skills/builtin';
const CRAWL = 'socialcrawl_skills/skills/socialcrawl/scripts';
const BENAI = 'BenAIOS_benai-skills/shared-skills';
const CPA = 'adoptai_cpa-skills/skills';

/** pack file, skill names, folder upstream, files in it. */
const WANTED = [
  ['easel', ['easel-card-xiaohongshu', 'easel-xhs-note-creator'], `${EASEL}/card-design/scripts`, ['card_audit.py']],
  ['easel', ['easel-multi-voice-dubbing', 'easel-short-drama'], `${EASEL}/auto-short-video/scripts`, ['assemble.py']],
  ['easel', ['easel-skill-douyin-upload', 'easel-skill-xhs-publisher', 'easel-skill-zhihu-answer'], `${EASEL}/skill-publish-log/scripts`, ['log.py']],
  ['easel', ['easel-skill-publish-analytics'], `${EASEL}/skill-data-tracker/scripts`, ['track.py']],
  ['socialcrawl', ['socialcrawl'], CRAWL, ['sc.py', 'sclib.py', 'paginate.py', 'to_csv.py', 'estimate.py', 'batch.py']],
  ['benai', ['competitor-scan'], `${BENAI}/competitor-radar/scripts`, ['build_dashboard.py']],
  ['benai', ['voice-profile-builder'], `${BENAI}/bens-voice/scripts`, ['voice_lint.py']],
  ['cpa', ['cash-application'], `${CPA}/bank-statement-to-excel/scripts`, ['extract_text.py']],
  ['cpa', ['receipts-to-expense'], `${CPA}/expense-policy-testing/scripts`, ['expense_test.py']],
];

for (const [pack, names, folder, files] of WANTED) {
  const file = path.join(root, `src/skills/packs/${pack}.json`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const name of names) {
    const skill = (Array.isArray(data) ? data : data.skills).find((s) => s.name === name);
    if (!skill) throw new Error(`${pack}: no skill ${name}`);
    skill.resources = skill.resources ?? [];
    for (const f of files) {
      if (skill.resources.some((r) => r.name === `scripts/${f}`)) continue;
      skill.resources.push({ name: `scripts/${f}`, text: fs.readFileSync(path.join(base, folder, f), 'utf8') });
    }
  }
  fs.writeFileSync(file, JSON.stringify(data));
}
// Easel's shared scripts import one another. A skill that lists one gets the modules it imports as well.
const shared = JSON.parse(fs.readFileSync(path.join(root, 'src/skills/packs/easel-shared.json'), 'utf8'));
const easelFile = path.join(root, 'src/skills/packs/easel.json');
const easel = JSON.parse(fs.readFileSync(easelFile, 'utf8'));
const imports = (text) => [...text.matchAll(/^[ \t]*(?:from[ \t]+(\w+)[\w.]*[ \t]+import|import[ \t]+(\w+))/gm)].map((m) => `scripts/${m[1] ?? m[2]}.py`);
for (const skill of Array.isArray(easel) ? easel : easel.skills) {
  const keys = new Set(skill.shared ?? []);
  const named = [...skill.body.matchAll(/(scripts\/[\w./-]+\.py)/g)].map((m) => m[1]).filter((k) => shared[k]);
  const todo = [...named, ...[...keys].filter((k) => k.endsWith('.py')), ...(skill.resources ?? []).filter((r) => r.name.endsWith('.py')).flatMap((r) => imports(r.text))];
  while (todo.length) {
    const key = todo.pop();
    if (!shared[key] || (skill.resources ?? []).some((r) => r.name === key)) continue;
    const isNew = !keys.has(key);
    keys.add(key);
    if (isNew || named.includes(key) || key.endsWith('.py')) {
      for (const next of imports(shared[key])) if (shared[next] && !keys.has(next)) todo.push(next);
    }
  }
  if (keys.size) skill.shared = [...keys].sort();
}
fs.writeFileSync(easelFile, JSON.stringify(easel));
console.log('skill scripts completed');
