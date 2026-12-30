/**
 * Consolidated message action menu + Reply details: a short top level, Copy variants in the Copy block,
 * grouped More actions, and one Reply details view combining reply facts, feedback, checks and the why receipt.
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ChatMessage } from '../../../src/components/ChatMessage';
import { ActionMenuSheet } from '../../../src/components/ChatMessage/components/ActionMenuSheet';
import { createAssistantMessage } from '../../utils/factories';

jest.mock('../../../src/services/undo/undoLog', () => ({
  undoRun: jest.fn(async () => ['Undone: /w/a.ts']),
}));

const richMeta = {
  gpu: true,
  gpuBackend: 'Metal',
  gpuLayers: 20,
  modelName: 'Model X',
  tokensPerSecond: 18.4,
  tokenCount: 120,
  timeToFirstToken: 0.42,
  cacheType: 'q4_0',
  lessonsUsed: ['Taxes'],
  routedToolNames: ['web_search'],
  toolsUsed: [{ name: 'web_search', status: 'ok' as const, summary: 'Found 2 results.' }],
  undoRun: 'run-1',
};

const baseProps = () => ({
  visible: true,
  onClose: jest.fn(),
  isUser: false,
  canEdit: false,
  canRetry: true,
  canDelete: true,
  canSaveToProject: true,
  canGenerateImage: true,
  canSpeak: true,
  styles: {},
  onCopy: jest.fn(),
  onEdit: jest.fn(),
  onRetry: jest.fn(),
  canContinue: true,
  onContinue: jest.fn(),
  onRetryAnotherModel: jest.fn(),
  canRewind: false,
  canFeedback: true,
  onFeedback: jest.fn(),
  onDelete: jest.fn(),
  onSaveToProject: jest.fn(),
  onGenerateImage: jest.fn(),
  onSpeak: jest.fn(),
  onSelectText: jest.fn(),
  meta: richMeta,
  sources: [{ title: 'Tax guide', quote: 'The rate is 5%.', verified: true }],
  displayContent: 'The rate is 5% [1].',
  generationTimeMs: 1500,
  extras: {
    pinned: false,
    onPin: jest.fn(),
    bookmarked: false,
    onBookmark: jest.fn(),
    onCopyPlain: jest.fn(),
    onCopyHtml: jest.fn(),
    onSlides: jest.fn(),
    onCheck: jest.fn(),
    onSources: jest.fn(),
    onAsk: jest.fn(),
    onBranch: jest.fn(),
    onCompareBranch: jest.fn(),
  },
});

describe('consolidated message action menu', () => {
  it('keeps the top level short, tucks less-common actions under grouped More actions, and keeps Copy variants in the Copy block', () => {
    const props = baseProps();
    const view = render(<ActionMenuSheet {...props} />);

    for (const id of ['action-copy', 'action-copy-plain', 'action-copy-html', 'action-select-text', 'action-speak', 'action-retry', 'action-continue', 'action-retry-other-model', 'action-reply-details', 'action-more-toggle', 'action-delete']) {
      expect(view.getByTestId(id)).toBeTruthy();
    }
    for (const id of ['action-generate-image', 'action-pin', 'action-slides', 'action-check-answer', 'action-why', 'action-feedback-too_long']) {
      expect(view.queryByTestId(id)).toBeNull();
    }

    fireEvent.press(view.getByTestId('action-copy-plain'));
    expect(props.extras.onCopyPlain).toHaveBeenCalled();
    fireEvent.press(view.getByTestId('action-copy-html'));
    expect(props.extras.onCopyHtml).toHaveBeenCalled();
    fireEvent.press(view.getByTestId('action-copy'));
    expect(props.onCopy).toHaveBeenCalled();

    fireEvent.press(view.getByTestId('action-more-toggle'));
    expect(view.getByTestId('action-more')).toBeTruthy();
    expect(view.getByText('Save & share')).toBeTruthy();
    expect(view.getByText('Chat & explore')).toBeTruthy();
    for (const id of ['action-generate-image', 'action-slides', 'action-save-to-project', 'action-pin', 'action-bookmark', 'action-branch', 'action-compare-branch']) {
      expect(view.getByTestId(id)).toBeTruthy();
    }
    fireEvent.press(view.getByTestId('action-generate-image'));
    expect(props.onGenerateImage).toHaveBeenCalled();
    // Delete stays visible at the bottom no matter how the long tail is folded.
    expect(view.getByTestId('action-delete')).toBeTruthy();

    fireEvent.press(view.getByTestId('action-more-toggle'));
    expect(view.queryByTestId('action-pin')).toBeNull();
  });

  it('Reply details shows real facts, feedback choices, checks, the why receipt and Undo this run', async () => {
    const props = baseProps();
    const view = render(<ActionMenuSheet {...props} />);
    fireEvent.press(view.getByTestId('action-reply-details'));

    expect(view.getByTestId('reply-details-sheet')).toBeTruthy();
    expect(view.getByTestId('reply-fact-length')).toHaveTextContent(/5 words · 19 characters/);
    expect(view.getByTestId('reply-fact-time')).toHaveTextContent(/1\.5s/);
    expect(view.getByTestId('reply-fact-model')).toHaveTextContent(/Model X/);
    expect(view.getByTestId('reply-fact-backend')).toHaveTextContent(/Metal · 20 GPU layers/);
    expect(view.getByTestId('reply-fact-speed')).toHaveTextContent(/18\.4 tokens\/s/);
    expect(view.getByTestId('reply-fact-tokens')).toHaveTextContent(/120/);
    expect(view.getByTestId('reply-fact-first-token')).toHaveTextContent(/0\.42s/);
    expect(view.getByTestId('reply-fact-cache')).toHaveTextContent(/q4_0/);

    // Feedback is combined here instead of filling the top-level menu.
    for (const kind of ['too_long', 'wrong', 'wrong_tone']) {
      expect(view.getByTestId(`action-feedback-${kind}`)).toBeTruthy();
    }
    fireEvent.press(view.getByTestId('action-feedback-wrong'));
    expect(props.onFeedback).toHaveBeenCalledWith('wrong');

    fireEvent.press(view.getByTestId('action-check-answer'));
    expect(props.extras.onCheck).toHaveBeenCalled();
    fireEvent.press(view.getByTestId('action-check-sources'));
    expect(props.extras.onSources).toHaveBeenCalled();
    fireEvent.press(view.getByTestId('action-ask'));
    expect(props.extras.onAsk).toHaveBeenCalled();

    const why = within(view.getByTestId('why-answer'));
    expect(why.getByText('Model X')).toBeTruthy();
    expect(why.getByText('Taxes')).toBeTruthy();
    expect(why.getByText('Memory cache: q4_0')).toBeTruthy();
    expect(why.getByTestId('why-tool-0').props.children).toBe('web_search — worked: Found 2 results.');
    expect(why.getByTestId('why-sources')).toBeTruthy();

    await act(async () => { fireEvent.press(view.getByTestId('why-undo-run')); });
    expect(await view.findByTestId('why-undo-note')).toHaveTextContent('Undone: /w/a.ts');

    fireEvent.press(view.getByTestId('reply-details-back'));
    expect(view.queryByTestId('reply-details-sheet')).toBeNull();
    expect(view.getByTestId('action-reply-details')).toBeTruthy();
  });

  it('hides facts the reply does not have and starts at the menu again when reopened', () => {
    const props = { ...baseProps(), meta: undefined, sources: [], displayContent: 'Plain answer', generationTimeMs: undefined };
    const view = render(<ActionMenuSheet {...props} />);
    fireEvent.press(view.getByTestId('action-reply-details'));
    expect(view.getByTestId('reply-fact-length')).toHaveTextContent(/2 words · 12 characters/);
    expect(view.queryByTestId('reply-fact-model')).toBeNull();
    expect(view.queryByTestId('reply-fact-backend')).toBeNull();
    expect(view.queryByTestId('reply-fact-speed')).toBeNull();
    expect(view.getByTestId('why-empty')).toBeTruthy();

    view.rerender(<ActionMenuSheet {...props} visible={false} />);
    view.rerender(<ActionMenuSheet {...props} visible />);
    expect(view.queryByTestId('reply-details-sheet')).toBeNull();
    expect(view.getByTestId('action-reply-details')).toBeTruthy();
  });
});

describe('ChatMessage copy variants', () => {
  it('copies plain text or HTML from the Copy block and closes the menu', () => {
    const message = createAssistantMessage('Copy variants');
    const view = render(<ChatMessage message={message} showActions />);
    fireEvent(view.getByTestId('assistant-message'), 'longPress');
    fireEvent.press(view.getByTestId('action-copy-plain'));
    expect(view.getByText('Message copied as plain text')).toBeTruthy();
    expect(view.queryByTestId('action-menu')).toBeNull();

    const second = render(<ChatMessage message={message} showActions />);
    fireEvent(second.getByTestId('assistant-message'), 'longPress');
    fireEvent.press(second.getByTestId('action-copy-html'));
    expect(second.getByText('Message copied as HTML')).toBeTruthy();
    expect(second.queryByTestId('action-menu')).toBeNull();
  });
});
