/** Hypothesis Lab protocol rules: required fields, locking, revisions, defaults and config checks. */
import {
  configErrors, defaultEvalConfig, lockProtocol, missingProtocolFields, normalizeDraft, protocolChanged,
  protocolComplete, PROTOCOL_FIELDS,
} from '../../../src/hypothesis/protocol';
import { blankDraft, KIND_LABELS, PROTOCOL_TEMPLATES, templateFor } from '../../../src/hypothesis/templates';
import { parseDataset } from '../../../src/hypothesis/dataset';
import type { EvalConfig, ProtocolDraft } from '../../../src/hypothesis/types';

const COMPLETE: ProtocolDraft = {
  title: 'Spread test', kind: 'trading', hypothesis: 'Wider spread predicts higher returns.', prediction: 'Model beats naive.',
  population: 'US index monthly', timePeriod: '2000 to 2024', dataSources: 'Own CSV, CC0', baseline: 'ridge', successCriteria: 'RMSE below naive.',
};

const dataset = (() => {
  const parsed = parseDataset({ text: 'date,spread,mom,ret,event\n2024-01-01,1,2,0.01,1\n2024-02-01,2,1,0.02,0\n2024-03-01,3,0,0.03,1\n2024-04-01,4,1,0.04,1\n' });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.dataset;
})();

describe('protocol templates and fields', () => {
  it('offers starter protocols for trading, macro and valuation with every required field', () => {
    expect(new Set(PROTOCOL_TEMPLATES.map((t) => t.kind))).toEqual(new Set(['trading', 'macro', 'valuation']));
    for (const template of PROTOCOL_TEMPLATES) {
      expect(protocolComplete(template.draft)).toBe(true);
      expect(template.draft.title).toBe(template.title);
      expect(template.draft.kind).toBe(template.kind);
    }
    expect(templateFor('term-spread')?.title).toMatch(/Term spread/);
    expect(templateFor('missing')).toBeUndefined();
    expect(Object.keys(KIND_LABELS)).toEqual(['trading', 'macro', 'valuation']);
    expect(PROTOCOL_FIELDS.map((f) => f.key)).toContain('successCriteria');
    expect(blankDraft().title).toBe('');
    expect(blankDraft('macro').kind).toBe('macro');
    const missing = missingProtocolFields(blankDraft());
    expect(missing).toHaveLength(PROTOCOL_FIELDS.length);
    expect(protocolComplete(blankDraft())).toBe(false);
  });

  it('normalizes spaces and catches any changed field', () => {
    const normalized = normalizeDraft({ ...COMPLETE, title: '  Spread   test  ', hypothesis: ' line one\nline two ' });
    expect(normalized.title).toBe('Spread test');
    expect(normalized.hypothesis).toBe('line one line two');
    expect(protocolChanged(COMPLETE, normalizeDraft(COMPLETE))).toBe(false);
    expect(protocolChanged(COMPLETE, normalized)).toBe(true);
    expect(protocolChanged(COMPLETE, { ...COMPLETE, prediction: 'Other' })).toBe(true);
  });
});

describe('locking and revisions', () => {
  it('refuses an incomplete protocol with the missing field names', () => {
    const result = lockProtocol({ draft: { ...COMPLETE, title: '', prediction: ' ' }, now: '2026-01-01T00:00:00.000Z' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Title/);
      expect(result.error).toMatch(/Testable prediction/);
    }
  });

  it('locks version 1 and makes version 2 with a revision link when words change', () => {
    const first = lockProtocol({ draft: COMPLETE, now: '2026-01-01T00:00:00.000Z' });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.protocol.version).toBe(1);
    expect(first.protocol.lockedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(first.protocol.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(first.protocol.revisedFrom).toBeUndefined();
    const second = lockProtocol({ draft: { ...COMPLETE, prediction: 'Changed prediction.' }, previous: first.protocol, now: '2026-02-01T00:00:00.000Z' });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.protocol.version).toBe(2);
    expect(second.protocol.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(second.protocol.revisedFrom).toBe(first.protocol.id);
    expect(second.protocol.prediction).toBe('Changed prediction.');
    const same = lockProtocol({ draft: { ...COMPLETE, prediction: 'Changed prediction.' }, previous: second.protocol, now: '2026-03-01T00:00:00.000Z', nonce: 'x' });
    expect(same.ok && same.protocol.version).toBe(3);
  });
});

describe('evaluation defaults and checks', () => {
  const config = (): EvalConfig => ({ ...defaultEvalConfig(dataset, 'ridge') });

  it('picks the target, features, date and availability columns from the table', () => {
    const picked = defaultEvalConfig(dataset, 'ridge');
    expect(picked.target).toBe('ret');
    expect(picked.features).toEqual(['spread', 'mom', 'event']);
    expect(picked.dateColumn).toBe('date');
    expect(picked.availabilityColumn).toBeUndefined();
    expect(picked).toMatchObject({ baseline: 'ridge', walkForward: true, trainFraction: 0.6, validationFraction: 0.2, movingAverageWindow: 3, ridgeAlpha: 1, costBps: 5, slippageBps: 5 });
    expect(configErrors(dataset, { ...config(), dateColumn: undefined })).toHaveLength(0);
    const futureData = parseDataset({ text: 'date,spread,next_ret,ret\n2024-01-01,1,2,0.1\n2024-02-01,2,3,0.2\n2024-03-01,3,4,0.3\n2024-04-01,4,5,0.4\n' });
    expect(futureData.ok && defaultEvalConfig(futureData.dataset, 'ridge').features).toEqual(['spread', 'next_ret']);
    expect(futureData.ok && configErrors(futureData.dataset, defaultEvalConfig(futureData.dataset, 'ridge')).join(' ')).toMatch(/looks like future information/);
    expect(defaultEvalConfig(dataset, 'naive').baseline).toBe('naive');
  });

  it('names each config problem clearly', () => {
    expect(configErrors(dataset, { ...config(), target: '' })).toContain('Pick a target column.');
    expect(configErrors(dataset, { ...config(), target: 'date' })).toContain('The target column must be numeric.');
    expect(configErrors(dataset, { ...config(), features: [] })).toContain('Pick at least one numeric feature column.');
    expect(configErrors(dataset, { ...config(), features: ['ret'] })).toContain('The target column cannot also be a feature.');
    expect(configErrors(dataset, { ...config(), features: ['spread', 'spread'] })).toContain('Each feature column can be used once.');
    expect(configErrors(dataset, { ...config(), features: ['ghost'] })).toContain('Feature column "ghost" is not in the data.');
    expect(configErrors(dataset, { ...config(), features: ['next_ret'] }).join(' ')).toMatch(/looks like future information/);
    expect(configErrors(dataset, { ...config(), dateColumn: 'spread' }).join(' ')).toMatch(/time column must contain dates/i);
    expect(configErrors(dataset, { ...config(), availabilityColumn: 'spread' }).join(' ')).toMatch(/availability column must contain dates/i);
    expect(configErrors(dataset, { ...config(), trainFraction: 0.8, validationFraction: 0.2 }).join(' ')).toMatch(/leave room for a holdout/);
    expect(configErrors(dataset, { ...config(), trainFraction: 0 }).join(' ')).toMatch(/leave room for a holdout/);
    expect(configErrors(dataset, { ...config(), movingAverageWindow: 1.5 }).join(' ')).toMatch(/whole number/);
    expect(configErrors(dataset, { ...config(), movingAverageWindow: 61 }).join(' ')).toMatch(/whole number/);
    expect(configErrors(dataset, { ...config(), ridgeAlpha: -1 }).join(' ')).toMatch(/Ridge penalty/);
    expect(configErrors(dataset, { ...config(), costBps: -1 }).join(' ')).toMatch(/Costs and slippage/);
    expect(configErrors(dataset, { ...config(), slippageBps: Number.NaN }).join(' ')).toMatch(/Costs and slippage/);
    expect(configErrors(dataset, { ...config(), features: ['event'] }).join(' ')).not.toMatch(/future information/);
    // A real availability column is accepted.
    const withAvail = parseDataset({ text: 'date,spread,ret,available\n2024-01-01,1,0.1,2024-01-01\n2024-02-01,2,0.2,2024-02-01\n2024-03-01,3,0.3,2024-03-01\n' });
    expect(withAvail.ok).toBe(true);
    if (withAvail.ok) {
      const c = defaultEvalConfig(withAvail.dataset, 'linear');
      expect(c.availabilityColumn).toBe('available');
      expect(configErrors(withAvail.dataset, { ...c, features: ['spread'] })).toHaveLength(0);
    }
  });
});
