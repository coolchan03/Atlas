/**
 * The numbers one device benchmark needs, as the Diagnostics copy shows them: memory around a model load and after a reply, the
 * last reply's prompt and writing timings, and the loaded context with its KV cache size. Counts, sizes and times only.
 */
import RNFS from 'react-native-fs';
import {
  setFootprintReader, parseProcStatus, readMemory, noteMemory, noteReplyTimings, perfSnapshot, resetPerfSnapshot, perfLines,
} from '../../../src/atlasTools/perfSnapshot';


const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;
const STATUS = 'Name:\tcom.atlas\nVmPeak:\t 9000000 kB\nVmHWM:\t 3145728 kB\nVmRSS:\t 2097152 kB\nThreads:\t40\n';
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { resetPerfSnapshot(); jest.clearAllMocks(); setFootprintReader(() => Promise.resolve({ footprintMB: 900 })); });
afterEach(() => { mockedRNFS.readFile.mockImplementation((() => Promise.resolve('')) as any); });

describe('parseProcStatus', () => {
  it('reads resident memory and its peak in MB', () => {
    expect(parseProcStatus(STATUS)).toEqual({ rssMB: 2048, peakMB: 3072 });
  });
  it('uses the resident size as the peak when no peak line is there, and is null without a resident line', () => {
    expect(parseProcStatus('VmRSS:\t 1024 kB\n')).toEqual({ rssMB: 1, peakMB: 1 });
    expect(parseProcStatus('')).toBeNull();
    expect(parseProcStatus('Name: x\n')).toBeNull();
  });
});

describe('memory readings', () => {
  it('takes the footprint and, where /proc exists, resident memory and peak', async () => {
    mockedRNFS.readFile.mockResolvedValue(STATUS as any);
    expect(await readMemory()).toEqual({ footprintMB: 900, rssMB: 2048, peakMB: 3072 });
  });
  it('keeps what it could read when /proc is missing (Windows, iOS)', async () => {
    mockedRNFS.readFile.mockRejectedValue(new Error('no /proc'));
    expect(await readMemory()).toEqual({ footprintMB: 900 });
  });
  it('leaves the footprint out until the model service has given a reader', async () => {
    setFootprintReader(null);
    mockedRNFS.readFile.mockRejectedValue(new Error('no /proc'));
    expect(await readMemory()).toEqual({});
  });
  it('notes a reading in the background under its moment, without delaying the caller', async () => {
    mockedRNFS.readFile.mockResolvedValue(STATUS as any);
    expect(noteMemory('afterLoad')).toBeUndefined();
    await flush();
    expect(perfSnapshot().memory.afterLoad).toEqual({ footprintMB: 900, rssMB: 2048, peakMB: 3072 });
  });
});

describe('reply timings', () => {
  it('keeps the whole prompt, the part read, and the writing time', () => {
    noteReplyTimings({ tokens_evaluated: 1500, timings: { prompt_n: 300, prompt_ms: 1500, predicted_n: 120, predicted_ms: 8000 } });
    expect(perfSnapshot().reply).toEqual({ promptTokens: 1500, readTokens: 300, promptMs: 1500, outTokens: 120, writeMs: 8000 });
  });
  it('ignores a reply that reported no timings', () => {
    noteReplyTimings({ tokens_evaluated: 10 });
    noteReplyTimings({ timings: { prompt_n: 0, predicted_n: 0 } });
    noteReplyTimings(null);
    expect(perfSnapshot().reply).toBeNull();
  });
});

describe('perfLines', () => {
  const loaded = { contextLength: 8192, setting: 'auto', trainedContext: 131072, kvBytesPerToken: 69632, cacheType: 'q8_0' };

  it('states the loaded context, the trained length and the KV cache from the header', () => {
    const [line] = perfLines({ snapshot: perfSnapshot(), loaded });
    expect(line).toBe('Context: 8192 tokens loaded (setting auto), model trained for 131072; KV cache about 544 MB (q8_0, 68.0 KB per token, from the file header)');
  });
  it('says when the cache size was estimated', () => {
    const [line] = perfLines({ snapshot: perfSnapshot(), loaded: { contextLength: 4096, setting: '4096' } });
    expect(line).toBe('Context: 4096 tokens loaded (setting 4096); KV cache size not read from the file header (estimated)');
  });
  it('gives the first word time, prompt speed, cache reuse and writing speed of the last reply', () => {
    noteReplyTimings({ tokens_evaluated: 1500, timings: { prompt_n: 300, prompt_ms: 1500, predicted_n: 120, predicted_ms: 8000 } });
    const lines = perfLines({ snapshot: perfSnapshot(), firstTokenSec: 1.62 });
    expect(lines).toEqual(['Last reply: first word after 1.62 s; read 300 prompt tokens in 1.50 s (200.0 tok/s), 1200 more reused from the cache; wrote 120 tokens at 15.0 tok/s']);
  });
  it('falls back to the writing speed alone when the engine reported no timings', () => {
    expect(perfLines({ snapshot: perfSnapshot(), decodeTps: 7.25 })).toEqual(['Last reply: wrote at 7.3 tok/s (engine timings not reported)']);
  });
  it('lists memory before and after the load, after the reply, now and the peak, then each llama-server', () => {
    const snapshot = { memory: { beforeLoad: { rssMB: 310 }, afterLoad: { rssMB: 2900 }, afterReply: { footprintMB: 3100, peakMB: 3300 } }, reply: null };
    const lines = perfLines({ snapshot, now: { rssMB: 3050, peakMB: 3400 }, servers: [{ rssMB: 5200, peakMB: 5600 }, { rssMB: 0 }] });
    expect(lines).toEqual([
      'Memory (app): before model load 310 MB, after load 2900 MB, after last reply 3100 MB, now 3050 MB, peak since launch 3400 MB',
      'Memory (llama-server): 5200 MB now, peak 5600 MB',
    ]);
  });
  it('is empty when nothing was measured, and holds no text of the chat', () => {
    expect(perfLines({ snapshot: perfSnapshot() })).toEqual([]);
  });
});
