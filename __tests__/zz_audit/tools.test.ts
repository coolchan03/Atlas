/** Audit only, never committed: every tool with no input, plausible input and wrong-type input. */
import { installNativeBoundary } from '../harness/nativeBoundary';
import { seedApp } from '../harness/monkeySeed';

it('audits every tool', async () => {
  installNativeBoundary({ fs: true });
  (global as any).fetch = jest.fn(async () => { throw new Error('Network request failed'); });
  const ids = seedApp('full');
  const { AVAILABLE_TOOLS } = require('../../src/services/tools/registry');
  const { executeToolCall } = require('../../src/services/tools/handlers');
  const guess = (name: string, spec: any): unknown => {
    if (spec.enum?.length) return spec.enum[0];
    const table: Array<[RegExp, unknown]> = [[/url|link|endpoint/i, 'https://example.com'], [/expression/i, '2+2*3'], [/email|to$/i, 'client@example.com'], [/date|when|due|start|end|at$/i, '2027-01-15T10:00:00'], [/path|file|folder/i, 'notes.txt'], [/amount|count|number|max|min|limit|days|minutes|hours|rate|price|qty|quantity|year|month|page|top|n$/i, '3'], [/csv|data|values/i, 'month,sales\nJan,10\nFeb,12\nMar,15'], [/code|script/i, 'print(1)'], [/lat/i, '40.7'], [/lon|lng/i, '-74.0'], [/currency|from|base/i, 'USD'], [/symbol|ticker/i, 'AAPL'], [/json/i, '{"a":1}']];
    for (const [re, v] of table) if (re.test(name)) return v;
    if (spec.type === 'number' || spec.type === 'integer') return 3;
    if (spec.type === 'boolean') return true;
    if (spec.type === 'array') return ['one', 'two'];
    if (spec.type === 'object') return { a: 'b' };
    return 'quarterly bookkeeping checklist';
  };
  const bad = /\bundefined\b|TypeError|ReferenceError|is not a function|Cannot read|Cannot destructure|\[object Object\]|\bNaN\b|is not iterable|is not defined/;
  const out: any[] = [];
  const withTimeout = (p: Promise<any>) => Promise.race([p, new Promise((r) => setTimeout(() => r({ content: '', error: 'TIMEOUT after 8s' }), 8000))]);
  for (const t of AVAILABLE_TOOLS) {
    const params = Object.entries<any>(t.parameters ?? {});
    const cases: Array<[string, Record<string, unknown>]> = [['empty', {}], ['good', Object.fromEntries(params.map(([k, v]) => [k, guess(k, v)]))], ['wrongtype', Object.fromEntries(params.map(([k]) => [k, { nested: [1] }]))], ['numbers', Object.fromEntries(params.map(([k]) => [k, 42]))]];
    for (const [kind, args] of cases) {
      let r: any;
      try { r = await withTimeout(executeToolCall({ name: t.name, arguments: args, context: { conversationId: ids.chat, projectId: ids.project } })); } catch (e: any) { r = { content: '', error: `THREW ${e?.message}` }; }
      const text = `${r.error ?? ''} ${String(r.content ?? '').slice(0, 4000)}`;
      const flags: string[] = [];
      if (bad.test(text)) flags.push('leak');
      if (!r.error && !String(r.content ?? '').trim() && !r.attachments?.length) flags.push('empty');
      if (/^THREW|TIMEOUT/.test(r.error ?? '')) flags.push('threw');
      if (kind === 'empty' && !r.error && params.some(([, v]) => (v as any).required)) flags.push('accepts-missing');
      out.push({ tool: t.name, kind, flags, error: r.error?.slice(0, 260), content: String(r.content ?? '').slice(0, 260) });
    }
  }
  require('fs').writeFileSync('/tmp/claude-0/s/036401422451/scratchpad/audit/tools.json', JSON.stringify(out, null, 1));
}, 900000);
