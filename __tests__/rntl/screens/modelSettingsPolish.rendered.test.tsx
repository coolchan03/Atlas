import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { GenerationProfilesSection } from '../../../src/screens/ModelSettingsScreen/GenerationProfilesSection';
import { ModelRoutingSection } from '../../../src/screens/ModelSettingsScreen/ModelRoutingSection';
import { SystemPromptSection } from '../../../src/screens/ModelSettingsScreen/SystemPromptSection';
import { TextGenerationSection } from '../../../src/screens/ModelSettingsScreen/TextGenerationSection';
import { TextGenerationAdvanced, LiteRTTextGenerationAdvanced } from '../../../src/screens/ModelSettingsScreen/TextGenerationAdvanced';
import { useAppStore } from '../../../src/stores/appStore';
import { useGenerationProfiles } from '../../../src/stores/generationProfileStore';
import { useModelRouting } from '../../../src/stores/modelRoutingStore';
import { resetStores } from '../../utils/testHelpers';
import { createDownloadedModel } from '../../utils/factories';

jest.mock('@react-native-community/slider', () => {
  const { View: SliderView } = require('react-native');
  return { __esModule: true, default: (props: any) => <SliderView {...props} /> };
});

const model = () => createDownloadedModel({ id: 'model-1', name: 'Test text model', engine: 'llama' });

describe('Model Settings polish', () => {
  beforeEach(() => {
    resetStores();
    jest.restoreAllMocks();
    useGenerationProfiles.setState({ profiles: [] });
    useModelRouting.setState({ enabled: false, quickModelId: null, deepModelId: null, allowRemote: false });
  });

  describe('GenerationProfilesSection', () => {
    it('clears the edit state when the profile being edited is deleted', () => {
      const active = model();
      useAppStore.setState({ downloadedModels: [active], activeModelId: active.id });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const screen = render(<GenerationProfilesSection />);
      fireEvent.changeText(screen.getByTestId('generation-profile-name'), 'Careful');
      fireEvent.press(screen.getByTestId('generation-profile-save'));
      const profile = useGenerationProfiles.getState().profiles[0];
      fireEvent.press(screen.getByTestId(`generation-profile-edit-${profile.id}`));
      expect(screen.getByTestId('generation-profile-rename')).toBeTruthy();
      fireEvent.press(screen.getByTestId(`generation-profile-delete-${profile.id}`));
      const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
      const confirm = buttons.find((b: any) => b.style === 'destructive');
      act(() => { confirm?.onPress?.(); });
      expect(useGenerationProfiles.getState().profiles).toHaveLength(0);
      expect(screen.queryByTestId('generation-profile-rename')).toBeNull();
      expect(screen.getByTestId('generation-profile-name').props.value).toBe('');
    });

    it('saves from the keyboard Done action when a valid name is entered', () => {
      const active = model();
      useAppStore.setState({ downloadedModels: [active], activeModelId: active.id });
      const screen = render(<GenerationProfilesSection />);
      fireEvent.changeText(screen.getByTestId('generation-profile-name'), 'Keyboard profile');
      const input = screen.getByTestId('generation-profile-name');
      expect(input.props.returnKeyType).toBe('done');
      fireEvent(input, 'submitEditing');
      expect(useGenerationProfiles.getState().profiles[0]?.name).toBe('Keyboard profile');
    });
  });

  describe('ModelRoutingSection', () => {
    it('shows the selected model with a check mark and updates routing', () => {
      const active = model();
      useAppStore.setState({ downloadedModels: [active], activeModelId: active.id });
      const screen = render(<ModelRoutingSection />);
      expect(screen.getByRole('header', { name: 'Smart local text routing' })).toBeTruthy();
      fireEvent.press(screen.getByTestId('route-quick-picker'));
      expect(screen.getByTestId('route-keep-current').props.accessibilityState).toMatchObject({ selected: true });
      fireEvent.press(screen.getByTestId('route-model-model-1'));
      expect(useModelRouting.getState().quickModelId).toBe('model-1');
      fireEvent.press(screen.getByTestId('route-quick-picker'));
      expect(screen.getByTestId('route-model-model-1').props.accessibilityState).toMatchObject({ selected: true });
      fireEvent.press(screen.getByTestId('route-keep-current'));
      expect(useModelRouting.getState().quickModelId).toBeNull();
    });

    it('warns when a saved routing model is no longer downloaded', () => {
      useModelRouting.setState({ quickModelId: 'gone', deepModelId: null });
      const screen = render(<ModelRoutingSection />);
      expect(screen.getByTestId('route-unavailable')).toBeTruthy();
      expect(screen.getByTestId('route-quick-picker').props.accessibilityLabel).toContain('Model unavailable');
    });
  });

  describe('SystemPromptSection', () => {
    it('updates the system prompt and exposes a labelled input with a test ID', () => {
      const screen = render(<SystemPromptSection />);
      const input = screen.getByTestId('system-prompt-input');
      expect(input.props.accessibilityLabel).toBe('Default system prompt');
      expect(input.props.accessibilityHint).toBeTruthy();
      fireEvent.changeText(input, 'Be brief.');
      expect(useAppStore.getState().settings.systemPrompt).toBe('Be brief.');
    });
  });

  describe('TextGenerationSection', () => {
    it('clamps an oversized saved context and explains the range', () => {
      const active = model();
      useAppStore.setState({ downloadedModels: [active], activeModelId: active.id, modelMaxContext: 32768 });
      useAppStore.getState().updateSettings({ contextLength: 131072 });
      const screen = render(<TextGenerationSection />);
      expect(screen.getByTestId('llama-context-length-value').props.children).toBe('32K');
      expect(screen.getByText(/outside this model's range/)).toBeTruthy();
      expect(screen.getByTestId('llama-context-length-slider').props.maximumValue).toBe(32768);
    });

    it('shows half-K contexts as 1.5K and accepts 512 context steps', () => {
      const active = model();
      useAppStore.setState({ downloadedModels: [active], activeModelId: active.id, modelMaxContext: 32768 });
      useAppStore.getState().updateSettings({ contextLength: 1536 });
      const screen = render(<TextGenerationSection />);
      expect(screen.getByTestId('llama-context-length-value').props.children).toBe('1.5K');
      expect(screen.getByTestId('llama-context-length-slider').props.step).toBe(512);
    });

    it('clamps LiteRT max tokens to the model context and uses aligned 512-token steps', () => {
      const lite = createDownloadedModel({ id: 'lite-1', name: 'LiteRT', engine: 'litert' });
      useAppStore.setState({ downloadedModels: [lite], activeModelId: lite.id, modelMaxContext: 12288 });
      useAppStore.getState().updateSettings({ liteRTMaxTokens: 65536 });
      const screen = render(<TextGenerationSection />);
      expect(screen.getByTestId('litert-max-tokens-value').props.children).toBe('12K');
      expect(screen.getByTestId('litert-max-tokens-slider').props.step).toBe(512);
      expect(screen.getByText(/outside this model's range/)).toBeTruthy();
    });

    it('shows a safe fallback when advanced sampling settings are out of range', () => {
      useAppStore.getState().updateSettings({ topP: 5, repeatPenalty: 0, liteRTTopP: Number.NaN });
      const screen = render(<TextGenerationAdvanced />);
      expect(screen.getByTestId('llama-top-p-value').props.children).toBe('1.00');
      expect(screen.getByTestId('repeat-penalty-value').props.children).toBe('1.00');
      const lite = render(<LiteRTTextGenerationAdvanced />);
      expect(lite.getByTestId('litert-top-p-value').props.children).toBe('0.90');
    });
  });
});
