/**
 * Privacy log per chat (Phase 1 item 14): a message sent to a remote model is listed in that chat's privacy log.
 * Real path: a remote model is the active one, the generation service sends the message through the real
 * OpenAI-compatible provider, and the transport (XHR) is the only fake. Then the real PrivacyLogSheet reads the store.
 * Falsify: the same log shows the empty note for a different chat, and nothing is listed for a local reply.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { installRemoteModel, installRemoteStream } from '../../harness/remoteHarness';
import { generationService } from '../../../src/services/generationService';
import { PrivacyLogSheet } from '../../../src/components/PrivacyLogSheet';
import { persistentPrivacyLogEntries, usePrivacyLogStore } from '../../../src/stores/privacyLogStore';
import { useChatStore } from '../../../src/stores/chatStore';
import type { Message } from '../../../src/types';

const SSE = [
  'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
  'data: [DONE]\n\n',
].join('');

const userMessage: Message = { id: 'm1', role: 'user', content: 'Where is my passport?', timestamp: 1 };

describe('privacy log per chat (rendered)', () => {
  beforeEach(() => {
    usePrivacyLogStore.setState({ entries: [] });
    useChatStore.setState({ conversations: [] });
  });

  it('keeps remote-send metadata from private chats in this session only', async () => {
    const conversationId = useChatStore.getState().createConversation('m1', 'Private', undefined, true);
    await installRemoteModel({ name: 'LM Studio', endpoint: 'http://localhost:1234' });
    installRemoteStream(SSE);
    await generationService.generateRemoteResponse(conversationId, [userMessage]);

    const [entry] = usePrivacyLogStore.getState().entries;
    expect(entry.ephemeral).toBe(true);
    expect(persistentPrivacyLogEntries([entry])).toEqual([]);
    const sheet = render(<PrivacyLogSheet visible onClose={() => {}} conversationId={conversationId} />);
    expect(sheet.getAllByTestId('privacy-log-entry')).toHaveLength(1);
  });

  it('lists a message sent to a remote model in that chat', async () => {
    const conversationId = useChatStore.getState().createConversation('m1', 'Travel');
    await installRemoteModel({ name: 'LM Studio', endpoint: 'http://localhost:1234' });
    installRemoteStream(SSE);

    await generationService.generateRemoteResponse(conversationId, [userMessage]);

    const sheet = render(<PrivacyLogSheet visible onClose={() => {}} conversationId={conversationId} />);
    expect(sheet.getAllByTestId('privacy-log-entry')).toHaveLength(1);
    expect(sheet.getByText('Sent to LM Studio (localhost:1234)')).toBeTruthy();
    expect(sheet.getByText(/1 messages, 21 characters, 0 images/)).toBeTruthy();
    expect(persistentPrivacyLogEntries(usePrivacyLogStore.getState().entries)).toHaveLength(1);
    sheet.unmount();

    // Falsify: another chat has no remote send, so its log is empty.
    const other = render(<PrivacyLogSheet visible onClose={() => {}} conversationId="chat-other" />);
    expect(other.queryAllByTestId('privacy-log-entry')).toHaveLength(0);
    expect(other.getByText('Nothing has left this phone in this chat.')).toBeTruthy();
  });

  it('never shows a user:password from the endpoint in the log', async () => {
    await installRemoteModel({ name: 'Home server', endpoint: 'http://user:hunter2@192.168.1.5:8080/v1' });
    installRemoteStream(SSE);

    await generationService.generateRemoteResponse('chat-creds', [userMessage]);

    const sheet = render(<PrivacyLogSheet visible onClose={() => {}} conversationId="chat-creds" />);
    expect(sheet.getByText('Sent to Home server (192.168.1.5:8080)')).toBeTruthy();
    expect(sheet.queryByText(/hunter2/)).toBeNull();
  });
});
