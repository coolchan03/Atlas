/**
 * A picture needs vision while the model's vision (mmproj) file is switched off, archived or detached: the file comes back on and the
 * model is loaded again with it, after the person is told. A model with no vision file has its pictures read as text instead.
 */
import type { LlamaDownloadedModel, Message } from '../../../src/types';
import {
  visionComeback, visionComebackFile, bringVisionBack, detachAttachment, archiveAttachment, setAttachmentEnabled,
  isAttachmentActive, mayAutoAttach, dropAttachment, isFileShared,
} from '../../../src/services/modelManager/attachments';

const MB = 1024 * 1024;
const model = (extra: Partial<LlamaDownloadedModel> = {}): LlamaDownloadedModel => ({
  id: 'a/model.gguf', name: 'M', author: 'a', filePath: '/models/model-Q4_K_M.gguf', fileName: 'model-Q4_K_M.gguf', fileSize: 2000 * MB,
  quantization: 'Q4_K_M', downloadedAt: '2026-01-01', engine: 'llama', isVisionModel: true,
  mmProjPath: '/models/model-mmproj-f16.gguf', mmProjFileName: 'model-mmproj-f16.gguf', mmProjFileSize: 600 * MB, ...extra,
});

describe('which vision files can come back', () => {
  it('a running vision file and a model with none have nothing to bring back', () => {
    expect(visionComeback(model())).toBeNull();
    expect(visionComeback(model({ mmProjPath: undefined, mmProjFileName: undefined, isVisionModel: false }))).toBeNull();
  });

  it.each([
    ['switched-off', (m: LlamaDownloadedModel) => setAttachmentEnabled(m, 'vision', false)],
    ['archived', (m: LlamaDownloadedModel) => archiveAttachment(m, 'vision', '2026-12-14')],
    ['detached', (m: LlamaDownloadedModel) => detachAttachment(m, 'vision', '2026-12-14')],
  ] as const)('a %s vision file comes back on, with the same file', (way, setAsideFn) => {
    const off = setAsideFn(model());
    expect(visionComeback(off)).toBe(way);
    expect(visionComebackFile(off)?.path).toBe('/models/model-mmproj-f16.gguf');
    const back = bringVisionBack(off);
    expect(isAttachmentActive(back, 'vision')).toBe(true);
    expect(back.mmProjPath).toBe('/models/model-mmproj-f16.gguf');
    expect(back.mmProjFileName).toBe('model-mmproj-f16.gguf');
    expect(back.isVisionModel).toBe(true);
    expect(back.mmProjDetached).toBeUndefined();
    expect(back.detachedVision).toBeUndefined();
    expect(visionComeback(back)).toBeNull();
  });

  it('a file detached before it was remembered lets the folder scan find it again', () => {
    const old = { ...detachAttachment(model(), 'vision'), detachedVision: undefined };
    expect(visionComeback(old)).toBe('detached');
    expect(visionComebackFile(old)).toBeUndefined();
    const back = bringVisionBack(old);
    expect(back.mmProjDetached).toBeUndefined();
    expect(mayAutoAttach(back, 'vision')).toBe(true);
  });

  it('a remembered detached file is not deleted for another model, and Delete forgets it', () => {
    const off = detachAttachment(model(), 'vision');
    expect(isFileShared([off, model({ id: 'b' })], '/models/model-mmproj-f16.gguf', 'b')).toBe(true);
    expect(dropAttachment(off, 'vision').model.detachedVision).toBeUndefined();
  });
});

const mockBringBack = jest.fn();
const mockUnload = jest.fn(async () => undefined);
const mockLoad = jest.fn(async () => undefined);
const mockReadText = jest.fn();
const vision = { on: false };

jest.mock('../../../src/services/modelManager', () => ({ modelManager: { bringVisionBack: (...a: unknown[]) => mockBringBack(...a) } }));
jest.mock('../../../src/services/activeModelService', () => ({ activeModelService: {
  unloadTextModel: (...a: unknown[]) => mockUnload(...(a as [])), loadTextModel: async (...a: unknown[]) => { await mockLoad(...(a as [])); vision.on = true; },
} }));
jest.mock('../../../src/services/llm', () => ({ llmService: { supportsVision: () => vision.on } }));
jest.mock('../../../src/services/textReader', () => ({ readPictureText: (...a: unknown[]) => mockReadText(...a) }));

describe('getting vision ready for a request with pictures', () => {
  const { useAppStore } = require('../../../src/stores/appStore');
  const svc = require('../../../src/services/visionComeback');
  const picture: Message = { id: 'u1', role: 'user', content: 'What does this say?', timestamp: 1, attachments: [{ id: 'p', type: 'image', uri: 'file:///pic.jpg', fileName: 'pic.jpg' }] };

  function loaded(m: LlamaDownloadedModel) {
    useAppStore.setState({ loadedTextModelId: m.id, downloadedModels: [m] });
  }

  beforeEach(() => {
    vision.on = false;
    mockBringBack.mockReset().mockResolvedValue({ ok: true });
    mockUnload.mockClear(); mockLoad.mockClear(); mockReadText.mockReset();
  });

  it('says why, brings the vision file back and loads the model again', async () => {
    loaded(archiveAttachment(model(), 'vision', '2026-12-14'));
    const notify = jest.fn();
    await expect(svc.ensureVisionForPictures(notify)).resolves.toBe(true);
    expect(notify).toHaveBeenCalledWith(svc.VISION_RELOAD_NOTE);
    expect(mockBringBack).toHaveBeenCalledWith('a/model.gguf');
    expect(mockUnload).toHaveBeenCalledWith(true);
    expect(mockLoad).toHaveBeenCalledWith('a/model.gguf', undefined, { preserveSelection: true });
    expect(mockUnload.mock.invocationCallOrder[0]).toBeLessThan(mockLoad.mock.invocationCallOrder[0]);
  });

  it('does nothing when vision is already on', async () => {
    vision.on = true;
    loaded(model());
    const notify = jest.fn();
    await expect(svc.ensureVisionForPictures(notify)).resolves.toBe(true);
    expect(notify).not.toHaveBeenCalled();
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it('tells the person when the vision file is no longer on the device, and does not reload', async () => {
    loaded(setAttachmentEnabled(model(), 'vision', false));
    mockBringBack.mockResolvedValue({ ok: false, reason: 'model-mmproj-f16.gguf is no longer on this device, so vision cannot be turned back on.' });
    const notify = jest.fn();
    await expect(svc.ensureVisionForPictures(notify)).resolves.toBe(false);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('no longer on this device'));
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it('reads the text in the pictures for a model with no vision file', async () => {
    loaded(model({ mmProjPath: undefined, mmProjFileName: undefined, isVisionModel: false }));
    mockReadText.mockResolvedValue([{ text: 'TOTAL 12.50', left: 0.1, top: 0.1, width: 0.3, height: 0.05 }]);
    const notify = jest.fn();
    const out = await svc.picturesAsText([picture], notify);
    expect(out[0].attachments).toEqual([]);
    expect(out[0].content).toBe('What does this say?\n\n[Text read from the picture "pic.jpg"]\nTOTAL 12.50');
    expect(notify).toHaveBeenCalledWith(svc.NO_VISION_TEXT_NOTE);
    expect(mockBringBack).not.toHaveBeenCalled();
  });

  it('leaves the pictures alone when the device has no text reader, and when the caller needs vision itself', async () => {
    loaded(model({ mmProjPath: undefined, mmProjFileName: undefined, isVisionModel: false }));
    mockReadText.mockResolvedValue(undefined);
    await expect(svc.picturesAsText([picture], jest.fn())).resolves.toBeUndefined();
    mockReadText.mockResolvedValue([{ text: 'x', left: 0, top: 0, width: 1, height: 1 }]);
    await expect(svc.preparePictures([picture], true)).resolves.toBeUndefined();
    expect(mockReadText).toHaveBeenCalledTimes(1);
  });
});
