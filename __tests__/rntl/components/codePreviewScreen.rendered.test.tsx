/** The full-screen preview shows the rendered page first, and the source text when Source is pressed. The WebView is the device boundary. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CodePreviewScreen } from '../../../src/components/CodePreviewScreen';

jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: (props: any) => <View testID={props.testID} /> };
});

it('switches between the rendered page and the source', () => {
  const screen = render(<CodePreviewScreen route={{ params: { language: 'html', code: '<h1>Hi</h1>' } }} />);
  expect(screen.getByTestId('code-preview-page')).toBeTruthy();
  expect(screen.queryByTestId('preview-source')).toBeNull();

  fireEvent.press(screen.getByTestId('source-tab'));
  expect(screen.getByTestId('preview-source')).toBeTruthy();
  expect(screen.getByText('<h1>Hi</h1>')).toBeTruthy();
});

it('shows a safe preview for Markdown or text with the file name as the title', () => {
  const screen = render(<CodePreviewScreen route={{ params: { language: 'markdown', code: '# Notes', title: 'README.md' } }} />);
  expect(screen.getByText('README.md')).toBeTruthy();
  expect(screen.getByTestId('code-preview-page')).toBeTruthy();
  expect(screen.getByText('Scripts are off in this preview. Network access is allowed for images, styles and fonts.')).toBeTruthy();
});
