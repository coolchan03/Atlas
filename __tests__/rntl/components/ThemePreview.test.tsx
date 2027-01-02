/**
 * ThemePreview: the small sample at the top of Appearance must reflect the chosen font, text size,
 * density, shape, chat layout, theme/accent, shadows and decorations.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { ThemePreview } from '../../../src/components/ThemePreview';
import { useAppStore } from '../../../src/stores/appStore';
import { FONT_CHOICES, type Appearance } from '../../../src/theme/appearance';
import { getTheme } from '../../../src/theme';
import { lookBackground, messageLookStyle } from '../../../src/theme/messageLooks';

const baseSettings = () => useAppStore.getState().settings;

function renderPreview(appearance: Appearance) {
  useAppStore.setState({ themeMode: 'light', settings: { ...baseSettings(), appearance } });
  return render(<ThemePreview appearance={appearance} />);
}

const flattened = (view: ReturnType<typeof render>, testID: string) =>
  StyleSheet.flatten(view.getByTestId(testID).props.style) as Record<string, number | string | undefined>;

describe('ThemePreview', () => {
  afterEach(() => {
    useAppStore.setState({ themeMode: 'light', settings: { ...baseSettings(), appearance: undefined } });
  });

  it('shows the chosen font families and text size', () => {
    const normal = renderPreview({ font: 'classic', textSize: 'normal' });
    const classic = FONT_CHOICES.find((f) => f.id === 'classic')!;
    expect(flattened(normal, 'theme-preview-bar-title').fontFamily).toBe(classic.heading);
    expect(flattened(normal, 'theme-preview-reply-text').fontFamily).toBe(classic.body);
    const normalSize = flattened(normal, 'theme-preview-reply-text').fontSize as number;
    normal.unmount();

    const large = renderPreview({ font: 'serif', textSize: 'xlarge' });
    const serif = FONT_CHOICES.find((f) => f.id === 'serif')!;
    expect(flattened(large, 'theme-preview-reply-text').fontFamily).toBe(serif.body);
    expect(flattened(large, 'theme-preview-reply-text').fontSize as number).toBeGreaterThan(normalSize);
    expect(flattened(large, 'theme-preview-card-meta').fontSize as number).toBeGreaterThan(13);
  });

  it('shows square, round and pill shapes from the chosen corner setting', () => {
    const square = renderPreview({ cornerRadius: 0 });
    expect(flattened(square, 'theme-preview-card').borderRadius).toBe(0);
    expect(flattened(square, 'theme-preview-button').borderRadius).toBe(0);
    square.unmount();

    const round = renderPreview({ cornerRadius: 2 });
    expect(flattened(round, 'theme-preview-card').borderRadius).toBe(28);
    round.unmount();

    const pills = renderPreview({ shapePreset: 'extra-rounded' });
    expect(flattened(pills, 'theme-preview-button').borderRadius).toBe(999);
    expect(flattened(pills, 'theme-preview-card').borderRadius).toBe(28);
  });

  it('changes spacing with compact, comfortable and spacious density', () => {
    const compact = renderPreview({ density: 'compact' });
    const compactPadding = flattened(compact, 'theme-preview-card').padding as number;
    compact.unmount();

    const comfortable = renderPreview({ density: 'comfortable' });
    const comfortablePadding = flattened(comfortable, 'theme-preview-card').padding as number;
    comfortable.unmount();

    const spacious = renderPreview({ density: 'spacious' });
    const spaciousPadding = flattened(spacious, 'theme-preview-card').padding as number;
    expect(compactPadding).toBeLessThan(comfortablePadding);
    expect(comfortablePadding).toBeLessThan(spaciousPadding);
    expect(flattened(spacious, 'theme-preview-body').padding as number).toBeGreaterThan(12);
  });

  it('changes the reply bubble for clean, bubbles and messaging-app layouts', () => {
    const clean = renderPreview({ chatLayout: 'clean' });
    expect(flattened(clean, 'theme-preview-reply').backgroundColor).toBeUndefined();
    expect(flattened(clean, 'theme-preview-reply').borderWidth).toBeUndefined();
    expect(clean.queryByTestId('theme-preview-user-label')).toBeNull();
    clean.unmount();

    const bubbles = renderPreview({ chatLayout: 'bubbles' });
    const colors = getTheme('light', { chatLayout: 'bubbles' }).colors;
    expect(flattened(bubbles, 'theme-preview-reply').backgroundColor).toBe(colors.surface);
    expect(flattened(bubbles, 'theme-preview-reply').borderWidth).toBeGreaterThan(0);
    bubbles.unmount();

    const whatsapp = renderPreview({ chatLayout: 'whatsapp' });
    const look = messageLookStyle('whatsapp', true, false);
    expect(flattened(whatsapp, 'theme-preview-user').backgroundColor).toBe(look.bubble.backgroundColor);
    expect(flattened(whatsapp, 'theme-preview-user-text').color).toBe(look.textColor);
    expect(flattened(whatsapp, 'theme-preview').backgroundColor).toBe(lookBackground('whatsapp', false));
    whatsapp.unmount();

    const discord = renderPreview({ chatLayout: 'discord' });
    expect(discord.getByTestId('theme-preview-user-label').props.children).toBe('You');
    expect(discord.getByTestId('theme-preview-reply-label').props.children).toBe('Shelly');
  });

  it('shows accent changes, shadows and decorations', () => {
    const accent = renderPreview({ accent: 'blue' });
    expect(flattened(accent, 'theme-preview-button').borderColor).toBe(getTheme('light', { accent: 'blue' }).colors.primary);
    accent.unmount();

    const aero = renderPreview({ skin: 'aero' });
    expect(flattened(aero, 'theme-preview-card').boxShadow).toBe(getTheme('light', { skin: 'aero' }).shadows.medium.boxShadow);
    expect(aero.getByTestId('theme-preview-decoration')).toBeTruthy();
    aero.unmount();

    const flat = renderPreview({ skin: 'aero', effects: false });
    expect(flattened(flat, 'theme-preview-card').boxShadow).toBeUndefined();
    flat.unmount();

    const plain = renderPreview({ decorationEnabled: false });
    expect(plain.queryByTestId('theme-preview-decoration')).toBeNull();
  });
});
