/** Each chapter yields one slide-ready outline entry. */
import { chapterOutline } from '../../../src/topics/chapterOutline';
import type { Chapter } from '../../../src/topics/chapters';

describe('chapterOutline', () => {
  it('yields one outline entry per chapter', () => {
    const chapters: Chapter[] = [
      { number: 1, title: 'Leases', size: 4000, subject: 'Leases', lead: 'A lease gives the tenant the right to use property. It lasts a set term.', firstPage: 3, lastPage: 9 },
      { number: 2, title: 'Liabilities', size: 2500 },
      { number: 3, title: '', size: 1500 },
    ];
    const outline = chapterOutline(chapters);
    expect(outline).toHaveLength(chapters.length);
    expect(outline.map((e) => e.chapter)).toEqual([1, 2, 3]);
    expect(outline[0].slide).toEqual({
      layout: 'section',
      title: 'Chapter 1: Leases',
      subtitle: 'Leases',
      bullets: ['A lease gives the tenant the right to use property.', 'Pages 3 to 9'],
    });
    expect(outline[2].slide.title).toBe('Chapter 3');
  });
});
