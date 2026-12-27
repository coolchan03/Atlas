import { chunkDocument, formatPassage, rankPassages, splitWithOffsets, textDigest, type DocumentIndex } from '../../../src/longrun/largeDocument';
import { runLongJob } from '../../../src/longrun/engine';
import type { LongJob, LongUnit, RunDeps } from '../../../src/longrun/types';

describe('large document offsets and chunk index (A07)', () => {
  it('splits text into ranges that cover every character with exact offsets', () => {
    const text = `${'Paragraph one has some words.\n\n'.repeat(30)}A very long final section ${'word '.repeat(400)}ends here.`;
    const ranges = splitWithOffsets(text, 500);
    expect(ranges.length).toBeGreaterThan(3);
    expect(ranges[0].start).toBe(0);
    expect(ranges[ranges.length - 1].end).toBe(text.length);
    for (let i = 0; i < ranges.length; i += 1) {
      expect(text.slice(ranges[i].start, ranges[i].end)).toBe(ranges[i].text);
      if (i > 0) expect(ranges[i].start).toBeGreaterThanOrEqual(ranges[i - 1].end);
    }
    // Whitespace at cut points may be dropped, but every non-space character is kept in order.
    expect(ranges.map((r) => r.text).join('').replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''));
  });

  it('finds a fact near the end of a large document and cites the document, part and character range', () => {
    const filler = Array.from({ length: 400 }, (_, i) => `Clause ${i + 1}. Routine reporting duties apply to every registered entity.`).join('\n\n');
    const tail = '\n\nThe final settlement amount is 98765 pounds and it is due on 31 December 2026.';
    const text = `${filler}${tail}`;
    expect(text.length).toBeGreaterThan(24000);
    const chunks = chunkDocument(text, 6000);
    const index: DocumentIndex = { unitId: 'u1', name: 'policy.txt', chars: text.length, sourceHash: textDigest(text), chunks };
    const passages = rankPassages([index], 'final settlement amount due', 3);
    expect(passages.length).toBeGreaterThan(0);
    const top = passages[0];
    expect(top.name).toBe('policy.txt');
    expect(top.part).toBe(chunks.length);
    expect(top.start).toBeGreaterThan(text.length - 5000);
    expect(top.excerpt).toContain('98765');
    const cited = formatPassage(top);
    expect(cited).toContain('[policy.txt, part');
    expect(cited).toContain('characters');
    expect(cited).toContain('98765');
  });

  it('returns no passage when no document index matches the question', () => {
    const chunks = chunkDocument('Nothing about taxes here, only weather notes.', 6000);
    expect(rankPassages([{ unitId: 'u1', name: 'notes.txt', chars: 41, sourceHash: 'x', chunks }], 'depreciation schedule', 3)).toEqual([]);
  });
});

describe('long run engine pages a very long document', () => {
  it('reads every page, saves the full source to the index callback and records an evidence-backed summary', async () => {
    const pageA = Array.from({ length: 4000 }, (_, i) => `Item ${i + 1} notes the routine amount ${i + 1}.`).join('\n');
    const pageB = `${pageA}\n\nThe final clause states that the audit fee cap is 43210 pounds for 2027.`;
    const unit: LongUnit = { id: 'u1', name: 'long-policy.txt', path: '/tmp/long-policy.txt', chars: pageB.length };
    const job: LongJob = { id: 'job-long', instruction: 'Summarise the policy', units: [unit], results: {}, posted: [], status: 'running', conversationId: '', progressMessageId: '', startedAt: 0 };
    const labels: string[] = [];
    const labelsWithUsers: string[] = [];
    const onSource = jest.fn();
    const saves: LongJob[] = [];
    const deps: RunDeps = {
      readText: async () => pageB,
      onSource,
      budget: 2000,
      shouldStop: () => false,
      save: (next) => { saves.push(next); },
      activity: (label) => { labels.push(label); },
      ask: async (_system, user, label) => {
        labelsWithUsers.push(`${label}\n${user.slice(0, 80)}`);
        if (user.startsWith('Instruction:')) return 'The document was checked and the audit fee cap and review duties are recorded.';
        return 'Nothing here.';
      },
    };
    const ended = await runLongJob(job, deps);
    expect(ended.status).toBe('done');
    expect(ended.results.u1.error).toBeUndefined();
    expect(ended.results.u1.summary).toContain('audit fee cap');
    expect(onSource).toHaveBeenCalledTimes(1);
    expect(onSource.mock.calls[0][1]).toHaveLength(pageB.length);
    expect(labels.some((label) => label.includes('part 2 of 2'))).toBe(true);
    expect(labelsWithUsers.some((entry) => entry.includes('document part 2 of 2'))).toBe(true);
    expect(saves.length).toBeGreaterThan(0);
  });
});
