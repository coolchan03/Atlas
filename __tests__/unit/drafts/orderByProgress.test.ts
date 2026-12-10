import { orderByProgress } from '../../../src/language/orderByProgress';

describe('language order by progress', () => {
  it('puts the furthest-along language first, keeps ties in their original order, and treats missing progress as zero', () => {
    const langs = [{ code: 'de' }, { code: 'fr' }, { code: 'ja' }, { code: 'es' }];
    const out = orderByProgress(langs, { ja: 40, fr: 70, de: 40 });
    expect(out.map((l) => l.code)).toEqual(['fr', 'de', 'ja', 'es']);
  });

  it('ignores progress that is not a finite number', () => {
    const langs = [{ code: 'de' }, { code: 'fr' }];
    expect(orderByProgress(langs, { de: Number.NaN, fr: 1 }).map((l) => l.code)).toEqual(['fr', 'de']);
  });
});
