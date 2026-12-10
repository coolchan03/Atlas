/**
 * Detach the picture file of the model that is running: the record forgets it AND the running model stops taking pictures
 * (the projector is released from the live context). A different model's picture file is left alone. Only the native
 * llama context is faked (device boundary).
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { installNativeBoundary({ fs: true }); });

const gemma = (id: string) => ({
  id, name: 'Gemma', engine: 'llama', filePath: '/models/gemma.gguf', mmProjPath: '/models/mmproj-gemma.gguf',
  mmProjFileName: 'mmproj-gemma.gguf', isVisionModel: true,
}) as any;

function liveContext() {
  const releaseMultimodal = jest.fn(async () => undefined);
  const { llmService } = require('../../../src/services/llm');
  Object.assign(llmService, { context: { releaseMultimodal }, multimodalInitialized: true, multimodalSupport: { vision: true, audio: false } });
  return { releaseMultimodal, llmService };
}

async function saveModels(models: any[]) {
  const RNFS = require('react-native-fs');
  for (const m of models) { await RNFS.writeFile(m.filePath, 'gguf', 'utf8'); await RNFS.writeFile(m.mmProjPath, 'mmproj', 'utf8'); }
  const { saveModelsList } = require('../../../src/services/modelManager/storage');
  await saveModelsList(models);
  require('../../../src/stores').useAppStore.getState().setDownloadedModels(models);
}

it('releases the picture file from the running model when it is detached', async () => {
  const { useAppStore } = require('../../../src/stores');
  const { modelManager } = require('../../../src/services/modelManager');
  const { releaseMultimodal, llmService } = liveContext();
  await saveModels([gemma('gemma-1')]);
  useAppStore.setState({ loadedTextModelId: 'gemma-1' });

  await modelManager.detachAttachment('gemma-1', 'vision');

  expect(useAppStore.getState().downloadedModels[0].mmProjPath).toBeUndefined();
  expect(releaseMultimodal).toHaveBeenCalledTimes(1);
  expect(llmService.supportsVision()).toBe(false);
});

it('leaves a picture file alone when the detached model is not the one running', async () => {
  const { useAppStore } = require('../../../src/stores');
  const { modelManager } = require('../../../src/services/modelManager');
  const { releaseMultimodal } = liveContext();
  await saveModels([gemma('gemma-1'), gemma('gemma-2')]);
  useAppStore.setState({ loadedTextModelId: 'gemma-2' });

  await modelManager.detachAttachment('gemma-1', 'vision');

  expect(releaseMultimodal).not.toHaveBeenCalled();
});
