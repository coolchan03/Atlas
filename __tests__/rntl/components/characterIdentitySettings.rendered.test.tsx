/** Identity & Mascots settings: the controls show the defaults and report each choice to Appearance. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CharacterIdentitySettings } from '../../../src/components/CharacterIdentitySettings';

describe('CharacterIdentitySettings', () => {
  it('shows the current pack and the default choices', () => {
    const view = render(<CharacterIdentitySettings appearance={{}} onChange={jest.fn()} />);
    expect(view.getByTestId('appearance-identity')).toBeTruthy();
    expect(view.getByTestId('identity-mode-standard').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('identity-mascot-visible-on').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('identity-motion-on').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('identity-pack').props.children).toContain('Shelly illustrated pack');
  });

  it('reports density, mascot visibility and motion changes', () => {
    const onChange = jest.fn();
    const view = render(<CharacterIdentitySettings appearance={{ characterArtMode: 'full', mascotVisible: false, characterMotion: false }} onChange={onChange} />);
    expect(view.getByTestId('identity-mode-full').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('identity-mascot-visible-off').props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('identity-motion-off').props.accessibilityState).toMatchObject({ selected: true });

    fireEvent.press(view.getByTestId('identity-mode-minimal'));
    expect(onChange).toHaveBeenCalledWith({ characterArtMode: 'minimal' });
    fireEvent.press(view.getByTestId('identity-mascot-visible-on'));
    expect(onChange).toHaveBeenCalledWith({ mascotMode: 'full', mascotVisible: true });
    fireEvent.press(view.getByTestId('identity-motion-on'));
    expect(onChange).toHaveBeenCalledWith({ characterMotion: true });
  });
});
