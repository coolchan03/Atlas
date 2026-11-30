import { composeLayers, layerBudgetChars } from '../../src/services/promptLayers';

describe('prompt layers', () => {
  const big = (n: number) => `\n\n${'x'.repeat(n)}`;
  it('keeps every layer, in order, when they fit', () => {
    const r = composeLayers('BASE', [{ name: 'a', priority: 1, text: '\n\nA' }, { name: 'b', priority: 2, text: '' }, { name: 'c', priority: 3, text: '\n\nC' }], 8192);
    expect(r.text).toBe('BASE\n\nA\n\nC');
    expect(r.dropped).toEqual([]);
  });
  it('drops the least important whole layer first, never a must layer, and never cuts one in the middle', () => {
    const budget = layerBudgetChars(2048);
    const r = composeLayers('BASE', [
      { name: 'note', priority: 100, must: true, text: big(budget) },
      { name: 'skills', priority: 80, text: big(300) },
      { name: 'location', priority: 30, text: big(300) },
    ], 2048);
    expect(r.dropped).toEqual(['location', 'skills']);
    expect(r.text).toContain('x'.repeat(budget));
  });
  it('gives a bigger context a bigger budget', () => {
    expect(layerBudgetChars(8192)).toBeGreaterThan(layerBudgetChars(2048));
  });
});
