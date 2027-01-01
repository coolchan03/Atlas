import vm from 'node:vm';
import {
  DEFAULT_DRAW_COLOUR, DEFAULT_SHAPE_FILL, DRAW_COLOURS, DRAW_EMOJIS, DRAW_SIZES, DRAW_TOOLS,
  askDrawingPrompt, cleanChangeRequest, cleanDrawingText, describeDrawingPrompt, improveDrawingPrompt, isDrawingColour,
} from '../../../src/photo/drawing';
import { EDITOR_MAX_SIDE, editorPage, parseEditorMessage } from '../../../src/photo/editorPage';

describe('drawing studio choices and prompts', () => {
  it('offers valid, distinct drawing colours and tools', () => {
    expect(DRAW_COLOURS.length).toBeGreaterThan(4);
    expect(new Set(DRAW_COLOURS.map((c) => c.id)).size).toBe(DRAW_COLOURS.length);
    expect(new Set(DRAW_COLOURS.map((c) => c.value)).size).toBe(DRAW_COLOURS.length);
    for (const colour of DRAW_COLOURS) {
      expect(isDrawingColour(colour.value)).toBe(true);
      expect(colour.label.length).toBeGreaterThan(1);
    }
    expect(DRAW_TOOLS.map((t) => t.id)).toEqual(['draw', 'paintfill', 'eraser', 'line', 'rect', 'ellipse', 'triangle']);
    expect(DEFAULT_SHAPE_FILL).toBe(false);
    expect(DRAW_SIZES.length).toBeGreaterThan(1);
    expect(DRAW_EMOJIS.length).toBeGreaterThan(5);
    expect(DRAW_EMOJIS.every((e) => e.trim().length > 0)).toBe(true);
    expect(DEFAULT_DRAW_COLOUR).toBe(DRAW_COLOURS[0].value);
  });

  it('accepts only hex drawing colours', () => {
    expect(isDrawingColour('#a1B2c3')).toBe(true);
    expect(isDrawingColour('red')).toBe(false);
    expect(isDrawingColour('#123')).toBe(false);
    expect(isDrawingColour('#1234567')).toBe(false);
    expect(isDrawingColour('')).toBe(false);
    expect(isDrawingColour('red;background:blue')).toBe(false);
  });

  it('trims and caps a change request', () => {
    expect(cleanChangeRequest('  add   a  sun  ')).toBe('add a sun');
    expect(cleanChangeRequest(undefined as unknown as string)).toBe('');
    expect(cleanChangeRequest('x'.repeat(900)).length).toBe(500);
  });

  it('cleans model text for the description', () => {
    expect(cleanDrawingText(' thinkinghidden plan</think> **A red house**\n\n\n\nwith a blue door.')).toBe('A red house\n\nwith a blue door.');
    expect(cleanDrawingText(undefined as unknown as string)).toBe('');
    expect(cleanDrawingText('y'.repeat(1200)).length).toBe(800);
  });

  it('asks the vision model to describe only what is in the drawing', () => {
    const prompt = describeDrawingPrompt();
    expect(prompt).toMatch(/drawing or sketch/i);
    expect(prompt).toMatch(/only what is really in the picture/i);
  });

  it('builds a prompt that sends the picture to the loaded vision model', () => {
    const feedback = askDrawingPrompt();
    expect(feedback).toMatch(/Look only at what is visible/);
    expect(feedback).toMatch(/ideas to improve/i);
    expect(feedback).not.toMatch(/image model/i);
    const asked = askDrawingPrompt('  is the house straight?  ');
    expect(asked).toContain("Answer the person's question about it: is the house straight?");
    expect(askDrawingPrompt('x'.repeat(900)).length).toBeLessThan(700);
  });

  it('builds an improve prompt with the requested change and the description', () => {
    const prompt = improveDrawingPrompt('  make it a watercolour painting ', 'A house with a red roof. Two windows.');
    expect(prompt).toContain('A house with a red roof. Two windows.');
    expect(prompt).toContain('Change it so: make it a watercolour painting.');
    expect(prompt).toMatch(/main layout and shapes/i);
    expect(prompt.length).toBeLessThanOrEqual(1400);
  });

  it('still builds an improve prompt without a description, and with no change request', () => {
    const noSeen = improveDrawingPrompt('add a boat');
    expect(noSeen).not.toMatch(/The drawing shows/);
    expect(noSeen).toContain('Change it so: add a boat.');
    const noChange = improveDrawingPrompt('   ');
    expect(noChange).not.toMatch(/Change it so/);
    expect(noChange).toMatch(/cleaner and more complete/);
  });

  it('caps a very long prompt', () => {
    const prompt = improveDrawingPrompt('x'.repeat(700), 'y'.repeat(1000));
    expect(prompt.length).toBe(1400);
  });
});

describe('editor page and messages', () => {
  it('parses the page messages and refuses junk', () => {
    expect(parseEditorMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseEditorMessage('{"type":"export","dataUrl":"data:image/png;base64,AA"}')).toEqual({ type: 'export', dataUrl: 'data:image/png;base64,AA' });
    expect(parseEditorMessage('{"type":"draft-edit","image":"a","mask":"b"}')).toEqual({ type: 'draft-edit', image: 'a', mask: 'b' });
    expect(parseEditorMessage('{"type":"error","message":"bad"}')).toEqual({ type: 'error', message: 'bad' });
    expect(parseEditorMessage('{"type":"state","selected":false,"canUndo":false,"canRedo":false,"width":0,"height":0}')).toMatchObject({ type: 'state', width: 0 });
    expect(parseEditorMessage('not json')).toBeNull();
    expect(parseEditorMessage('{"type":3}')).toBeNull();
    expect(parseEditorMessage('null')).toBeNull();
  });

  it('builds a page with a strict policy, safe accent, and the full drawing API', () => {
    const html = editorPage('#101010', '#22aa88');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('img-src data: blob:');
    expect(html).toContain('<canvas id="view"></canvas>');
    expect(html).toContain(`const MAX = ${EDITOR_MAX_SIDE};`);
    expect(html).toContain('const ACCENT = "#22aa88";');
    for (const name of ['newCanvas', 'addLayer', 'deleteLayer', 'selectLayer', 'addImage', 'addEmoji', 'resizeSticker', 'removeSticker', 'colour', 'paintBrush', 'shapeFill', 'draftForModel', 'repaint', 'applyRepaint']) {
      expect(html).toContain(name);
    }
    // The page must not load anything from the network.
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('contains script that compiles without syntax errors', () => {
    const html = editorPage('#000000', '#ffffff');
    const start = html.indexOf('<script>') + '<script>'.length;
    const end = html.lastIndexOf('</script>');
    expect(end).toBeGreaterThan(start);
    const script = html.slice(start, end);
    expect(() => new vm.Script(script)).not.toThrow();
    expect(script).not.toContain('</script>');
  });
});
