/**
 * The engine asks for vision before any request that carries pictures it cannot take, on Android and Windows alike, and the
 * model manager brings a set-aside vision file back only while the file is still on the device.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { installNativeBoundary({ fs: true }); });

const gemma = () => ({
  id: 'gemma-1', name: 'Gemma', engine: 'llama', filePath: '/models/gemma.gguf', mmProjPath: '/models/mmproj-gemma.gguf',
  mmProjFileName: 'mmproj-gemma.gguf', isVisionModel: true,
}) as any;

async function saveModels(models: any[], withProjector = true) {
  const RNFS = require('react-native-fs');
  await RNFS.writeFile('/models/gemma.gguf', 'gguf', 'utf8');
  if (withProjector) await RNFS.writeFile('/models/mmproj-gemma.gguf', 'mmproj', 'utf8');
  const { saveModelsList } = require('../../../src/services/modelManager/storage');
  await saveModelsList(models);
  require('../../../src/stores').useAppStore.getState().setDownloadedModels(models);
}

it('turns an archived vision file back on for the next load', async () => {
  const { modelManager } = require('../../../src/services/modelManager');
  await saveModels([gemma()]);
  await modelManager.archiveAttachment('gemma-1', 'vision');
  await expect(modelManager.bringVisionBack('gemma-1')).resolves.toEqual({ ok: true });
  const m = require('../../../src/stores').useAppStore.getState().downloadedModels[0];
  expect(m.mmProjPath).toBe('/models/mmproj-gemma.gguf');
  expect(m.archivedAttachments).toBeUndefined();
});

it('refuses when the vision file is gone from the device', async () => {
  const { modelManager } = require('../../../src/services/modelManager');
  await saveModels([{ ...gemma(), mmProjDisabled: true }], false);
  const r = await modelManager.bringVisionBack('gemma-1');
  expect(r.ok).toBe(false);
  expect(r.reason).toMatch(/mmproj-gemma\.gguf is no longer on this device/);
});

it('asks for vision before a request with pictures, and sends what comes back', async () => {
  const { llmService } = require('../../../src/services/llm');
  const { registerHook, HOOKS } = require('../../../src/bootstrap/hookRegistry');
  Object.assign(llmService, { isGenerating: false, multimodalSupport: { vision: false, audio: false }, pendingProjector: null });
  const replaced = [{ id: 'u', role: 'user', content: 'read', timestamp: 1 }];
  const hook = jest.fn(async () => replaced);
  registerHook(HOOKS.picturesNeedVision, hook);
  const withPicture = [{ id: 'u', role: 'user', content: 'read', timestamp: 1, attachments: [{ id: 'p', type: 'image', uri: 'file:///a.jpg' }] }];
  await expect(llmService.preparePictures(withPicture, true)).resolves.toBe(replaced);
  expect(hook).toHaveBeenCalledWith(withPicture, true);
  hook.mockClear();
  await expect(llmService.preparePictures([{ id: 'u', role: 'user', content: 'hi', timestamp: 1 }], false)).resolves.toBeUndefined();
  Object.assign(llmService, { multimodalSupport: { vision: true, audio: false } });
  await expect(llmService.preparePictures(withPicture, false)).resolves.toBeUndefined();
  expect(hook).not.toHaveBeenCalled();
});
