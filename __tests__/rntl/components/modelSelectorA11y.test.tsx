/** Accessibility roles, labels and states on the model selector sheet. */
import { installNativeBoundary, requireRTL, GB } from '../../harness/nativeBoundary';
import { createDownloadedModel } from '../../utils/factories';

it('exposes tabs and model choices with labels and states, and browses more models', () => {
  installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const React = require('react');
  const rtl = requireRTL();
  const { useAppStore } = require('../../../src/stores');
  const { ModelSelectorModal } = require('../../../src/components/ModelSelectorModal');
  const model = createDownloadedModel({ id: 'a', name: 'Model A', engine: 'llama', filePath: '/models/a.gguf', fileName: 'a.gguf' });
  useAppStore.setState({ downloadedModels: [model], activeModelId: 'a' });
  const onBrowseModels = jest.fn();
  const view = rtl.render(React.createElement(ModelSelectorModal, {
    visible: true, onClose: () => {}, onSelectModel: jest.fn(), onUnloadModel: () => {},
    isLoading: false, currentModelPath: '/models/a.gguf', onBrowseModels,
  }));

  const textTab = view.getByTestId('model-tab-text');
  expect(textTab.props.accessibilityRole).toBe('tab');
  expect(textTab.props.accessibilityLabel).toBe('Text models');
  expect(textTab.props.accessibilityState).toMatchObject({ selected: true, disabled: false });
  const imageTab = view.getByTestId('model-tab-image');
  expect(imageTab.props.accessibilityLabel).toBe('Image models');
  expect(imageTab.props.accessibilityState).toMatchObject({ selected: false, disabled: false });

  rtl.fireEvent.press(view.getByTestId('model-tab-image'));
  expect(view.getByTestId('model-tab-image').props.accessibilityState).toMatchObject({ selected: true });
  expect(view.getByText('Available Models').props.accessibilityRole).toBe('header');
  const browse = view.getByLabelText('Browse image models to download');
  expect(browse.props.accessibilityRole).toBe('button');
  rtl.fireEvent.press(browse);
  expect(onBrowseModels).toHaveBeenCalledWith('image');
});
