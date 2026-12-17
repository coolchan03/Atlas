/** Widgets and code on a phone (spec part 11): a short inline preview, a bottom sheet, then full screen; wide windows unchanged. */
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

const mockShell = { width: 390 };
const mockRoute = { name: 'Chat' };
jest.mock('../../../src/design/useShell', () => ({
  useShell: () => jest.requireActual('../../../src/design/shell').planShell({ width: mockShell.width, height: 844, target: 'android' }),
}));
jest.mock('../../../src/utils/navigationRef', () => ({ navigationRef: { isReady: () => true, navigate: jest.fn(), getCurrentRoute: () => mockRoute } }));

import { PhoneWidgetFrame } from '../../../src/phone/PhoneWidgetFrame';
import { MarkdownText } from '../../../src/components/MarkdownText';
import { useArtifacts } from '../../../src/artifacts/store';
import { useChatStore } from '../../../src/stores/chatStore';
import { useQuoteDraft } from '../../../src/utils/quoteDraft';

beforeEach(() => {
  mockShell.width = 390;
  mockRoute.name = 'Chat';
  useQuoteDraft.setState({ text: '', conversationId: null });
  useArtifacts.setState({ artifacts: [] });
  useChatStore.setState({ activeConversationId: null, conversations: [] } as never);
});

describe('PhoneWidgetFrame', () => {
  const frame = () => render(
    <PhoneWidgetFrame title="Budget" renderExpanded={(v) => <Text>{`big-${v}`}</Text>}><Text>small</Text></PhoneWidgetFrame>,
  );

  it('on a phone: inline preview, then a sheet, then full screen, then back to inline', () => {
    const view = frame();
    expect(view.getByTestId('phone-widget-inline')).toBeTruthy();
    expect(view.getByText('small')).toBeTruthy();
    expect(view.queryByText('big-sheet')).toBeNull();
    fireEvent.press(view.getByTestId('phone-widget-expand'));
    expect(view.getByText('big-sheet')).toBeTruthy();
    fireEvent.press(view.getByTestId('phone-widget-full'));
    expect(view.getByText('big-full')).toBeTruthy();
    fireEvent.press(view.getByTestId('phone-widget-close'));
    expect(view.queryByText('big-full')).toBeNull();
    expect(view.getByText('small')).toBeTruthy();
  });

  it('on a wide window the widget shows as it is, with no expand control', () => {
    mockShell.width = 1000;
    const view = frame();
    expect(view.getByText('small')).toBeTruthy();
    expect(view.queryByTestId('phone-widget-expand')).toBeNull();
    expect(view.queryByTestId('phone-widget-inline')).toBeNull();
  });
});

describe('code in a reply on a phone', () => {
  const longCode = Array.from({ length: 30 }, (_, i) => `const v${i} = ${i};`).join('\n');
  const reply = `\`\`\`ts title=src/values.ts\n${longCode}\n\`\`\``;

  it('keeps Copy in the header and puts Save and Find in a sheet', () => {
    const view = render(<MarkdownText>{reply}</MarkdownText>);
    expect(view.getByTestId('copy-code-copy-code')).toBeTruthy();
    expect(view.queryByTestId('code-view-find')).toBeNull();
    fireEvent.press(view.getByTestId('code-view-more'));
    fireEvent.press(view.getByTestId('phone-action-find'));
    expect(view.getByTestId('code-view-query')).toBeTruthy();
  });

  it('shows the first lines, and all of them after Open', () => {
    const view = render(<MarkdownText>{reply}</MarkdownText>);
    expect(view.queryByTestId('code-view-expand')).toBeNull();
    expect(view.queryByText(/v29 = 29;/)).toBeNull();
    fireEvent.press(view.getByTestId('code-view-frame-expand'));
    expect(view.getByText(/v29 = 29;/)).toBeTruthy();
  });

  it('frames an HTML preview the same way', () => {
    const view = render(<MarkdownText>{'```html\n<p>Hi</p>\n```'}</MarkdownText>);
    expect(view.getByTestId('code-preview-frame-expand')).toBeTruthy();
  });
});

describe('ask about one part of a reply on a phone', () => {
  const code = Array.from({ length: 30 }, (_, i) => `const v${i} = ${i};`).join('\n');
  const reply = `Intro text that should stay out.\n\n\`\`\`ts\n${code}\n\`\`\`\n\nMore text after.`;
  const inChat = () => useChatStore.setState({ activeConversationId: 'c1', conversations: [] } as never);

  it('puts only the code block into the open chat\'s message box, and sends nothing', () => {
    inChat();
    const view = render(<MarkdownText>{reply}</MarkdownText>);
    fireEvent.press(view.getByTestId('code-view-more'));
    fireEvent.press(view.getByTestId('phone-action-ask'));
    const draft = useQuoteDraft.getState();
    expect(draft.conversationId).toBe('c1');
    expect(draft.text).toContain('const v0 = 0;');
    expect(draft.text).toContain('const v29 = 29;');
    expect(draft.text).not.toContain('Intro text');
    expect(draft.text).not.toContain('More text after');
  });

  it('with Find open, asks about the matching lines only', () => {
    inChat();
    const view = render(<MarkdownText>{reply}</MarkdownText>);
    fireEvent.press(view.getByTestId('code-view-more'));
    fireEvent.press(view.getByTestId('phone-action-find'));
    fireEvent.changeText(view.getByTestId('code-view-query'), 'v12');
    fireEvent.press(view.getByTestId('code-view-more'));
    expect(view.getByText('Ask about the matching lines')).toBeTruthy();
    fireEvent.press(view.getByTestId('phone-action-ask'));
    const text = useQuoteDraft.getState().text;
    expect(text).toContain('const v12 = 12;');
    expect(text).not.toContain('const v0 = 0;');
  });

  it('offers Ask in the widget sheet only on the chat screen', () => {
    inChat();
    const view = render(<PhoneWidgetFrame title="Budget" askText="the numbers"><Text>small</Text></PhoneWidgetFrame>);
    fireEvent.press(view.getByTestId('phone-widget-expand'));
    fireEvent.press(view.getByTestId('phone-widget-ask'));
    expect(useQuoteDraft.getState().text).toBe('the numbers');
    mockRoute.name = 'Artifacts';
    const other = render(<PhoneWidgetFrame title="Budget" askText="the numbers"><Text>small</Text></PhoneWidgetFrame>);
    fireEvent.press(other.getByTestId('phone-widget-expand'));
    expect(other.queryByTestId('phone-widget-ask')).toBeNull();
  });
});
