/** Unit checks for comparison fixtures, answer checks, speed/memory maths, verdicts and model picks. */
import { BUILTIN_FIXTURES, canAddCustomFixture, capPrompt, clampMaxTokens, DEFAULT_FIXTURE_TOKENS, describeCheck, makeCustomFixture, MAX_FIXTURE_TOKENS, MAX_FIXTURES, MIN_FIXTURE_TOKENS } from '../../../src/modelCompare/fixtures';
import { checkFixtureAnswer, parseJsonObject } from '../../../src/modelCompare/scoring';
import { estimateRamGB, estimateTokenCount, formatBytes, formatDuration, formatGb, formatSpeed, resolveSpeed, summarizeSpeed } from '../../../src/modelCompare/metrics';
import { canCompare, chooseModel, toCompareModel } from '../../../src/modelCompare/models';
import type { CompareFixture, CompareModel, FixtureResult } from '../../../src/modelCompare/types';

const fixture = (id: string): CompareFixture => BUILTIN_FIXTURES.find((f) => f.id === id) as CompareFixture;

const model = (overrides: Partial<CompareModel> = {}): CompareModel => ({
  id: 'm1', name: 'Model One', fileName: 'model-one.gguf', fileSizeBytes: 4 * 1024 ** 3, quantization: 'Q4_K_M', engine: 'llama', ...overrides,
});

const result = (overrides: Partial<FixtureResult> = {}): FixtureResult => ({
  fixtureId: 'f', fixtureTitle: 'F', prompt: 'p', text: 'ok', check: { status: 'pass', reason: '' },
  wallMs: 1000, tokensPerSecond: 10, speedEstimated: false, tokensEstimated: false, ...overrides,
});

describe('comparison fixtures', () => {
  it('ships at least four fixed prompts with deterministic checks', () => {
    expect(BUILTIN_FIXTURES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(BUILTIN_FIXTURES.map((f) => f.id)).size).toBe(BUILTIN_FIXTURES.length);
    expect(BUILTIN_FIXTURES.every((f) => f.builtIn && f.prompt.length > 10 && f.maxTokens <= MAX_FIXTURE_TOKENS)).toBe(true);
    const kinds = BUILTIN_FIXTURES.map((f) => f.check.kind);
    expect(kinds).toEqual(expect.arrayContaining(['contains-any', 'numeric', 'json-fields', 'tool-call']));
    expect(kinds).not.toContain('manual');
  });

  it('clamps tokens, caps prompts and builds custom fixtures with manual or expected checks', () => {
    expect(clampMaxTokens(NaN)).toBe(DEFAULT_FIXTURE_TOKENS);
    expect(clampMaxTokens(-5)).toBe(MIN_FIXTURE_TOKENS);
    expect(clampMaxTokens(9999)).toBe(MAX_FIXTURE_TOKENS);
    expect(capPrompt('  hello\n\tworld  ')).toBe('hello world');
    expect(capPrompt('x'.repeat(2000)).length).toBe(1000);
    const manual = makeCustomFixture({ id: 'c1', title: '  My   prompt ', prompt: 'Say something' });
    expect(manual).toMatchObject({ id: 'c1', title: 'My prompt', builtIn: false, check: { kind: 'manual' } });
    const expected = makeCustomFixture({ id: 'c2', title: '', prompt: 'Say banana', expected: ' banana ' });
    expect(expected.title).toBe('My prompt');
    expect(expected.check).toEqual({ kind: 'contains-any', expected: ['banana'] });
    expect(describeCheck(manual.check)).toMatch(/Manual review/);
    expect(describeCheck(fixture('arithmetic').check)).toContain('391');
    expect(describeCheck(fixture('instruction-json').check)).toContain('status=ok');
  });

  it('allows a custom prompt only when it has text and the list has room', () => {
    expect(canAddCustomFixture([], '  ')).toBe(false);
    expect(canAddCustomFixture([], 'A real prompt')).toBe(true);
    const full = Array.from({ length: MAX_FIXTURES }, (_, i) => makeCustomFixture({ id: `c${i}`, title: 'T', prompt: 'P' }));
    expect(canAddCustomFixture(full, 'One more')).toBe(false);
  });
});

describe('answer checks', () => {
  it('passes and fails the fixed checks on clear answers', () => {
    expect(checkFixtureAnswer(fixture('factual-capital'), 'Canberra').status).toBe('pass');
    expect(checkFixtureAnswer(fixture('factual-capital'), 'Sydney').status).toBe('fail');
    expect(checkFixtureAnswer(fixture('factual-capital'), '').status).toBe('fail');
    expect(checkFixtureAnswer(fixture('arithmetic'), '391').status).toBe('pass');
    expect(checkFixtureAnswer(fixture('arithmetic'), 'The answer is 400.').status).toBe('fail');
    expect(checkFixtureAnswer(fixture('arithmetic'), '391.0').status).toBe('pass');
    expect(checkFixtureAnswer(fixture('logic'), 'Yes, this bird is a raven.').status).toBe('pass');
    expect(checkFixtureAnswer(fixture('logic'), 'No').status).toBe('fail');
  });

  it('reads JSON with or without a code fence and checks fields and tool calls', () => {
    expect(parseJsonObject('```json\n{"status":"ok","count":3}\n```')).toEqual({ status: 'ok', count: 3 });
    expect(parseJsonObject('not json')).toBeNull();
    const json = fixture('instruction-json');
    expect(checkFixtureAnswer(json, '{"status":"ok","count":3}').status).toBe('pass');
    expect(checkFixtureAnswer(json, '{"status":"ok","count":3,"extra":true}').status).toBe('pass');
    expect(checkFixtureAnswer(json, '{"status":"ok","count":4}').status).toBe('fail');
    expect(checkFixtureAnswer(json, '{"status":"bad"}').status).toBe('fail');
    expect(checkFixtureAnswer(json, 'status ok count 3').status).toBe('fail');
    const tool = fixture('structured-tool');
    expect(checkFixtureAnswer(tool, '{"tool":"calculator","arguments":{"expression":"6 * 7"}}').status).toBe('pass');
    expect(checkFixtureAnswer(tool, '{"tool":"calculator","arguments":{"expression":"6×7"}}').status).toBe('pass');
    expect(checkFixtureAnswer(tool, '{"tool":"search","arguments":{"expression":"6*7"}}').status).toBe('fail');
    expect(checkFixtureAnswer(tool, '{"tool":"calculator","arguments":{}}').status).toBe('fail');
    expect(checkFixtureAnswer(tool, '{"tool":"calculator"}').status).toBe('fail');
  });

  it('keeps open answers as manual review and checks a custom expected phrase as whole words', () => {
    const manual = makeCustomFixture({ id: 'm', title: 'Open', prompt: 'Explain gravity' });
    expect(checkFixtureAnswer(manual, 'Anything')).toEqual({ status: 'manual', reason: expect.stringContaining('judge') });
    const expected = makeCustomFixture({ id: 'e', title: 'Word', prompt: 'Say cat', expected: 'cat' });
    expect(checkFixtureAnswer(expected, 'A cat sits.').status).toBe('pass');
    expect(checkFixtureAnswer(expected, 'A caterpillar sits.').status).toBe('fail');
    expect(checkFixtureAnswer(expected, 'No animal here.').status).toBe('fail');
  });
});

describe('speed and memory metrics', () => {
  it('uses measured speed first, measured time next, and labels text estimates', () => {
    expect(resolveSpeed({ text: 'hello', tokensPerSecond: 12.34, completionTokens: 3, wallMs: 500 })).toEqual({ tokensPerSecond: 12.3, speedEstimated: false, tokensEstimated: false });
    expect(resolveSpeed({ text: 'hello', completionTokens: 20, wallMs: 2000 })).toEqual({ tokensPerSecond: 10, speedEstimated: false, tokensEstimated: false });
    const est = resolveSpeed({ text: 'a'.repeat(40), wallMs: 1000 });
    expect(est).toEqual({ tokensPerSecond: 10, speedEstimated: true, tokensEstimated: true });
    expect(resolveSpeed({ text: '', wallMs: 1000 }).tokensPerSecond).toBe(0);
    expect(estimateTokenCount('')).toBe(0);
    expect(estimateTokenCount('1234')).toBe(1);
  });

  it('estimates RAM with the shared backend overhead multiplier and says when size is unknown', () => {
    expect(estimateRamGB(model({ fileSizeBytes: 4 * 1024 ** 3 }), 'cpu')).toBe(6);
    expect(estimateRamGB(model({ fileSizeBytes: 4 * 1024 ** 3 }), 'CPU (llama)')).toBe(6);
    expect(estimateRamGB(model({ fileSizeBytes: 4 * 1024 ** 3 }), 'gpu')).toBe(8.8);
    expect(estimateRamGB(model({ fileSizeBytes: 4 * 1024 ** 3 }), 'GPU (opencl)')).toBe(8.8);
    expect(estimateRamGB(model({ fileSizeBytes: 4 * 1024 ** 3 }))).toBe(6);
    expect(estimateRamGB(model({ fileSizeBytes: 0 }))).toBe(0);
  });

  it('formats numbers plainly and averages only screens with speed', () => {
    expect(formatDuration(450)).toBe('450 ms');
    expect(formatDuration(2340)).toBe('2.34 s');
    expect(formatDuration(NaN)).toBe('not measured');
    expect(formatSpeed(0, false)).toBe('not measured');
    expect(formatSpeed(9.24, false)).toBe('9.2 tokens/s');
    expect(formatSpeed(9.24, true)).toBe('9.2 tokens/s (estimate)');
    expect(formatGb(0)).toBe('unknown');
    expect(formatGb(6.5)).toBe('6.50 GB');
    expect(formatBytes(0)).toBe('size unknown');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.00 GB');
    expect(formatBytes(512 * 1024 ** 2)).toBe('512 MB');
    expect(summarizeSpeed([result({ tokensPerSecond: 10 }), result({ tokensPerSecond: 20, speedEstimated: true }), result({ error: 'x', tokensPerSecond: 100 })])).toEqual({ average: 15, estimated: true });
    expect(summarizeSpeed([])).toEqual({ average: 0, estimated: false });
  });
});

describe('model picks', () => {
  it('never puts the same model on both sides and cleans model facts for reports', () => {
    expect(chooseModel({ a: null, b: null }, 'a', 'm1')).toEqual({ a: 'm1', b: null });
    expect(chooseModel({ a: 'm1', b: null }, 'b', 'm1')).toEqual({ a: null, b: 'm1' });
    expect(canCompare({ a: 'm1', b: 'm2' })).toBe(true);
    expect(canCompare({ a: 'm1', b: 'm1' })).toBe(false);
    expect(canCompare({ a: 'm1', b: null })).toBe(false);
    const facts = toCompareModel({ id: 'm1', name: 'One', fileName: 'one.gguf', filePath: '/secret/path/one.gguf', fileSize: 123, quantization: 'Q4_0', engine: 'llama', author: 'x', downloadedAt: 'now' } as never);
    expect(facts).toEqual({ id: 'm1', name: 'One', fileName: 'one.gguf', fileSizeBytes: 123, quantization: 'Q4_0', engine: 'llama' });
    expect(JSON.stringify(facts)).not.toContain('/secret/path');
  });
});
