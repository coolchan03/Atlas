/** Theme touches: every palette draws its own ornament in the edge layer; plain looks, imported themes and a background picture show none. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ThemeAtmosphere } from '../../../src/components/ThemeAtmosphere';
import { AtlantisMark } from '../../../src/design/AtlantisMark';
import { useAppStore } from '../../../src/stores/appStore';
import { PALETTES } from '../../../src/theme/appearance';
import { themeMood } from '../../../src/theme/themeMood';

const setAppearance = (appearance: any) => {
  useAppStore.setState({ themeMode: 'light', settings: { ...useAppStore.getState().settings, appearance } });
};

beforeEach(() => setAppearance(undefined));

describe('ThemeAtmosphere', () => {
  it('shows the Atlantis sea ornaments by default', () => {
    const view = render(<ThemeAtmosphere />);
    expect(view.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'atlantis' });
  });

  it('shows blurred glow boxes and bubbles on Aero when effects are on, and no blur when effects are off', () => {
    setAppearance({ palette: 'aero', accent: 'aeroblue', skin: 'aero' });
    const on = render(<ThemeAtmosphere />);
    expect(on.getByTestId('theme-aero-glow-top').props.dataSet).toEqual({ aeroBlur: 'true' });
    expect(on.getByTestId('theme-aero-glow-bottom').props.dataSet).toEqual({ aeroBlur: 'true' });
    on.unmount();

    setAppearance({ palette: 'aero', accent: 'aeroblue', effects: false });
    const off = render(<ThemeAtmosphere />);
    expect(off.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'aero' });
    expect(off.getByTestId('theme-aero-glow-top').props.dataSet).toBeUndefined();
  });

  it('draws one decoration family for every palette', () => {
    for (const palette of PALETTES) {
      setAppearance({ palette: palette.id });
      const view = render(<ThemeAtmosphere />);
      const mood = themeMood({ palette: palette.id });
      expect(view.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: mood });
      expect(mood).not.toBe('plain');
      view.unmount();
    }
  });

  it('draws Retro, Terminal, Neon and soft ornaments', () => {
    for (const palette of ['win95', 'terminal', 'neon', 'ios'] as const) {
      setAppearance({ palette });
      const view = render(<ThemeAtmosphere />);
      expect(view.getByTestId('theme-atmosphere')).toBeTruthy();
      view.unmount();
    }
  });

  it('switches to pixel decorations for the 8-bit font and keeps terminal pixels on the terminal theme', () => {
    setAppearance({ palette: 'sakura', font: 'pixel' });
    const pixel = render(<ThemeAtmosphere />);
    expect(pixel.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'pixel' });
    pixel.unmount();

    setAppearance({ palette: 'terminal', font: 'pixel' });
    const terminal = render(<ThemeAtmosphere />);
    expect(terminal.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'terminal' });
    terminal.unmount();

    setAppearance({ palette: 'sakura', font: 'serif' });
    const serif = render(<ThemeAtmosphere />);
    expect(serif.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'sakura' });
  });

  it('draws nothing for a background picture, Multicolor, an imported theme or a plain look', () => {
    for (const appearance of [
      { palette: 'atlantis', backgroundImage: { uri: 'file:///wall.jpg', dim: 0.4 } },
      { palette: 'aero', layoutMode: 'colorful' },
      { custom: { name: 'Mine', light: { background: '#fff8f0' } } },
      { custom: { name: 'Mine' }, font: 'pixel' },
    ]) {
      setAppearance(appearance);
      const view = render(<ThemeAtmosphere />);
      expect(view.queryByTestId('theme-atmosphere')).toBeNull();
      view.unmount();
    }
  });
});

describe('AtlantisMark', () => {
  it('shows the supplied icon picture for the tile, round and glyph forms', () => {
    for (const variant of ['tile', 'round', 'glyph'] as const) {
      const view = render(<AtlantisMark variant={variant} size={48} />);
      const mark = view.getByTestId('atlantis-mark');
      expect(mark.props.accessibilityLabel).toBe('Atlantis');
      view.unmount();
    }
  });
});
