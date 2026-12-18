/** The Windows app says GPU on a model card, not NPU/GPU: the Windows PC has no NPU (device feedback row 22). Phones keep NPU/GPU. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

const model = { id: 'm', name: 'Gemma', author: 'google', description: 'A model', modelType: 'text', paramCount: 2, fileSize: 1 } as any;

it('labels the accelerator GPU in the Windows app and NPU/GPU on the phone', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { StandardModelCardContent } = require('../../src/components/ModelCardContent');
  const props = { model, credibility: undefined, credibilityInfo: null, supportsAcceleration: true };

  const phone = rtl.render(React.createElement(StandardModelCardContent, props));
  expect(phone.getByTestId('npu-gpu-badge').props.children ?? phone.getByText('NPU/GPU')).toBeTruthy();
  phone.unmount();

  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const windows = rtl.render(React.createElement(StandardModelCardContent, props));
  expect(windows.getByText('GPU')).toBeTruthy();
  expect(windows.queryByText('NPU/GPU')).toBeNull();
});
