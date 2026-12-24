import { matchVisualPoint, parseVisualLines, visualWords } from '../../../src/services/browser/visualLocator';

describe('screenshot OCR locator (L02)', () => {
  const lines = [
    { text: 'Save changes to this order', left: 0.1, top: 0.1, width: 0.6, height: 0.05 },
    { text: 'Save changes', left: 0.2, top: 0.4, width: 0.3, height: 0.05 },
    { text: 'Cancel', left: 0.6, top: 0.4, width: 0.2, height: 0.05 },
    { text: 'CAFÉ menu', left: 0.1, top: 0.7, width: 0.25, height: 0.04 },
  ];

  it('finds an exact control and returns its center in screenshot pixels', () => {
    expect(matchVisualPoint('Save changes', lines, { width: 400, height: 800 })).toEqual({ x: 140, y: 340 });
  });

  it('prefers the exact phrase over a longer line that starts with the same words', () => {
    expect(matchVisualPoint('Save changes', lines, { width: 1000, height: 1000 })).toEqual({ x: 350, y: 425 });
    expect(matchVisualPoint('Cancel order', lines, { width: 400, height: 800 })).toBeNull();
    expect(matchVisualPoint('Save', lines, { width: 400, height: 800 })).toEqual({ x: 140, y: 340 });
  });

  it('matches words regardless of case, accents and punctuation', () => {
    expect(visualWords('  Café, MENU! ')).toEqual(['cafe', 'menu']);
    expect(matchVisualPoint('cafe', lines, { width: 800, height: 1000 })).toEqual({ x: 180, y: 720 });
  });

  it('returns null for an empty query, unknown words or unusable screenshot size', () => {
    expect(matchVisualPoint('', lines, { width: 400, height: 800 })).toBeNull();
    expect(matchVisualPoint('Place order', lines, { width: 400, height: 800 })).toBeNull();
    expect(matchVisualPoint('Cancel', lines, { width: 0, height: 800 })).toBeNull();
    expect(matchVisualPoint('Cancel', lines, { width: 400, height: Number.NaN })).toBeNull();
  });

  it('drops malformed OCR pieces and clamps a box that reaches past the edge', () => {
    const parsed = parseVisualLines([
      { text: '', left: 0.1, top: 0.1, width: 0.2, height: 0.1 },
      { text: 'Bad', left: -0.2, top: 0.1, width: 0.2, height: 0.1 },
      { text: 'Zero', left: 0.2, top: 0.2, width: 0, height: 0.1 },
      { text: 'Overflow', left: 0.9, top: 0.5, width: 0.2, height: 0.1 },
      null,
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ text: 'Overflow', left: 0.9, top: 0.5 });
    expect(parsed[0].width).toBeCloseTo(0.1);
    expect(parsed[0].height).toBeCloseTo(0.1);
    expect(parseVisualLines('not a list')).toEqual([]);
    expect(matchVisualPoint('Overflow', parsed, { width: 400, height: 800 })).toEqual({ x: 380, y: 440 });
  });
});
