jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  CachesDirectoryPath: '/cache',
  stat: jest.fn(), exists: jest.fn(), unlink: jest.fn(), moveFile: jest.fn(),
  mkdir: jest.fn(), writeFile: jest.fn(), downloadFile: jest.fn(),
}));
jest.mock('llama.rn', () => ({ initLlama: jest.fn() }));

import {
  NPU_TTS_MODELS,
  bytesToBase64,
  encodeWav,
  findNpuVoiceModel,
  modelDownloadUrl,
  npuInitCandidates,
  npuVoiceDir,
  npuVoiceSizeLabel,
  splitForTts,
  totalModelBytes,
} from '../../../src/atlasVoice/npuTts';

describe('NPU voice catalogue', () => {
  it('lists unique llama.rn TTS models with exact bytes and a Hugging Face URL', () => {
    const ids = NPU_TTS_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const model of NPU_TTS_MODELS) {
      expect(totalModelBytes(model)).toBe(model.backboneBytes + model.codecBytes);
      expect(totalModelBytes(model)).toBeGreaterThan(500 * 1024 * 1024);
      expect(modelDownloadUrl(model, model.backboneFile)).toContain(`https://huggingface.co/${  model.repo  }/resolve/main/`);
      expect(npuVoiceSizeLabel(model)).toMatch(/GB|MB/);
    }
    expect(findNpuVoiceModel('outetts-03-1b')?.backboneFile).toBe('OuteTTS-0.3-1B-Q4_K_M.gguf');
    expect(findNpuVoiceModel('missing')).toBeUndefined();
    expect(npuVoiceDir('outetts-03-1b')).toBe('/docs/npu-voices/outetts-03-1b');
  });
});

describe('NPU init candidates', () => {
  it('tries the Hexagon NPU first on Android and always keeps a CPU fallback', () => {
    const candidates = npuInitCandidates('/models/voice.gguf', true);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({
      label: 'NPU', usedNpu: true,
      params: { model: '/models/voice.gguf', n_gpu_layers: 99, devices: ['HTP*'] },
    });
    expect(candidates[1]).toMatchObject({ label: 'CPU', usedNpu: false });
    expect(candidates[1].params.devices).toBeUndefined();
    expect(candidates[1].params.n_gpu_layers).toBe(0);
  });

  it('has only the CPU attempt when HTP is not available', () => {
    const candidates = npuInitCandidates('/models/voice.gguf', false);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ label: 'CPU', usedNpu: false });
  });
});

describe('text splitting', () => {
  it('returns no pieces for blank text and adds a final stop', () => {
    expect(splitForTts('   ')).toEqual([]);
    expect(splitForTts('hello there')).toEqual(['hello there.']);
    expect(splitForTts('One. Two!')).toEqual(['One. Two!']);
  });

  it('keeps long text under the size limit and ends every piece with punctuation', () => {
    const text = 'This is a long sentence with many words that should be split into several small pieces for the voice model. '
      + 'This is another sentence that makes the total text much longer than the limit.';
    const pieces = splitForTts(text, 60);
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) {
      expect(piece.length).toBeLessThanOrEqual(61);
      expect(piece).toMatch(/[.!?]$/);
    }
    expect(pieces.join(' ').replace(/\s+/g, ' ')).toContain('another sentence');
  });
});

describe('WAV encoding', () => {
  it('writes a mono 16-bit PCM WAV header and little-endian samples', () => {
    const wav = encodeWav(24000, [0, 1, -1, 2, -2]);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + 10);
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(10);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(-32768);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
  });

  it('encodes bytes as base64', () => {
    expect(bytesToBase64(new Uint8Array([]))).toBe('');
    expect(bytesToBase64(new Uint8Array([72, 105]))).toBe('SGk=');
    expect(bytesToBase64(new Uint8Array([1, 2, 3]))).toBe('AQID');
    const random = new Uint8Array(257).map((_, i) => (i * 37) % 256);
    expect(bytesToBase64(random)).toBe(Buffer.from(random).toString('base64'));
  });
});
