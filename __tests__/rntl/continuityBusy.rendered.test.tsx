/** The story check takes a while. A second tap while it runs must not start it again. */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { DocumentDictationBar } from '../../src/components/DocumentDictationBar';

it('says it is checking and cannot be started twice', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<DocumentDictationBar projectId="p" text="Chapter one." saving={false} onDictated={() => undefined} />);
  fireEvent.press(view.getByTestId('project-doc-continuity'));
  expect(view.getByText('Checking continuity…')).toBeTruthy();
  expect(view.getByTestId('project-doc-continuity').props.accessibilityState?.disabled ?? view.getByTestId('project-doc-continuity').props.disabled).toBe(true);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  expect(view.getByText('Check continuity')).toBeTruthy();
});
