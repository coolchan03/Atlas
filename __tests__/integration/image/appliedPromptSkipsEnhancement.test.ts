/**
 * Integration: an image prompt the person approved in Improve prompt is not rewritten again by the
 * automatic image prompt enhancement. Real imageGenerationService + real marker module; only the
 * native text and image leaves are faked.
 */
import { installNativeBoundary, GB, requireRTL } from '../../harness/nativeBoundary';
import { createONNXImageModel, createDownloadedModel } from '../../utils/factories';

describe('applied prompt skips the automatic image prompt enhancement', () => {
  it('uses the approved wording unchanged and consumes its marker once', async () => {
    const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
    requireRTL();
    const { llmService } = require('../../../src/services/llm');
    const { hardwareService } = require('../../../src/services/hardware');
    const { imageGenerationService } = require('../../../src/services/imageGenerationService');
    const { localDreamGeneratorService } = require('../../../src/services/localDreamGenerator');
    const { useAppStore, useChatStore } = require('../../../src/stores');
    const { clearAppliedImagePrompts, consumeAppliedImagePrompt, markAppliedImagePrompt } = require('../../../src/prompts/appliedImagePrompts');
    clearAppliedImagePrompts();

    boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
    await hardwareService.refreshMemoryInfo();
    await llmService.loadModel('/models/small.gguf');
    const textModel = createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf' });
    const imageModel = createONNXImageModel({ id: 'sd', name: 'SD', modelPath: '/models/sd', backend: 'mnn' });
    useAppStore.setState({ downloadedModels: [textModel], activeModelId: 'llm', downloadedImageModels: [imageModel], activeImageModelId: 'sd' });
    useAppStore.getState().updateSettings({ imageThreads: 4, imageUseOpenCL: false, imageAllowCpuFallback: true, enhanceImagePrompts: true, imageSteps: 8 });

    const approved = 'Two red foxes in snow, natural winter light, fine fur detail, eye-level wildlife photograph. No buildings.';
    // If enhancement ran, this is the text it would send to the image generator.
    boundary.llama!.scriptCompletion({ text: 'something else entirely' });
    markAppliedImagePrompt(approved);

    boundary.diffusion.module.getLoadedModelPath.mockResolvedValue(imageModel.modelPath);
    await localDreamGeneratorService.loadModel(imageModel.modelPath, 4, {});

    const conversationId = useChatStore.getState().createConversation('lrt');
    await imageGenerationService.generateImage({ prompt: approved, conversationId });

    const nativePrompt = String(boundary.diffusion.calls.generateImage[0].prompt);
    expect(nativePrompt).toBe(approved);
    expect(nativePrompt).not.toContain('something else');
    expect(consumeAppliedImagePrompt(approved)).toBe(false);
    clearAppliedImagePrompts();
  });
});
