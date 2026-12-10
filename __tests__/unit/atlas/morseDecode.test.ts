import { fromMorse, toMorse } from '../../../src/atlasTools/morse';

describe('morse decode', () => {
  it('SOS encodes to ... --- ... and decodes back', () => {
    expect(toMorse('SOS')).toBe('... --- ...');
    expect(fromMorse('... --- ...')).toBe('SOS');
  });

  it('round-trips words and digits and marks unknown groups', () => {
    expect(fromMorse(toMorse('HELP 911'))).toBe('HELP 911');
    expect(fromMorse('.... . .-.. .-.. --- / ........')).toBe('HELLO ?');
  });
});
