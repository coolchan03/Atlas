import { requireRTL } from '../harness/nativeBoundary';

/**
 * The Windows and web builds run engines the Android libraries do not exist for. Asking about such a feature must answer
 * (not crash), nothing that can never run there is offered beside the feature it belongs to, and Settings still lists it.
 */
describe.each(['windows', 'web'] as const)('the %s build', (target) => {
  afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; delete (globalThis as { document?: unknown }).document; });

  it('shows the Models tab notes without crashing, leaves Android-only engines out, and lists them in Settings', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { NativeModules, Platform } = require('react-native');
    Platform.OS = 'android'; // the web build's stand-in reports Android, as the real one does
    // The device boundary: what the Windows bridge or browser reports, and the engines the web build carries.
    if (target === 'windows') (globalThis as { atlasHost?: unknown }).atlasHost = {};
    else (globalThis as { document?: unknown }).document = {};
    NativeModules.DeviceMemoryModule = { ...(NativeModules.DeviceMemoryModule ?? {}), buildInfo: { abi: 'wasm32', nativeLibs: ['librnllama_wasm.so', 'libsherpa-onnx_wasm.so', 'librnwhisper_wasm.so'] } };
    require('../../src/services/buildCapabilities').resetBuildCapabilities();
    const { MissingFeatureForTab } = require('../../src/components/MissingFeatureNote');
    const { BuildFeaturesCard } = require('../../src/components/BuildFeaturesCard');
    const { BackendSelector } = require('../../src/components/settings/textGenAdvancedSections');

    const tabs = rtl.render(React.createElement(MissingFeatureForTab, { tab: 'text' }));
    expect(tabs.queryByTestId('missing-liteRt')).toBeNull();
    expect(tabs.queryByTestId('missing-localAi')).toBeNull();
    tabs.unmount();

    const backends = rtl.render(React.createElement(BackendSelector));
    expect(backends.queryByText(/NPU/)).toBeNull();
    expect(backends.queryByText(/OpenCL/)).toBeNull();
    backends.unmount();

    const card = rtl.render(React.createElement(BuildFeaturesCard));
    expect(card.getByText('LiteRT models: not in this version')).toBeTruthy();
    expect(card.getAllByText('Only in the Android app.').length).toBeGreaterThan(0);
    if (target === 'web') expect(card.getByText('Image generation: not in this version')).toBeTruthy();
    card.unmount();
  });
});
