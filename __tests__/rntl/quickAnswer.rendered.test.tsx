import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { QuickAnswerScreen } from '../../src/quick/QuickAnswerScreen';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

describe('Quick answer screen', () => {
  it('shows the answer with its source link', async () => {
    const deps = { search: async () => [{ title: 'IRS page', snippet: 's', url: 'https://irs.gov/x' }], ask: async () => 'File Schedule C [1].' };
    const view = render(<QuickAnswerScreen deps={deps} />);
    fireEvent.changeText(view.getByTestId('quick-question'), 'Which form?');
    fireEvent.press(view.getByTestId('quick-ask'));
    await waitFor(() => expect(view.getByTestId('quick-result')).toBeTruthy());
    expect(view.getByText('File Schedule C [1].')).toBeTruthy();
    expect(view.getByText('[1] IRS page')).toBeTruthy();
    expect(view.getByTestId('quick-deeper')).toBeTruthy();
  });
});
