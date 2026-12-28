/**
 * MODEL-05 validation rules: one transfer per file, free space, file format, size,
 * published checksum, HTML sign-in pages and shard/companion completeness.
 */
import {
  canStartTransfer,
  checkFreeSpace,
  expectationForCompanion,
  expectationsForSource,
  fileFormat,
  looksLikeHtml,
  validatePickedBatch,
} from '../../../src/models/browserImportValidation';
import { buildSourceInfo } from '../../../src/models/browserDownload';

const SHA = 'a'.repeat(64);

describe('canStartTransfer', () => {
  it('blocks a second transfer while one is active or queued', () => {
    for (const status of ['pending', 'running', 'retrying', 'waiting_for_network', 'processing']) {
      expect(canStartTransfer(status, 'start')).toMatchObject({ ok: false });
      expect(canStartTransfer(status, 'retry')).toMatchObject({ ok: false });
    }
    expect(canStartTransfer('running', 'start').message).toMatch(/already downloading/);
  });

  it('sends a failed file through Retry, not a new Start, and retries only failed files', () => {
    expect(canStartTransfer('failed', 'start')).toMatchObject({ ok: false });
    expect(canStartTransfer('failed', 'start').message).toMatch(/Use Retry/);
    expect(canStartTransfer('failed', 'retry')).toEqual({ ok: true, message: '' });
    expect(canStartTransfer('completed', 'retry')).toMatchObject({ ok: false });
    expect(canStartTransfer('completed', 'start')).toEqual({ ok: true, message: '' });
    expect(canStartTransfer(undefined, 'start')).toEqual({ ok: true, message: '' });
    // A row without a store status (for example a voice row routed by id) is handed to the service.
    expect(canStartTransfer(undefined, 'retry')).toEqual({ ok: true, message: '' });
    expect(canStartTransfer('cancelled', 'retry')).toMatchObject({ ok: false });
  });
});

describe('file checks', () => {
  it('reads the format from the file name, ignoring query strings', () => {
    expect(fileFormat('model.Q4_K_M.GGUF')).toBe('gguf');
    expect(fileFormat('https://x/model.zip?token=1')).toBe('zip');
    expect(fileFormat('archive.tar.gz')).toBe('gz');
    expect(fileFormat('no-extension')).toBe('');
  });

  it('detects HTML sign-in and error pages, but not a real model header', () => {
    expect(looksLikeHtml('<!DOCTYPE html><html><body>Sign in</body></html>')).toBe(true);
    expect(looksLikeHtml('\uFEFF  <html><head><title>Access denied</title></head></html>')).toBe(true);
    expect(looksLikeHtml('<?xml version="1.0"?><html><body>Log in</body></html>')).toBe(true);
    expect(looksLikeHtml('<h1>404 Not Found</h1>')).toBe(true);
    expect(looksLikeHtml('GGUF\x03\x00\x00\x00')).toBe(false);
    expect(looksLikeHtml('PK\x03\x04')).toBe(false);
    expect(looksLikeHtml(null)).toBe(false);
    expect(looksLikeHtml('')).toBe(false);
  });

  it('checks free space against the expected size', () => {
    expect(checkFreeSpace(1000, 1000)).toEqual({ ok: true, message: '' });
    expect(checkFreeSpace(0, 0)).toEqual({ ok: true, message: '' });
    expect(checkFreeSpace(2000, 1000)).toEqual({ ok: true, message: '' });
    const short = checkFreeSpace(400, 1000);
    expect(short.ok).toBe(false);
    expect(short.message).toMatch(/Not enough free space/);
    expect(short.message).toMatch(/600/);
    expect(checkFreeSpace(Number.NaN, 1000).ok).toBe(true);
  });
});

describe('validatePickedBatch', () => {
  const mainSource = buildSourceInfo({
    modelId: 'org/model', fileName: 'model.gguf', sizeBytes: 1000, sha256: SHA,
    downloadUrl: 'https://huggingface.co/org/model/resolve/main/model.gguf',
  });
  const companion = buildSourceInfo({
    modelId: 'org/model', fileName: 'mmproj.gguf', sizeBytes: 200, role: 'vision',
    downloadUrl: 'https://huggingface.co/org/model/resolve/main/mmproj.gguf',
  });

  it('builds named shard expectations and a free-form main expectation', () => {
    const sharded = buildSourceInfo({
      modelId: 'org/model', fileName: 'model-00001-of-00002.gguf', sizeBytes: 30,
      downloadUrl: 'https://huggingface.co/org/model/resolve/main/model-00001-of-00002.gguf',
      shards: [
        { name: 'model-00001-of-00002.gguf', sizeBytes: 10, downloadUrl: 'https://x/1' },
        { name: 'model-00002-of-00002.gguf', sizeBytes: 20, downloadUrl: 'https://x/2' },
      ],
    });
    const shardExpectations = expectationsForSource(sharded);
    expect(shardExpectations).toHaveLength(2);
    expect(shardExpectations.every((item) => item.byName && item.role === 'shard')).toBe(true);
    const main = expectationsForSource(mainSource);
    expect(main).toHaveLength(1);
    expect(main[0]).toMatchObject({ byName: false, format: 'gguf', sizeBytes: 1000, sha256: SHA });
    const named = expectationsForSource(companion);
    expect(named[0]).toMatchObject({ byName: true, fileName: 'mmproj.gguf', role: 'vision' });
    expect(expectationForCompanion(companion, true)).toMatchObject({ required: true, byName: true });
  });

  it('accepts a matching main file and reports what was checked', () => {
    const result = validatePickedBatch(
      [{ name: 'model.gguf', size: 1000, headText: 'GGUF', sha256: SHA.toUpperCase() }],
      expectationsForSource(mainSource),
      { requireChecksum: true },
    );
    expect(result).toEqual({ ok: true, code: 'ok', message: 'File checks passed.', checksumChecked: true, sizeChecked: true });
  });

  it('rejects an HTML sign-in page even when the name and size look right', () => {
    const result = validatePickedBatch(
      [{ name: 'model.gguf', size: 1000, headText: '<!DOCTYPE html><html><title>Sign in</title></html>' }],
      expectationsForSource(mainSource),
    );
    expect(result).toMatchObject({ ok: false, code: 'html' });
    expect(result.message).toMatch(/web page, not a model file/);
  });

  it('rejects a wrong format, including a file with no extension', () => {
    expect(validatePickedBatch(
      [{ name: 'model.bin', size: 1000 }], expectationsForSource(mainSource),
    )).toMatchObject({ ok: false, code: 'format' });
    expect(validatePickedBatch(
      [{ name: 'model', size: 1000 }], expectationsForSource(mainSource),
    )).toMatchObject({ ok: false, code: 'format' });
  });

  it('rejects an incomplete or wrong-size file', () => {
    const result = validatePickedBatch([{ name: 'model.gguf', size: 900 }], expectationsForSource(mainSource));
    expect(result).toMatchObject({ ok: false, code: 'size' });
    expect(result.message).toMatch(/incomplete|wrong file/);
    expect(validatePickedBatch([{ name: 'model.gguf', size: 0 }], expectationsForSource(mainSource)))
      .toMatchObject({ ok: false, code: 'empty' });
  });

  it('rejects a checksum mismatch and an unreadable checksum when the publisher gives one', () => {
    const mismatch = validatePickedBatch(
      [{ name: 'model.gguf', size: 1000, sha256: 'b'.repeat(64) }],
      expectationsForSource(mainSource),
    );
    expect(mismatch).toMatchObject({ ok: false, code: 'checksum' });
    expect(mismatch.message).toMatch(/does not match the published checksum/);
    const unreadable = validatePickedBatch(
      [{ name: 'model.gguf', size: 1000, sha256: null }],
      expectationsForSource(mainSource),
      { requireChecksum: true },
    );
    expect(unreadable).toMatchObject({ ok: false, code: 'checksum' });
    expect(unreadable.message).toMatch(/Could not read/);
  });

  it('rejects an incomplete shard set and names the missing parts', () => {
    const sharded = buildSourceInfo({
      modelId: 'org/model', fileName: 'model-00001-of-00002.gguf', sizeBytes: 30,
      downloadUrl: 'https://huggingface.co/org/model/resolve/main/model-00001-of-00002.gguf',
      shards: [
        { name: 'model-00001-of-00002.gguf', sizeBytes: 10, downloadUrl: 'https://x/1' },
        { name: 'model-00002-of-00002.gguf', sizeBytes: 20, downloadUrl: 'https://x/2' },
      ],
    });
    const result = validatePickedBatch(
      [{ name: 'model-00001-of-00002.gguf', size: 10 }],
      expectationsForSource(sharded),
    );
    expect(result).toMatchObject({ ok: false, code: 'shards' });
    expect(result.message).toContain('model-00002-of-00002.gguf');
  });

  it('checks a vision projector picked first, attaches it to its own expectation and rejects a wrong one', () => {
    const facts = [
      { name: 'mmproj.gguf', size: 200, headText: 'GGUF' },
      { name: 'model.gguf', size: 1000, headText: 'GGUF', sha256: SHA },
    ];
    const expectations = [...expectationsForSource(mainSource), expectationForCompanion(companion, true)];
    expect(validatePickedBatch(facts, expectations, { requireChecksum: true })).toMatchObject({ ok: true });
    const wrongCompanion = validatePickedBatch(
      [{ name: 'mmproj.bin', size: 200 }, { name: 'model.gguf', size: 1000, sha256: SHA }],
      expectations,
    );
    expect(wrongCompanion).toMatchObject({ ok: false });
  });

  it('reports a missing required dependency and an empty pick', () => {
    const expectations = [...expectationsForSource(mainSource), expectationForCompanion(companion, true)];
    const missing = validatePickedBatch([{ name: 'model.gguf', size: 1000, sha256: SHA }], expectations);
    expect(missing).toMatchObject({ ok: false, code: 'dependency' });
    expect(missing.message).toContain('mmproj.gguf');
    expect(validatePickedBatch([], expectations)).toMatchObject({ ok: false, code: 'empty' });
  });
});
