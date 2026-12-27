/** The image engine picker offers Auto / CPU for imported checkpoints and saves the choice. */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ImageBackendModePicker } from '../../../src/components/ImageBackendModePicker';
import { useAppStore } from '../../../src/stores/appStore';

describe('ImageBackendModePicker', () => {
  beforeEach(() => useAppStore.setState({ settings: { ...useAppStore.getState().settings, imageBackendMode: 'auto', imageAllowCpuFallback: false } }));

  it('offers Auto or CPU for imported checkpoints, with no separate Vulkan or OpenCL choice', () => {
    const view = render(<ImageBackendModePicker backend="sdcpp" />);
    expect(view.queryByTestId('image-engine-vulkan')).toBeNull();
    expect(view.queryByTestId('image-engine-opencl')).toBeNull();
    expect(view.getByTestId('image-engine-auto')).toBeTruthy();
    expect(view.getByTestId('image-engine-cpu')).toBeTruthy();
    expect(view.getByTestId('image-cpu-fallback-opt-in')).toBeTruthy();
    fireEvent.press(view.getByTestId('image-engine-cpu'));
    expect(useAppStore.getState().settings.imageBackendMode).toBe('cpu');
    expect(view.queryByTestId('image-cpu-fallback-opt-in')).toBeNull();
    fireEvent.press(view.getByTestId('image-engine-auto'));
    expect(useAppStore.getState().settings.imageBackendMode).toBe('auto');
  });

  it('shows a saved old Vulkan or OpenCL choice as Auto', () => {
    useAppStore.setState({ settings: { ...useAppStore.getState().settings, imageBackendMode: 'vulkan' } });
    const view = render(<ImageBackendModePicker backend="sdcpp" />);
    fireEvent.press(view.getByTestId('image-engine-auto'));
    expect(useAppStore.getState().settings.imageBackendMode).toBe('auto');
    expect(view.getByText(/The GPU is tried first/)).toBeTruthy();
  });

  it('MNN models offer Auto or CPU', () => {
    const mnn = render(<ImageBackendModePicker backend="mnn" />);
    expect(mnn.queryByTestId('image-engine-vulkan')).toBeNull();
    expect(mnn.getByTestId('image-engine-cpu')).toBeTruthy();
  });
});
