/** Local benchmark for token saving: each fixture reports savings, exact fidelity and expected behavior. */
import {
  TOKEN_REDUCTION_FIXTURES,
  benchmarkTokenReduction,
  compactToolOutput,
  decodeToon,
} from '../../../src/services/tokenReduction';

describe('token reduction benchmark', () => {
  it('passes every fixture with exact fidelity and real savings on safe data', () => {
    const report = benchmarkTokenReduction();
    expect(report.items.length).toBe(TOKEN_REDUCTION_FIXTURES.length);
    expect(report.allPreserved).toBe(true);
    expect(report.allPassed).toBe(true);
    expect(report.items.find((item) => !item.preserved)).toBeUndefined();
    expect(report.changedCount).toBeGreaterThanOrEqual(4);
    expect(report.totalSavedChars).toBeGreaterThan(0);
    expect(report.totalSavedRatio).toBeGreaterThan(0);
    for (const item of report.items) {
      expect(item.changed).toBe(item.expectedChanged);
      expect(item.changedAsExpected).toBe(true);
      expect(item.preserved).toBe(true);
      expect(item.originalChars).toBeGreaterThan(0);
    }
  });

  it('reports large savings for uniform JSON and repeated log lines without changing values', () => {
    const report = benchmarkTokenReduction();
    const json = report.items.find((item) => item.id === 'uniform-json')!;
    expect(json.format).toBe('toon');
    expect(json.savedChars).toBeGreaterThan(100);
    expect(json.savedRatio).toBeGreaterThan(0.25);
    const log = report.items.find((item) => item.id === 'repeated-log')!;
    expect(log.format).toBe('repeated-lines');
    expect(log.savedRatio).toBeGreaterThan(0.8);
    const fixture = TOKEN_REDUCTION_FIXTURES.find((item) => item.id === 'uniform-json')!;
    const original = JSON.parse(fixture.input);
    const result = compactToolOutput(fixture.input);
    expect(decodeToon(result.text)).toEqual(original);
  });

  it('keeps every protected fixture exact and lists the guard reasons', () => {
    const report = benchmarkTokenReduction();
    const protectedItems = report.items.filter((item) => item.category === 'protected');
    expect(protectedItems.map((item) => item.id)).toEqual(['fenced-code', 'source-code', 'legal-tax', 'financial-figures', 'citations']);
    expect(report.protectedCount).toBe(protectedItems.length);
    for (const item of protectedItems) {
      expect(item.changed).toBe(false);
      expect(item.savedChars).toBe(0);
      expect(item.reasons.length).toBeGreaterThan(0);
      expect(item.preserved).toBe(true);
    }
  });

  it('marks a fixture as failed when the change differs from what is expected', () => {
    const base = TOKEN_REDUCTION_FIXTURES.find((item) => item.id === 'repeated-log')!;
    const wrong = { ...base, id: 'wrong-expectation', expectedChanged: false };
    const report = benchmarkTokenReduction([wrong]);
    expect(report.items[0].preserved).toBe(true);
    expect(report.items[0].changedAsExpected).toBe(false);
    expect(report.allPreserved).toBe(true);
    expect(report.allPassed).toBe(false);
  });

  it('gives the same result on repeated runs (no model, network or storage)', () => {
    expect(benchmarkTokenReduction()).toEqual(benchmarkTokenReduction());
  });
});
