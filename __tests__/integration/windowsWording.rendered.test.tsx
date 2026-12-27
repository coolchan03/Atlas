/** The Windows build does not mention phone or NPU, and no build offers Vulkan as a separate choice. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('shows no phone, NPU or Vulkan wording in the Windows build card or text backend picker', () => {
  installNativeBoundary({ fs: true });
  (globalThis as { atlasHost?: unknown }).atlasHost = { kind: 'electron', platform: 'win32' };
  const rtl = requireRTL();
  const React = require('react');
  const { resetBuildCapabilities } = require('../../src/services/buildCapabilities');
  resetBuildCapabilities();
  const { BuildFeaturesCard } = require('../../src/components/BuildFeaturesCard');
  const { BackendSelector } = require('../../src/components/settings/textGenAdvancedSections');

  const card = rtl.render(React.createElement(BuildFeaturesCard));
  const cardText = JSON.stringify(card.toJSON());
  expect(cardText).not.toMatch(/phone|NPU|Vulkan|LiteRT/i);
  expect(card.getByText(/CPU or a supported GPU/)).toBeTruthy();
  card.unmount();

  const backends = rtl.render(React.createElement(BackendSelector));
  const backendText = JSON.stringify(backends.toJSON());
  expect(backendText).not.toMatch(/phone|NPU|Vulkan|CUDA|OpenCL/i);
  expect(backends.getByText('Automatic')).toBeTruthy();
  expect(backends.getByText('CPU only')).toBeTruthy();
  expect(backends.queryByTestId('backend-vulkan-button')).toBeNull();
  resetBuildCapabilities();
});
