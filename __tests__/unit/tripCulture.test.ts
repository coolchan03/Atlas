import { cultureNotesFor } from '../../src/language/tripCulture';

describe('cultureNotesFor', () => {
  it('shows the Christmas market and the Frankfurt notes for a December trip to Frankfurt', () => {
    const topics = cultureNotesFor('de-DE', { city: 'Frankfurt', season: 'winter', mode: 'train' }).map((n) => n.topic);
    expect(topics).toEqual(expect.arrayContaining(['Christmas market', 'History', 'Advent', 'Train etiquette']));
  });

  it('leaves out winter and train notes for a summer trip by car', () => {
    const topics = cultureNotesFor('de-DE', { season: 'summer', mode: 'car' }).map((n) => n.topic);
    expect(topics).not.toContain('Advent');
    expect(topics).not.toContain('Train etiquette');
    expect(topics).toContain('Tipping');
  });

  it('gives no notes for a language with no set', () => {
    expect(cultureNotesFor('xx-XX')).toEqual([]);
  });
});
