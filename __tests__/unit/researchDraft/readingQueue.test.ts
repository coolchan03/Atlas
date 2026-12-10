import { enqueueReading, notesFromHighlights, nextQueued } from '../../../src/researchDraft/readingQueue';

describe('reading queue notes', () => {
  it('keeps the page number of a note and checks its quote on that page', () => {
    const item = { id: 'pdf-1', projectId: 'proj-a', title: 'Memory study', kind: 'pdf' as const, status: 'queued' as const };
    const queue = enqueueReading(enqueueReading([], item), item);
    expect(queue).toHaveLength(1);
    expect(nextQueued(queue)?.id).toBe('pdf-1');

    const pages = [
      { page: 6, text: 'Methods and sample.' },
      { page: 7, text: 'Recall improved\n  after  sleep in all groups.' },
    ];
    const [note] = notesFromHighlights(item, pages, [
      { page: 7, quote: 'recall improved after sleep', comment: 'main result' },
    ]);
    expect(note.page).toBe(7);
    expect(note.quoteFound).toBe(true);
    expect(note.projectId).toBe('proj-a');
  });
});
