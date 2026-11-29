/** Translating a long document in steps, resumably. Only the translation engine (the model) is faked. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup(fail = false) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  let calls = 0;
  require('../../src/translator/net').setTranslator(async (text: string, _from: string | null, to: string) => { calls++; if (fail && calls === 3) throw new Error('model busy'); return `[${to}] ${text}`; });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { call: (name: string, args: object): Promise<any> => tools.callTool(name, args), store: require('../../src/artifacts/store').useArtifacts, calls: () => calls };
}
const DOC = '# Plan\n\nFirst paragraph here.\n\n- Item one\n- Item two\n\nLast paragraph.';

it('translates a document piece by piece, keeps headings and list markers, and saves the result', async () => {
  const { call, store } = setup();
  const doc = await call('office_create', { kind: 'document', title: 'Plan', content: DOC });
  const job = await call('translate_start', { to: 'spanish', documentId: doc.result.id });
  expect(job.result).toMatchObject({ pieces: 5, to: 'Spanish' }); // heading, paragraph, two list items, paragraph
  const step = await call('translate_step', { id: job.result.id });
  expect(step.result).toEqual({ done: 5, total: 5, finished: true });
  const out = await call('translate_finish', { id: job.result.id });
  const text = JSON.parse(store.getState().get(out.result.documentId).data).text;
  expect(text).toBe('# [Spanish] Plan\n\n[Spanish] First paragraph here.\n\n- [Spanish] Item one\n- [Spanish] Item two\n\n[Spanish] Last paragraph.\n'); // structure kept exactly
});

it('keeps what is done when a step fails and carries on from there', async () => {
  const { call, store } = setup(true);
  const job = await call('translate_start', { to: 'French', text: 'One.\n\nTwo.\n\nThree.\n\nFour.' });
  const id = job.result.id;
  expect((await call('translate_step', { id })).error).toMatch(/model busy/);
  expect(JSON.parse(store.getState().get(id).data).pieces.filter((p: any) => p.done !== undefined)).toHaveLength(2);
  const partial = await call('translate_finish', { id });
  expect(JSON.parse(store.getState().get(partial.result.documentId).data).text).toContain('[not translated yet] Three.');
  expect((await call('translate_step', { id })).result).toEqual({ done: 4, total: 4, finished: true });
});

it('splits long paragraphs at sentence ends, refuses unknown languages and empty input', async () => {
  const { splitForTranslation } = require('../../src/translator/docJob');
  const long = Array.from({ length: 40 }, (_v, i) => `This is sentence number ${i} of a very long paragraph.`).join(' ');
  const pieces = splitForTranslation(long);
  expect(pieces.length).toBeGreaterThan(1);
  expect(pieces.every((p: any) => p.source.length <= 1200)).toBe(true);
  expect(pieces.map((p: any) => p.source).join(' ')).toBe(long);
  const cjk = splitForTranslation(`${'这是一个很长的句子，用来测试。'.repeat(150)}`)[0].source;
  expect(cjk.endsWith('。')).toBe(true); // cut at a sentence end, not in the middle of one
  const { call } = setup();
  expect((await call('translate_start', { to: 'Klingonish', text: 'x' })).error).toMatch(/do not know the language/);
  expect((await call('translate_start', { to: 'Spanish' })).error).toMatch(/documentId or some text/);
});

it('copies code blocks untouched and keeps a list with no blank lines as separate lines', async () => {
  const { call, store } = setup();
  const text = 'Intro text.\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\n- one\n- two\n- three';
  const job = await call('translate_start', { to: 'German', text });
  await call('translate_step', { id: job.result.id });
  const out = await call('translate_finish', { id: job.result.id });
  expect(JSON.parse(store.getState().get(out.result.documentId).data).text).toBe('[German] Intro text.\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\n- [German] one\n- [German] two\n- [German] three\n');
});

describe('splitting keeps the text exactly', () => {
  const { splitForTranslation, assemble, splitMarker } = require('../../src/translator/docJob');
  const roundTrip = (text: string): string => assemble({ title: 't', from: null, to: 'x', pieces: splitForTranslation(text) });
  const cases = [
    'The price is 3.14, see example.com... really?!',
    'Version 1.2.3 of john.doe@x.com is out. Wait... what?! Yes.',
    '你好。再见。我们明天见！',
    '| Item | Qty |\n|---|---|\n| Pens | 3 |\n\nAfter the table.',
    '> quoted line one\n> quoted line two\n\nNormal.',
    '- Fruit\n  - Apple\n  - Pear\n- Veg',
    'Roses are red,\nViolets are blue.\n\nNext.',
    '# Title\n\nText.\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nEnd.',
  ];
  it.each(cases)('puts %j back together unchanged', (text: string) => { expect(roundTrip(text)).toBe(`${text}\n`); });

  it('does not break numbers, addresses or ellipses, and cuts long text only at real sentence ends', () => {
    const long = `${'Short one. '.repeat(200)}Price 3.14 at example.com... done.`;
    const pieces = splitForTranslation(long);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p: any) => p.source.length <= 1200)).toBe(true);
    expect(roundTrip(long)).toBe(`${long}\n`);
    expect(pieces.map((p: any) => p.source).join('')).toContain('3.14 at example.com... done.');
    const cjk = splitForTranslation('这是一个很长的句子，用来测试。'.repeat(150));
    expect(cjk.length).toBeGreaterThan(1);
    expect(cjk.every((p: any) => p.source.endsWith('。'))).toBe(true);
  });

  it('keeps nested list indentation, copies table rows, and splits a very long list item', () => {
    const pieces = splitForTranslation('- Fruit\n  - Apple');
    expect(pieces.map((p: any) => splitMarker(p.source).marker)).toEqual(['- ', '  - ']);
    expect(splitForTranslation('| a | b |\n|---|---|').every((p: any) => p.keep)).toBe(true);
    const item = splitForTranslation(`- ${'word '.repeat(500)}\n- two`);
    expect(item.length).toBeGreaterThan(2);
    expect(item.every((p: any) => p.source.length <= 1200)).toBe(true);
  });

  it('finishes a job saved before gaps were kept, without printing "undefined"', () => {
    const old = { title: 't', from: null, to: 'x', pieces: [{ source: 'a', done: 'A' }, { source: 'b', done: 'B' }] };
    expect(assemble(old)).toBe('A\n\nB\n');
  });
});

it('says when code or table lines were copied untranslated', async () => {
  const { call } = setup();
  const job = await call('translate_start', { to: 'German', text: 'Hello.\n\n| a | b |\n|---|---|' });
  await call('translate_step', { id: job.result.id });
  expect((await call('translate_finish', { id: job.result.id })).result.note).toMatch(/2 code or table lines were copied as they are/);
});
