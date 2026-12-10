import { requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useRoute: () => ({ params: {} }) }));

// Opening the camera tab warms the selected picture model, if the person turned that on and it was released.
const picture = { id: 'm2', name: 'Picture model', fileName: 'p.gguf', filePath: '/m/p.gguf', fileSize: 1, engine: 'llama', mmProjPath: '/m/p-mmproj.gguf' };

describe('camera tab pre-staging', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  it('loads the selected picture model when the camera opens, if it was released and the setting is on', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { useAppStore } = require('../../src/stores/appStore');
    const { TranslatorScreen } = require('../../src/translator/TranslatorScreen');
    const { useTranslator } = require('../../src/translator/store');
    const { activeModelService } = require('../../src/services/activeModelService');
    const load = jest.spyOn(activeModelService, 'loadTextModel').mockResolvedValue(undefined);

    useAppStore.setState((s: any) => ({
      downloadedModels: [picture], activeModelId: 'm2', loadedTextModelId: null,
      settings: { ...s.settings, preStageModels: true },
    }));
    useTranslator.setState({ mode: 'text', to: 'en-US' });

    rtl.render(React.createElement(TranslatorScreen));
    expect(load).not.toHaveBeenCalled(); // still on the text tab

    await rtl.act(async () => { useTranslator.setState({ mode: 'camera' }); });
    await rtl.waitFor(() => expect(load).toHaveBeenCalledWith('m2'));
  });

  it('does nothing when the setting is off, which is the default', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { useAppStore } = require('../../src/stores/appStore');
    const { TranslatorScreen } = require('../../src/translator/TranslatorScreen');
    const { useTranslator } = require('../../src/translator/store');
    const { activeModelService } = require('../../src/services/activeModelService');
    const load = jest.spyOn(activeModelService, 'loadTextModel').mockResolvedValue(undefined);

    useAppStore.setState((s: any) => ({
      downloadedModels: [picture], activeModelId: 'm2', loadedTextModelId: null,
      settings: { ...s.settings, preStageModels: undefined },
    }));
    useTranslator.setState({ mode: 'camera', to: 'en-US' });

    rtl.render(React.createElement(TranslatorScreen));
    await rtl.act(async () => { await Promise.resolve(); });
    expect(load).not.toHaveBeenCalled();
  });
});
