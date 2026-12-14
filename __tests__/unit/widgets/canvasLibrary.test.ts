import { cleanName, exportText, importText, MAX_SAVED, withSaved } from '../../../src/widgets/canvas/canvasLibrary';
import { DEFAULT_CANVAS } from '../../../src/widgets/canvas/canvasDesign';

describe('canvas library', () => {
  it('saves under a tidy name and replaces one of the same name', () => {
    const one = withSaved([], { name: '  Morning   board ', design: DEFAULT_CANVAS }, 1);
    expect(Array.isArray(one) && one[0].name).toBe('Morning board');
    const two = withSaved(one as never, { name: 'morning board', design: DEFAULT_CANVAS }, 2);
    expect(Array.isArray(two) && two.length).toBe(1);
    expect(Array.isArray(two) && two[0].savedAt).toBe(2);
  });

  it('refuses an empty name and a full list', () => {
    expect(cleanName('   ')).toBeNull();
    expect(typeof withSaved([], { name: ' ', design: DEFAULT_CANVAS }, 1)).toBe('string');
    const full = Array.from({ length: MAX_SAVED }, (_, i) => ({ name: `d${i}`, design: DEFAULT_CANVAS, savedAt: i }));
    expect(typeof withSaved(full, { name: 'another', design: DEFAULT_CANVAS }, 1)).toBe('string');
    expect(Array.isArray(withSaved(full, { name: 'd3', design: DEFAULT_CANVAS }, 1))).toBe(true);
  });

  it('reads back what it shares, and a bare design', () => {
    const shared = importText(exportText('Clock', DEFAULT_CANVAS));
    expect(typeof shared !== 'string' && shared.name).toBe('Clock');
    expect(typeof shared !== 'string' && shared.design.layers.length).toBe(DEFAULT_CANVAS.layers.length);
    const bare = importText(JSON.stringify(DEFAULT_CANVAS));
    expect(typeof bare !== 'string' && bare.name).toBe(DEFAULT_CANVAS.name);
    const unnamed = importText(JSON.stringify({ ...DEFAULT_CANVAS, name: undefined }));
    expect(typeof unnamed !== 'string' && unnamed.name).toBeTruthy();
  });

  it('turns away text that is not a design', () => {
    expect(importText('hello')).toBe('That text is not a widget design.');
    expect(importText('{"a":1}')).toBe('That text is not a widget design.');
    expect(importText('null')).toBe('That text is not a widget design.');
  });
});
