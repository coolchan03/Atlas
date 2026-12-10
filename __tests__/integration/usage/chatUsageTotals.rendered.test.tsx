/**
 * Cost and time per chat (Phase 1 item 15): the chat options "Usage and cost" sheet shows the totals
 * recorded for that chat, and not for another chat.
 * Real path: remote usage entries sit in the real remote usage store; the real UsageSheet reads them.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { UsageSheet } from '../../../src/components/UsageSheet';
import { useRemoteUsageStore, type UsageEntry } from '../../../src/stores/remoteUsageStore';

const entry = (id: string, conversationId: string, over: Partial<UsageEntry> = {}): UsageEntry => ({
  id, conversationId, at: Date.now(), inputTokens: 100, outputTokens: 50, costUnits: 0.25, durationMs: 2000, ...over,
});

describe('usage totals per chat (rendered)', () => {
  beforeEach(() => {
    useRemoteUsageStore.setState({
      entries: [
        entry('u1', 'chat-travel'),
        entry('u2', 'chat-travel', { inputTokens: 200, outputTokens: 30, costUnits: 0.5, durationMs: 1500 }),
        entry('u3', 'chat-other', { costUnits: 9 }),
      ],
    });
  });

  it('shows the replies, tokens, cost and time recorded for this chat', () => {
    const sheet = render(<UsageSheet visible onClose={() => {}} conversationId="chat-travel" />);
    expect(sheet.getByText('2 remote replies · 300 tokens in · 80 tokens out')).toBeTruthy();
    expect(sheet.getByText(/time 3\.5 s/)).toBeTruthy();
    expect(sheet.queryByText(/Cost .*9/)).toBeNull();
  });

  it('shows empty totals for a chat with no recorded usage', () => {
    const sheet = render(<UsageSheet visible onClose={() => {}} conversationId="chat-empty" />);
    expect(sheet.getByText('0 remote replies · 0 tokens in · 0 tokens out')).toBeTruthy();
  });
});
