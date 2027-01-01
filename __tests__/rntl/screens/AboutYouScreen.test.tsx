import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AboutYouScreen } from '../../../src/screens/AboutYouScreen';
import { resolveAgentPrompt } from '../../../src/services/agentPrompt';

describe('About you screen', () => {
  it('holds the standing instructions and the autofill fields in one place', () => {
    const view = render(<AboutYouScreen />);
    expect(view.getByTestId('ai-custom')).toBeTruthy();
    expect(view.getByTestId('autofill-fields')).toBeTruthy();
    expect(view.getByText('Tell Atlantis everything about you')).toBeTruthy();
    expect(view.getByText(/Atlantis fills an empty form field/)).toBeTruthy();
  });

  it('puts standing instructions into the system prompt', () => {
    const view = render(<AboutYouScreen />);
    fireEvent.changeText(view.getByTestId('ai-custom'), 'Use metric units.');
    expect(resolveAgentPrompt(undefined, 'You are helpful.')).toMatch(/Use metric units\./);
  });

  it('uses suitable keyboards for autofill fields and marks the section heading', () => {
    const view = render(<AboutYouScreen />);
    expect(view.getByText('Autofill for web forms').props.accessibilityRole).toBe('header');
    expect(view.getByTestId('autofill-email').props.keyboardType).toBe('email-address');
    expect(view.getByTestId('autofill-email').props.autoCapitalize).toBe('none');
    expect(view.getByTestId('autofill-phone').props.keyboardType).toBe('phone-pad');
    expect(view.getByTestId('autofill-name').props.maxLength).toBe(200);
  });
});
