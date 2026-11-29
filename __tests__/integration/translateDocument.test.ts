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
  expect(job.result).toMatchObject({ pieces: 4, to: 'Spanish' });
  const step = await call('translate_step', { id: job.result.id });
  expect(step.result).toEqual({ done: 4, total: 4, finished: true });
  const out = await call('translate_finish', { id: job.result.id });
  const text = JSON.parse(store.getState().get(out.result.documentId).data).text;
  expect(text).toContain('# [Spanish] Plan');
  expect(text).toContain('[Spanish] First paragraph here.');
  expect(text).toContain('Last paragraph.');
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
  expect(pieces.every((p: string) => p.length <= 1200)).toBe(true);
  expect(pieces.join(' ')).toBe(long);
  const { call } = setup();
  expect((await call('translate_start', { to: 'Klingonish', text: 'x' })).error).toMatch(/do not know the language/);
  expect((await call('translate_start', { to: 'Spanish' })).error).toMatch(/documentId or some text/);
});
