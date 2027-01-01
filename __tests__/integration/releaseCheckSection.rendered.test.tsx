/** The in-app release checklist marks real observations, clears a repeated choice, copies a report and resets. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../src/utils/appVersion', () => ({ appVersionLabel: () => '0.613 (build 700)' }));

import { ReleaseCheckSection } from '../../src/components/ReleaseCheckSection';
import { useReleaseCheck } from '../../src/services/release/releaseCheckStore';

beforeEach(() => { useReleaseCheck.setState({ statuses: {} }); });

it('ticks Pass and Fail, clears the same choice, copies a report and resets', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const view = render(<ReleaseCheckSection />);
  expect(view.getByTestId('release-check-summary')).toHaveTextContent('0 passed · 0 failed · 12 not run');

  fireEvent.press(view.getByTestId('release-check-pass-android-upgrade'));
  expect(view.getByTestId('release-check-status-android-upgrade')).toHaveTextContent('Pass');
  expect(view.getByTestId('release-check-summary')).toHaveTextContent('1 passed · 0 failed · 11 not run');
  expect(view.getByTestId('release-check-pass-android-upgrade').props.accessibilityState).toEqual({ selected: true });

  fireEvent.press(view.getByTestId('release-check-pass-android-upgrade'));
  expect(view.getByTestId('release-check-status-android-upgrade')).toHaveTextContent('Not run');

  fireEvent.press(view.getByTestId('release-check-fail-android-upgrade'));
  expect(view.getByTestId('release-check-status-android-upgrade')).toHaveTextContent('Fail');
  expect(view.getByTestId('release-check-summary')).toHaveTextContent('0 passed · 1 failed · 11 not run');
  expect(view.getByTestId('release-check-copy').props.accessibilityState).toMatchObject({ disabled: false });

  fireEvent.press(view.getByTestId('release-check-copy'));
  expect(copy).toHaveBeenCalledTimes(1);
  const report = copy.mock.calls[0][0] as string;
  expect(report).toContain('Atlantis release check 0.613 (build 700)');
  expect(report).toContain('- [FAIL] Clean install and upgrade:');
  expect(report).toContain('- [NOT RUN] Shell sandbox and trusted folder:');
  expect(report).toContain('does not change docs/release-evidence or open the stable gate');

  fireEvent.press(view.getByTestId('release-check-reset'));
  expect(view.getByTestId('release-check-summary')).toHaveTextContent('0 passed · 0 failed · 12 not run');
  copy.mockRestore();
});
