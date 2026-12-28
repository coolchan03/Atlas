/**
 * Phase 1 failure paths: a failed model load clears native residency but keeps the
 * selection, the next load succeeds, repeated unload/load keeps the picker usable, and a
 * missing image-model file is named with a re-download remedy (no forced load).
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

describe('phase 1 model failure recovery', () => {
  it('releases residency after a failed load, then loads again and keeps the picker usable', async () => {
    const h = await setupChatScreen({ engine: 'llama', platform: 'android' });
    const { activeModelService } = require('../../../src/services/activeModelService');
    const { llmService } = require('../../../src/services/llm');
    const { ModelSelectorModal } = require('../../../src/components/ModelSelectorModal');
    expect(h.useAppStore.getState().activeModelId).toBe('m');
    expect(llmService.isModelLoaded()).toBe(true);

    await activeModelService.unloadTextModel(true);
    h.boundary.llama!.scriptInitFailure();
    await activeModelService.loadTextModel('m').catch(() => undefined);
    expect(h.useAppStore.getState().activeModelId).toBe('m');
    expect(h.useAppStore.getState().loadedTextModelId).toBeNull();
    expect(llmService.isModelLoaded()).toBe(false);
    expect(llmService.getLoadedModelPath()).toBeNull();

    // Recovery, then another switch cycle: each load releases the previous native context.
    h.boundary.llama!.scriptInitFailure(false);
    await activeModelService.loadTextModel('m');
    expect(h.useAppStore.getState().loadedTextModelId).toBe('m');
    expect(llmService.isModelLoaded()).toBe(true);
    await activeModelService.unloadTextModel(true);
    await activeModelService.loadTextModel('m');
    expect(h.useAppStore.getState().loadedTextModelId).toBe('m');

    const picker = h.rtl.render(h.React.createElement(ModelSelectorModal, {
      visible: true, onClose: () => undefined, onSelectModel: () => undefined, onUnloadModel: () => undefined,
      isLoading: false, currentModelPath: llmService.getLoadedModelPath(),
    }));
    await h.rtl.waitFor(() => { expect(picker.queryByTestId('text-model-row-m')).not.toBeNull(); }, { timeout: 4000 });
    expect(picker.queryByTestId('currently-loaded-model')).not.toBeNull();
    picker.unmount();
  }, 30000);

  it('names missing image-model files and offers re-download instead of a forced load', () => {
    const { ImageModelIncompleteError } = require('../../../src/services/modelLoadErrors');
    const { reportModelFailure, clearModelFailure } = require('../../../src/services/modelFailureHandler');
    const { useModelFailureStore } = require('../../../src/stores/modelFailureStore');
    useModelFailureStore.getState().clear();
    const onLoadAnyway = jest.fn();
    reportModelFailure('image', new ImageModelIncompleteError(['vae_decoder.mnn', 'clip_v2.mnn.weight']), { onLoadAnyway });
    const failure = useModelFailureStore.getState().failures.find((f: { modelType: string }) => f.modelType === 'image');
    expect(failure.message).toContain('vae_decoder.mnn');
    expect(failure.message).toContain('clip_v2.mnn.weight');
    expect(failure.message).toMatch(/re-download/i);
    expect(failure.overridable).toBe(false);
    expect(failure.onLoadAnyway).toBeUndefined();
    expect(onLoadAnyway).not.toHaveBeenCalled();
    clearModelFailure('image');
  });
});
