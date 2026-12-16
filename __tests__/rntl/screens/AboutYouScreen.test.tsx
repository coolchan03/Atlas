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
});
