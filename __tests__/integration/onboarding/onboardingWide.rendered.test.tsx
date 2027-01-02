/** On a computer-sized window the onboarding slides sit in a centred panel, not stretched across it. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { OnboardingScreen } from '../../../src/screens/OnboardingScreen';

let mockWindow = { width: 1440, height: 900, scale: 1, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const size = (width: number, height: number) => { mockWindow = { ...mockWindow, width, height }; };
const frame = (view: ReturnType<typeof render>) => StyleSheet.flatten(view.getByTestId('onboarding-screen').props.style);

describe('Onboarding on a wide window', () => {

  it('keeps the slides in a narrow centred panel on desktop and full width on a phone', () => {
    size(1440, 900);
    const wide = render(<OnboardingScreen navigation={{ replace: () => {} } as any} />);
    expect(frame(wide)).toMatchObject({ maxWidth: 560, maxHeight: 640, alignSelf: 'center' });
    wide.unmount();

    size(412, 860);
    expect(frame(render(<OnboardingScreen navigation={{ replace: () => {} } as any} />)).maxWidth).toBeUndefined();
  });
});
