/**
 * On the desktop frame, only workspace-tab screens drop their own header, because the tab strip already shows their
 * title and close button. Other screens keep the title and back arrow.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { ScreenHeader } from '../../../src/components/ScreenHeader';
import { WideFrameContext } from '../../../src/components/WideFrameContext';

let mockRoute: { name: string; params?: object } | undefined;
jest.mock('../../../src/windowsHost/useCurrentRoute', () => ({
  useCurrentRoute: () => mockRoute,
}));

beforeEach(() => { mockRoute = undefined; });

it('shows the title and back arrow on a phone', () => {
  render(<ScreenHeader title="Journal" />);
  expect(screen.getByText('Journal')).toBeTruthy();
  expect(screen.getByLabelText('Back')).toBeTruthy();
});

it('keeps the title and back arrow in the wide frame for a screen that is not a tab', () => {
  render(
    <WideFrameContext.Provider value>
      <ScreenHeader title="About you" />
    </WideFrameContext.Provider>,
  );
  expect(screen.getByText('About you')).toBeTruthy();
  expect(screen.getByLabelText('Back')).toBeTruthy();
});

it('drops the repeated title and back arrow on a workspace tab, and keeps its controls', () => {
  mockRoute = { name: 'Chat', params: { conversationId: 'chat-1' } };
  render(
    <WideFrameContext.Provider value>
      <ScreenHeader title="Journal" right={<Text>Refresh</Text>} />
    </WideFrameContext.Provider>,
  );
  expect(screen.queryByText('Journal')).toBeNull();
  expect(screen.queryByLabelText('Back')).toBeNull();
  expect(screen.getByText('Refresh')).toBeTruthy();
});

it('drops the repeated title for a project document tab too', () => {
  mockRoute = { name: 'ProjectDocument', params: { projectId: 'p1', docId: 2 } };
  render(
    <WideFrameContext.Provider value>
      <ScreenHeader title="Notes" />
    </WideFrameContext.Provider>,
  );
  expect(screen.queryByText('Notes')).toBeNull();
  expect(screen.queryByLabelText('Back')).toBeNull();
});
