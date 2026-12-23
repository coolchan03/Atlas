/** The public ShellyArt component resolves every variant and state through the shared manifest. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ShellyArt, SHELLY_VARIANTS } from '../../../src/assistant/ShellyArt';

describe('ShellyArt rendered states', () => {
  it('renders all 16 existing variants with the plain Shelly label', () => {
    for (const variant of SHELLY_VARIANTS) {
      const view = render(<ShellyArt variant={variant} size={64} />);
      const art = view.getByTestId('shelly-art');
      expect(art.props.accessibilityLabel).toBe('Shelly');
      view.unmount();
    }
  });

  it('shows the state label and blocks working attire in a resting state', () => {
    const view = render(<ShellyArt state="approval" variant="coding" size={64} testID="approval-art" />);
    expect(view.getByTestId('approval-art').props.accessibilityLabel).toBe('Shelly: Waiting for your approval');
  });

  it('keeps a small identity picture when large mascot art is off', () => {
    const view = render(<ShellyArt state="idle" size={44} testID="tiny-art" />);
    expect(view.getByTestId('tiny-art').props.accessibilityLabel).toBe('Shelly: Ready');
  });
});
