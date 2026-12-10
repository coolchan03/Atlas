/** The preview loads the page with scripts turned off. The WebView is the device boundary, so it is the only thing faked. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { CodePreview } from '../../../src/components/CodePreview';

jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: (props: any) => <View testID={props.testID} accessibilityHint={props.javaScriptEnabled ? 'scripts on' : 'scripts off'} /> };
});

it('shows the HTML in a page with scripts off', () => {
  const screen = render(<CodePreview language="html" code="<p>Hello</p>" />);
  expect(screen.getByTestId('code-preview')).toBeTruthy();
  expect(screen.getByTestId('code-preview-page').props.accessibilityHint).toBe('scripts off');
});
