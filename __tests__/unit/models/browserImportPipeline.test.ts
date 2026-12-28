/**
 * MODEL-05 import pipeline: a download from a browser is only registered after it passes
 * format, size, checksum, HTML, shard, free-space and dependency checks. Failed imports
 * keep the wait row so the person can try again.
 */
jest.mock('../../../src/services', () => ({
  modelManager: {
    importLocalModel: jest.fn(),
    deleteModel: jest.fn(async () => undefined),
    getImageModelsDirectory: jest.fn(() => '/tmp/images'),
  },
}));
jest.mock('../../../src/services/modelManager/ggufPreflight', () => ({ inspectGguf: jest.fn() }));
jest.mock('../../../src/models/importImageZip', () => ({ importImageModelZip: jest.fn() }));

import { runBrowserImport, type BrowserImportDeps } from '../../../src/models/useBrowserImport';
import { buildSourceInfo, type DownloadSourceInfo } from '../../../src/models/browserDownload';
import {
  rememberPendingBrowserImport,
  usePendingBrowserImports,
} from '../../../src/models/pendingBrowserImports';

const SHA = 'a'.repeat(64);
const mainSource = buildSourceInfo({
  modelId: 'org/model', modelType: 'text', fileName: 'model.gguf', sizeBytes: 1000, sha256: SHA,
  downloadUrl: 'https://huggingface.co/org/model/resolve/main/model.gguf',
});

function makeDeps(over: Partial<BrowserImportDeps> = {}): BrowserImportDeps {
  return {
    pickFiles: jest.fn(async () => [{ uri: 'file:///downloads/model.gguf', name: 'model.gguf', size: 1000 }]),
    statSize: jest.fn(async () => 1000),
    headText: jest.fn(async () => 'GGUF\x03\x00'),
    sha256: jest.fn(async () => SHA),
    freeSpace: jest.fn(async () => 50_000),
    importValidated: jest.fn(async () => 'model.gguf imported and checked'),
    ...over,
  };
}

describe('runBrowserImport', () => {
  beforeEach(() => {
    usePendingBrowserImports.setState({ items: [] });
  });

  it('imports a validated file and clears its waiting row only after success', async () => {
    rememberPendingBrowserImport(mainSource);
    const deps = makeDeps();
    const outcome = await runBrowserImport({ source: mainSource }, deps);
    expect(outcome).toEqual({
      status: 'imported', fileName: 'model.gguf', message: 'model.gguf imported and checked',
    });
    expect(deps.importValidated).toHaveBeenCalledTimes(1);
    expect(usePendingBrowserImports.getState().items).toEqual([]);
  });

  it('treats a cancelled picker as cancelled, not as success or failure', async () => {
    rememberPendingBrowserImport(mainSource);
    const deps = makeDeps({ pickFiles: jest.fn(async () => null) });
    expect(await runBrowserImport({ source: mainSource }, deps)).toEqual({ status: 'cancelled' });
    expect(deps.importValidated).not.toHaveBeenCalled();
    expect(usePendingBrowserImports.getState().items).toHaveLength(1);
  });

  it('rejects an HTML sign-in page and keeps the waiting row', async () => {
    rememberPendingBrowserImport(mainSource);
    const deps = makeDeps({ headText: jest.fn(async () => '<!DOCTYPE html><html><title>Sign in</title></html>') });
    const outcome = await runBrowserImport({ source: mainSource }, deps);
    expect(outcome).toMatchObject({ status: 'invalid', message: expect.stringMatching(/web page/) });
    expect(deps.importValidated).not.toHaveBeenCalled();
    expect(usePendingBrowserImports.getState().items).toHaveLength(1);
  });

  it('rejects an incomplete file by size and a wrong checksum', async () => {
    const short = await runBrowserImport({ source: mainSource }, makeDeps({
      pickFiles: jest.fn(async () => [{ uri: 'file:///m.gguf', name: 'model.gguf', size: 900 }]),
    }));
    expect(short).toMatchObject({ status: 'invalid', message: expect.stringMatching(/incomplete|wrong file/) });
    const wrongHash = await runBrowserImport({ source: mainSource }, makeDeps({
      sha256: jest.fn(async () => 'b'.repeat(64)),
    }));
    expect(wrongHash).toMatchObject({ status: 'invalid', message: expect.stringMatching(/checksum/) });
    const unreadable = await runBrowserImport({ source: mainSource }, makeDeps({
      sha256: jest.fn(async () => null),
    }));
    expect(unreadable).toMatchObject({ status: 'invalid', message: expect.stringMatching(/Could not read/) });
  });

  it('stops before import when free space is too low', async () => {
    const deps = makeDeps({ freeSpace: jest.fn(async () => 400) });
    const outcome = await runBrowserImport({ source: mainSource }, deps);
    expect(outcome).toMatchObject({ status: 'invalid', message: expect.stringMatching(/Not enough free space/) });
    expect(deps.importValidated).not.toHaveBeenCalled();
  });

  it('rejects an incomplete shard set', async () => {
    const sharded: DownloadSourceInfo = {
      ...mainSource,
      fileName: 'model-00001-of-00002.gguf',
      shards: [
        { name: 'model-00001-of-00002.gguf', sizeBytes: 10, downloadUrl: 'https://x/1' },
        { name: 'model-00002-of-00002.gguf', sizeBytes: 20, downloadUrl: 'https://x/2' },
      ],
    };
    const deps = makeDeps({
      pickFiles: jest.fn(async () => [{ uri: 'file:///a', name: 'model-00001-of-00002.gguf', size: 10 }]),
      sha256: jest.fn(async () => SHA),
    });
    const outcome = await runBrowserImport({ source: sharded }, deps);
    expect(outcome).toMatchObject({ status: 'invalid', message: expect.stringContaining('model-00002-of-00002.gguf') });
    expect(deps.importValidated).not.toHaveBeenCalled();
  });

  it('keeps the waiting row and reports failure when the drive is removed or the import throws', async () => {
    rememberPendingBrowserImport(mainSource);
    const deps = makeDeps({ importValidated: jest.fn(async () => { throw new Error('ENOENT: drive removed'); }) });
    const outcome = await runBrowserImport({ source: mainSource }, deps);
    expect(outcome).toEqual({ status: 'failed', message: 'ENOENT: drive removed' });
    expect(usePendingBrowserImports.getState().items).toHaveLength(1);
    const pickerFailed = await runBrowserImport({ source: mainSource }, makeDeps({
      pickFiles: jest.fn(async () => { throw new Error('Permission denied'); }),
    }));
    expect(pickerFailed).toEqual({ status: 'failed', message: 'Permission denied' });
  });

  it('hands a validated companion file to the host attach action', async () => {
    const vision = buildSourceInfo({
      modelId: 'org/model', fileName: 'mmproj.gguf', sizeBytes: 200, role: 'vision',
      downloadUrl: 'https://huggingface.co/org/model/resolve/main/mmproj.gguf',
    });
    rememberPendingBrowserImport(vision);
    const attach = jest.fn(async () => 'mmproj.gguf attached');
    const deps = makeDeps({
      pickFiles: jest.fn(async () => [{ uri: 'file:///mmproj.gguf', name: 'mmproj.gguf', size: 200 }]),
      statSize: jest.fn(async () => 200),
    });
    const outcome = await runBrowserImport({ source: vision, attach }, deps);
    expect(outcome).toEqual({ status: 'imported', fileName: 'mmproj.gguf', message: 'mmproj.gguf attached' });
    expect(attach).toHaveBeenCalledWith({ uri: 'file:///mmproj.gguf', name: 'mmproj.gguf', size: 200 });
    expect(deps.importValidated).not.toHaveBeenCalled();
    expect(usePendingBrowserImports.getState().items).toEqual([]);
  });

  it('accepts a projector picked before the main file', async () => {
    const vision = buildSourceInfo({
      modelId: 'org/model', fileName: 'mmproj.gguf', sizeBytes: 200, role: 'vision',
      downloadUrl: 'https://huggingface.co/org/model/resolve/main/mmproj.gguf',
    });
    const deps = makeDeps({
      pickFiles: jest.fn(async () => [
        { uri: 'file:///mmproj.gguf', name: 'mmproj.gguf', size: 200 },
        { uri: 'file:///model.gguf', name: 'model.gguf', size: 1000 },
      ]),
      statSize: jest.fn(async (uri: string) => (uri.endsWith('mmproj.gguf') ? 200 : 1000)),
    });
    const outcome = await runBrowserImport({ source: mainSource, companions: [vision] }, deps);
    expect(outcome.status).toBe('imported');
    expect(deps.importValidated).toHaveBeenCalledWith(
      expect.any(Array), mainSource, [vision],
    );
  });
});
