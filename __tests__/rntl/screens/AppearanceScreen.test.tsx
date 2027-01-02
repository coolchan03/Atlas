/**
 * Settings > Appearance & AI style: picking an accent recolors the screen, the AI style goes into prompts,
 * Identity & Mascots controls update the appearance, and route params open the matching fold.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

let mockSection: string | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: jest.fn(),
    navigate: jest.fn(),
    getState: () => mockSection
      ? { index: 1, routes: [{ name: 'SettingsTab' }, { name: 'Appearance', params: { section: mockSection } }] }
      : undefined,
  }),
}));

import { AppearanceScreen } from '../../../src/screens/AppearanceScreen';
import { useAppStore } from '../../../src/stores/appStore';
import { resolveAgentPrompt } from '../../../src/services/agentPrompt';

describe('AppearanceScreen', () => {
  beforeEach(() => {
    mockSection = undefined;
    useAppStore.setState({ themeMode: 'light', settings: { ...useAppStore.getState().settings, appearance: undefined, aiStyle: undefined } });
  });

  it('starts short: only the quick look is open, and every other group opens with one tap', () => {
    const view = render(<AppearanceScreen />);
    expect(view.getByTestId('skin-ios')).toBeTruthy();
    expect(view.queryByTestId('accent-blue')).toBeNull();
    expect(view.queryByTestId('ai-length-brief')).toBeNull();
    fireEvent.press(view.getByTestId('fold-colors'));
    expect(view.getByTestId('accent-blue')).toBeTruthy();
    fireEvent.press(view.getByTestId('fold-colors'));
    expect(view.queryByTestId('accent-blue')).toBeNull();
  });

  it('recolors with the picked accent', () => {
    const view = render(<AppearanceScreen />);
    fireEvent.press(view.getByTestId('fold-colors'));
    fireEvent.press(view.getByTestId('fold-chat'));
    const before = StyleSheet.flatten(view.getByText('Preview').props.style).color;
    fireEvent.press(view.getByTestId('accent-blue'));
    const after = StyleSheet.flatten(view.getByText('Preview').props.style).color;
    expect(before).not.toBe(after);
    expect(after).toBe('#1D4ED8');
  });

  it('"Surprise me" picks a new look and "Reset the look" brings the default back', () => {
    const view = render(<AppearanceScreen />);
    fireEvent.press(view.getByTestId('fold-colors'));
    fireEvent.press(view.getByTestId('accent-blue'));
    fireEvent.press(view.getByTestId('look-surprise'));
    const { appearance } = useAppStore.getState().settings;
    expect(appearance?.palette).toBeTruthy();
    expect(appearance?.accent).toBeTruthy();
    fireEvent.press(view.getByTestId('look-reset'));
    expect(useAppStore.getState().settings.appearance?.accent).toBeUndefined();
    expect(useAppStore.getState().settings.appearance?.palette).toBeUndefined();
  });

  it('picking a style sets the colors, font, chat style and shape together, and Atlantis puts it back', () => {
    const view = render(<AppearanceScreen />);
    expect(view.getByTestId('skin-none')).toBeTruthy();
    expect(view.getByTestId('theme-preview')).toBeTruthy();
    fireEvent.press(view.getByTestId('skin-ios'));
    expect(useAppStore.getState().settings.appearance).toMatchObject({ skin: 'ios', palette: 'ios', accent: 'iosblue', font: 'sans', chatLayout: 'bubbles' });
    fireEvent.press(view.getByTestId('skin-retro'));
    expect(useAppStore.getState().settings.appearance).toMatchObject({ skin: 'retro', palette: 'win95', accent: 'navy95' });
    fireEvent.press(view.getByTestId('skin-none'));
    expect(useAppStore.getState().settings.appearance?.skin).toBeUndefined();
  });

  it('puts the chosen AI style into the system prompt', () => {
    const view = render(<AppearanceScreen />);
    fireEvent.press(view.getByTestId('fold-ai'));
    fireEvent.press(view.getByText('Brief'));
    fireEvent.press(view.getByText('Playful'));
    const prompt = resolveAgentPrompt(undefined, 'You are helpful.');
    expect(prompt).toMatch(/Keep answers short/);
    expect(prompt).toMatch(/playful/i);
  });

  it('shows Identity & Mascots controls and saves density, mascot visibility and motion choices', () => {
    const view = render(<AppearanceScreen />);
    expect(view.queryByTestId('identity-mode-standard')).toBeNull();
    fireEvent.press(view.getByTestId('fold-identity'));
    expect(view.getByTestId('appearance-identity')).toBeTruthy();
    expect(view.getByTestId('identity-mode-standard').props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(view.getByTestId('identity-mode-minimal'));
    fireEvent.press(view.getByTestId('identity-mode-full'));
    expect((useAppStore.getState().settings.appearance as any)?.characterArtMode).toBe('full');
    fireEvent.press(view.getByTestId('identity-mode-minimal'));
    expect((useAppStore.getState().settings.appearance as any)?.characterArtMode).toBe('minimal');

    fireEvent.press(view.getByTestId('identity-mascot-visible-off'));
    expect((useAppStore.getState().settings.appearance as any)?.mascotVisible).toBe(false);
    fireEvent.press(view.getByTestId('identity-mascot-visible-on'));
    expect((useAppStore.getState().settings.appearance as any)?.mascotVisible).toBe(true);

    fireEvent.press(view.getByTestId('identity-motion-off'));
    expect((useAppStore.getState().settings.appearance as any)?.characterMotion).toBe(false);
    fireEvent.press(view.getByTestId('identity-motion-on'));
    expect((useAppStore.getState().settings.appearance as any)?.characterMotion).toBe(true);
    expect(view.getByTestId('identity-pack').props.children).toContain('Shelly illustrated pack');
  });

  it('opens the matching fold from a Settings section deep link', () => {
    mockSection = 'identity';
    const view = render(<AppearanceScreen />);
    expect(view.getByTestId('fold-identity').props.accessibilityState).toMatchObject({ expanded: true });
    expect(view.getByTestId('identity-mode-standard')).toBeTruthy();
    view.unmount();

    mockSection = 'accessibility';
    const second = render(<AppearanceScreen />);
    expect(second.getByTestId('fold-colors').props.accessibilityState).toMatchObject({ expanded: true });
    expect(second.getByTestId('accent-blue')).toBeTruthy();
  });
});

describe('AppearanceScreen effects and motion', () => {
  beforeEach(() => {
    mockSection = undefined;
  });

  it('turns shadows off and sets motion, and the defaults show as Atlantis and tide', () => {
    const view = render(<AppearanceScreen />);
    fireEvent.press(view.getByTestId('fold-colors'));
    expect(view.getByTestId('palette-atlantis').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('accent-tide').props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(view.getByTestId('effects-false'));
    expect(useAppStore.getState().settings.appearance?.effects).toBe(false);
    fireEvent.press(view.getByTestId('effects-true'));
    expect(useAppStore.getState().settings.appearance?.effects).toBeUndefined();
    fireEvent.press(view.getByTestId('motion-reduced'));
    expect(useAppStore.getState().settings.appearance?.motion).toBe('reduced');
    fireEvent.press(view.getByTestId('motion-system'));
    expect(useAppStore.getState().settings.appearance?.motion).toBeUndefined();
  });

  it('updates the live preview near the top as style, font, text size, shape, density and chat layout change', () => {
    useAppStore.setState({ themeMode: 'light', settings: { ...useAppStore.getState().settings, appearance: undefined, aiStyle: undefined } });
    const view = render(<AppearanceScreen />);
    const styleOf = (testID: string) => StyleSheet.flatten(view.getByTestId(testID).props.style) as Record<string, any>;
    expect(view.getByText('Live preview')).toBeTruthy();
    expect(view.getByTestId('theme-preview')).toBeTruthy();

    fireEvent.press(view.getByTestId('skin-ios'));
    expect(styleOf('theme-preview-button').borderColor).toBe('#007AFF');
    expect(styleOf('theme-preview-reply').backgroundColor).toBeTruthy();

    fireEvent.press(view.getByTestId('fold-colors'));
    fireEvent.press(view.getByTestId('font-classic'));
    expect(styleOf('theme-preview-bar-title').fontFamily).toBe('serif');
    const normalSize = styleOf('theme-preview-reply-text').fontSize as number;
    fireEvent.press(view.getByTestId('text-size-xlarge'));
    expect(styleOf('theme-preview-reply-text').fontSize as number).toBeGreaterThan(normalSize);
    fireEvent.press(view.getByTestId('effects-false'));
    expect(styleOf('theme-preview-card').boxShadow).toBeUndefined();
    fireEvent.press(view.getByTestId('decorations-false'));
    expect(view.queryByTestId('theme-preview-decoration')).toBeNull();

    fireEvent.press(view.getByTestId('fold-shape'));
    fireEvent.press(view.getByTestId('corner-radius-pills'));
    expect(styleOf('theme-preview-button').borderRadius).toBe(999);

    fireEvent.press(view.getByTestId('fold-workspace'));
    const comfortablePadding = styleOf('theme-preview-card').padding as number;
    fireEvent.press(view.getByTestId('density-compact'));
    expect(styleOf('theme-preview-card').padding as number).toBeLessThan(comfortablePadding);

    fireEvent.press(view.getByTestId('fold-chat'));
    fireEvent.press(view.getByTestId('chat-layout-clean'));
    expect(styleOf('theme-preview-reply').backgroundColor).toBeUndefined();
    fireEvent.press(view.getByTestId('chat-layout-bubbles'));
    expect(styleOf('theme-preview-reply').backgroundColor).toBeTruthy();
  });
});
