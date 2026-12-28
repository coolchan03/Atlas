import fs from 'fs';
import path from 'path';
import { selectMemories } from '../../../src/services/memorySelection';
import { markdownToBlocks } from '../../../src/services/pdf/pdfWriter';
import { authorControlSummary } from '../../../src/book/authorControls';

/** Local Node substitute for device measurements. Uses monotonic performance.now(), 3 trials, median and worst. */
function measure(run: () => void, trials = 3): { samplesMs: number[]; medianMs: number; worstMs: number; unit: 'ms' } {
  const samplesMs: number[] = [];
  for (let i = 0; i < trials; i += 1) {
    const start = performance.now();
    run();
    samplesMs.push(Math.round((performance.now() - start) * 1000) / 1000);
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    samplesMs,
    medianMs: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    worstMs: Math.max(...samplesMs),
    unit: 'ms',
  };
}

describe('local performance trials (Node substitute, not device evidence)', () => {
  it('records three monotonic trials with median and worst for CPU-only helpers', () => {
    const facts = Array.from({ length: 200 }, (_, i) => `Fact ${i}: Mara plans delivery route ${i} with care.`);
    const markdown = Array.from({ length: 200 }, (_, i) => `## Section ${i}\n\nParagraph ${i} with **bold** text and a table note.`).join('\n\n');
    const chapters = Array.from({ length: 20 }, (_, i) => ({ title: `Chapter ${i}`, text: 'Mara walked to the river. '.repeat(300) }));
    const results = {
      engine: 'node-substitute',
      note: 'Measured in the cloud VM without a phone, browser engine, or model. Keep separate from device baselines.',
      at: new Date().toISOString(),
      metrics: {
        memorySelection: measure(() => { selectMemories({ facts, query: 'delivery route care', mode: 'relevant', rules: {}, maxChars: 3200 }); }),
        markdownBlocks: measure(() => { markdownToBlocks(markdown); }),
        authorSummary: measure(() => { authorControlSummary({ chapters, bible: { characters: ['Mara'] } }); }),
      },
    };
    for (const metric of Object.values(results.metrics)) {
      expect(metric.samplesMs).toHaveLength(3);
      expect(metric.medianMs).toBeGreaterThanOrEqual(0);
      expect(metric.worstMs).toBeGreaterThanOrEqual(metric.medianMs);
    }
    const dir = process.env.ATLAS_PERF_ARTIFACT_DIR;
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'node-substitute.json'), JSON.stringify(results, null, 2));
    }
  });
});
