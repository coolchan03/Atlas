/** Theme decorations follow the person's look from the app store through the theme hook to the screen layer. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ThemeAtmosphere } from '../../../src/components/ThemeAtmosphere';
import { useAppStore } from '../../../src/stores/appStore';
import { SKINS } from '../../../src/theme/appearance';

const setAppearance = (appearance: any) => {
  useAppStore.setState({ themeMode: 'dark', settings: { ...useAppStore.getState().settings, appearance } });
};

describe('theme decorations integration', () => {
  it('gives every skin a decoration layer when a screen is shown', () => {
    for (const skin of SKINS) {
      setAppearance({ skin: skin.id });
      const view = render(<ThemeAtmosphere />);
      const art = view.getByTestId('theme-atmosphere').props.dataSet?.themeArt;
      expect(art).toBeTruthy();
      expect(art).not.toBe('plain');
      view.unmount();
    }
  });

  it('shows no decorations behind a background picture or an imported theme', () => {
    setAppearance({ palette: 'atlantis', backgroundImage: { uri: 'file:///wall.jpg', dim: 0.4 } });
    expect(render(<ThemeAtmosphere />).queryByTestId('theme-atmosphere')).toBeNull();
    setAppearance({ custom: { name: 'Mine', light: { background: '#fff8f0' } } });
    expect(render(<ThemeAtmosphere />).queryByTestId('theme-atmosphere')).toBeNull();
  });

  it('uses pixel art when the 8-bit font is chosen', () => {
    setAppearance({ skin: 'terminal' });
    const terminal = render(<ThemeAtmosphere />);
    expect(terminal.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'terminal' });
    terminal.unmount();

    setAppearance({ palette: 'forest', font: 'pixel' });
    const pixel = render(<ThemeAtmosphere />);
    expect(pixel.getByTestId('theme-atmosphere').props.dataSet).toEqual({ themeArt: 'pixel' });
  });
});
