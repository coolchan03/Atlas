import { WHATS_NEW_RELEASES } from '../../src/services/whatsNew';

describe('0.614 what is new text', () => {
  it('mentions shapes, saving drawings and asking the vision model about a picture', () => {
    const release = WHATS_NEW_RELEASES.find((r) => r.version === '0.614');
    expect(release).toBeTruthy();
    const text = release!.highlights.join(' ');
    expect(text).toMatch(/shapes/i);
    expect(text).toMatch(/Save drawings to the gallery/i);
    expect(text).toMatch(/loaded vision model/i);
  });
});
