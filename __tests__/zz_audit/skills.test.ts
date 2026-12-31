/** Audit only, never committed: every skill a person can switch on. */
it('audits every skill', () => {
  const packs = require('../../src/skills/packs');
  const { AVAILABLE_TOOLS } = require('../../src/services/tools/registry');

  const toolNames = new Set(AVAILABLE_TOOLS.map((t: any) => t.name));
  const all: any[] = packs.PACK_SKILLS;
  const out: any[] = [];
  const names = new Map<string, number>();
  for (const s of all) {
    names.set(s.name, (names.get(s.name) ?? 0) + 1);
    const body = String(s.body ?? '');
    const res = (s.resources ?? []) as Array<{ path?: string; name?: string }>;
    const have = new Set(res.map((r) => String(r.path ?? r.name)));
    const refs = [...body.matchAll(/(?:^|[\s(`"'\[])((?:\.\/)?(?:scripts|references|assets|templates|resources|rules|examples)\/[A-Za-z0-9_\-./]+\.[a-z0-9]+)/g)].map((m) => m[1].replace(/^\.\//, ''));
    const missing = [...new Set(refs)].filter((r) => ![...have].some((h) => h.endsWith(r) || r.endsWith(h)));
    const flags: string[] = [];
    if (body.trim().length < 80) flags.push('thin');
    if (!String(s.description ?? '').trim()) flags.push('no-description');
    if (missing.length) flags.push('missing-files');
    const unknownTools = [...new Set([...body.matchAll(/\b(?:use|call|run) the `([a-z_]{4,})` tool/gi)].map((m) => m[1]))].filter((t) => !toolNames.has(t));
    if (unknownTools.length) flags.push('unknown-tool');
    if (flags.length) out.push({ name: s.name, source: s.source, flags, missing: missing.slice(0, 5), unknownTools });
  }
  const dup = [...names].filter(([, n]) => n > 1).map(([n]) => n);
  require('fs').writeFileSync('/tmp/claude-0/s/036401422451/scratchpad/audit/skills.json', JSON.stringify({ total: all.length, dup, out }, null, 1));
});
