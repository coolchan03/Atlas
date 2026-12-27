import React from 'react';
import { StyleSheet } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';

const mockState: {
  localModels: Array<{ id: string; name: string }>;
  servers: Array<{ id: string; name: string }>;
  discoveredModels: Record<string, Array<{ id: string; name: string }>>;
} = {
  localModels: [],
  servers: [],
  discoveredModels: {},
};

jest.mock('../../../src/stores/appStore', () => ({
  useAppStore: (selector: any) => selector({ downloadedModels: mockState.localModels }),
}));

jest.mock('../../../src/stores/remoteServerStore', () => ({
  useRemoteServerStore: (selector: any) => selector({ servers: mockState.servers, discoveredModels: mockState.discoveredModels }),
}));

import { ModelChips } from '../../../src/components/ModelChips';

const colors = {
  primary: '#F0A53A',
  onPrimary: '#000000',
  background: '#0F131A',
  surface: '#171C25',
  text: '#EDEBE6',
  textMuted: '#7D8290',
};

describe('ModelChips', () => {
  beforeEach(() => {
    mockState.localModels = [];
    mockState.servers = [];
    mockState.discoveredModels = {};
  });

  it('shows local models, lets the person pick one, and lets the current model clear it', () => {
    mockState.localModels = [{ id: 'local-1', name: 'Local Llama' }];
    const onChange = jest.fn();
    const { getByTestId, getByText } = render(<ModelChips value="local-1" onChange={onChange} colors={colors} />);

    expect(getByText('Local Llama')).toBeTruthy();
    expect(StyleSheet.flatten(getByTestId('model-chip-local-local-1').props.style).backgroundColor).toBe(colors.primary);
    expect(StyleSheet.flatten(getByText('Local Llama').props.style).color).toBe(colors.onPrimary);

    fireEvent.press(getByTestId('model-chip-current'));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('does not list remote models unless includeRemote is on', () => {
    mockState.localModels = [{ id: 'local-1', name: 'Local Llama' }];
    mockState.servers = [{ id: 'server-1', name: 'Home PC' }];
    mockState.discoveredModels = { 'server-1': [{ id: 'remote-1', name: 'Qwen 3' }] };
    const view = render(<ModelChips value="" onChange={jest.fn()} colors={colors} />);
    expect(view.queryByText('Qwen 3 · Home PC')).toBeNull();
  });

  it('lists remote models with their server label and returns the model id', () => {
    mockState.localModels = [{ id: 'local-1', name: 'Local Llama' }];
    mockState.servers = [{ id: 'server-1', name: 'Home PC' }, { id: 'server-2', name: '' }];
    mockState.discoveredModels = {
      'server-1': [{ id: 'remote-1', name: 'Qwen 3' }],
      'server-2': [{ id: '/models/gemma-3.gguf', name: '' }],
    };
    const onChange = jest.fn();
    const view = render(<ModelChips value="remote-1" onChange={onChange} colors={colors} includeRemote />);

    expect(view.getByText('Qwen 3 · Home PC')).toBeTruthy();
    expect(view.getByText('gemma-3 · Remote server')).toBeTruthy();
    const remoteChip = view.getByTestId('model-chip-remote-remote-1');
    expect(remoteChip.props.accessibilityLabel).toBe('Qwen 3 on Home PC');
    expect(StyleSheet.flatten(remoteChip.props.style).backgroundColor).toBe(colors.primary);
    expect(StyleSheet.flatten(view.getByText('Qwen 3 · Home PC').props.style).color).toBe(colors.onPrimary);

    fireEvent.press(view.getByTestId('model-chip-remote-/models/gemma-3.gguf'));
    expect(onChange).toHaveBeenCalledWith('/models/gemma-3.gguf');
  });

  it('skips a remote model that has the same id as a downloaded local model', () => {
    mockState.localModels = [{ id: 'shared-model', name: 'Local Copy' }];
    mockState.servers = [{ id: 'server-1', name: 'Home PC' }];
    mockState.discoveredModels = { 'server-1': [{ id: 'shared-model', name: 'Remote Copy' }] };
    const view = render(<ModelChips value="" onChange={jest.fn()} colors={colors} includeRemote />);
    expect(view.getAllByText('Local Copy')).toHaveLength(1);
    expect(view.queryByText(/Remote Copy/)).toBeNull();
  });

  it('shows a compact one-line hint when there are no models', () => {
    const view = render(<ModelChips value="" onChange={jest.fn()} colors={colors} includeRemote />);
    expect(view.getByTestId('model-chips-empty').props.children).toBe('No models found. Download a local model or connect a remote server.');
    expect(view.queryByText('No models downloaded yet')).toBeNull();
  });
});
