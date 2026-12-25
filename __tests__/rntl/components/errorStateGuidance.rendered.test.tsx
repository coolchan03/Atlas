/** ErrorState guidance on request: heading, next step, stage trace and extra actions (audit H18). */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ErrorState } from '../../../src/components/ErrorState';

describe('ErrorState guidance', () => {
  it('classifies the message and shows a next step and stage trace', () => {
    const again = jest.fn();
    const copy = jest.fn();
    const { getByText, getByRole } = render(
      <ErrorState
        message="Network request failed"
        showGuidance
        stage={['model', 'tool', 'save']}
        details="HTTP 503"
        actions={[{ label: 'Copy report', onPress: copy }]}
        retry={{ onPress: again }}
      />
    );
    expect(getByText('Connection problem')).toBeTruthy();
    expect(getByText('Check the connection, then try again.')).toBeTruthy();
    expect(getByText('Stage: model > tool > save')).toBeTruthy();
    expect(getByText('HTTP 503')).toBeTruthy();
    fireEvent.press(getByRole('button', { name: 'Copy report' }));
    expect(copy).toHaveBeenCalledTimes(1);
  });

  it('keeps the plain form when guidance is not requested', () => {
    const { getByText, queryByText } = render(<ErrorState message="The file is too large." />);
    expect(getByText('The file is too large.')).toBeTruthy();
    expect(queryByText('Check the input')).toBeNull();
  });
});
