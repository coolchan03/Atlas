/** Project ZIP export ignores a fast second tap and shows a useful busy state while it runs. */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockExportProjectZip = jest.fn();
jest.mock('../../../src/learning/projectBundleZip', () => ({
  exportProjectZip: (...args: unknown[]) => mockExportProjectZip(...args),
  importProjectZip: jest.fn(),
}));

import { ProjectZip } from '../../../src/screens/learningReliability/ProjectZip';

beforeEach(() => {
  jest.clearAllMocks();
});

it('ignores a second press while export is running and reports the result once', async () => {
  let resolve!: (value: unknown) => void;
  mockExportProjectZip.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<ProjectZip projectId="p1" />);
  const button = view.getByTestId('project-zip-export');

  fireEvent.press(button);
  expect(button.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
  fireEvent.press(view.getByTestId('project-zip-export'));
  expect(mockExportProjectZip).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolve({ name: 'Atlas-project-p1.zip', manifest: { counts: { documents: 1, claims: 2, subjects: 1, reports: 1 } } });
  });
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Project saved', expect.stringContaining('Atlas-project-p1.zip')));
  expect(alert).toHaveBeenCalledWith('Project saved', expect.stringContaining('1 document'));
  expect(view.getByTestId('project-zip-export').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
});

it('clears the busy state when export fails and shows the error', async () => {
  mockExportProjectZip.mockRejectedValue(new Error('Disk full'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<ProjectZip projectId="p1" />);
  fireEvent.press(view.getByTestId('project-zip-export'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not export the project', 'Disk full'));
  expect(view.getByTestId('project-zip-export').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
});
