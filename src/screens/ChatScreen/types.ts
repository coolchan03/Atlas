import { Message } from '../../types';
export type ChatMessageItem = {
  id: string;
  role: 'assistant';
  content: string;
  reasoningContent?: string;
  timestamp: number;
  isThinking?: boolean;
  isStreaming?: boolean;
};

export type StreamingState = {
  isThinking: boolean;
  streamingMessage: string;
  streamingReasoningContent: string;
  isStreamingForThisConversation: boolean;
  isModelLoading?: boolean;
  loadingModelName?: string;
  isGeneratingForThisConversation?: boolean;
};

let _lastDisplayBranch = '';
export function getDisplayMessages(
  allMessages: Message[],
  streaming: StreamingState,
): (Message | ChatMessageItem)[] {
  const { isThinking, streamingMessage, streamingReasoningContent, isStreamingForThisConversation } = streaming;
  // Model still loading for the in-progress reply: show it in the bubble so the
  // wait is explained ("Loading <model>…") instead of bare dots.
  if (streaming.isModelLoading && streaming.isGeneratingForThisConversation && !streamingMessage) {
    return [
      ...allMessages,
      { id: 'thinking', role: 'assistant' as const, content: streaming.loadingModelName ? `Loading ${streaming.loadingModelName}…` : 'Loading model…', timestamp: Date.now(), isThinking: true },
    ];
  }
  if (isThinking && isStreamingForThisConversation) {
    if (_lastDisplayBranch !== 'thinking') {
      _lastDisplayBranch = 'thinking';
    }
    return [
      ...allMessages,
      { id: 'thinking', role: 'assistant' as const, content: '', timestamp: Date.now(), isThinking: true },
    ];
  }
  if ((streamingMessage || streamingReasoningContent) && isStreamingForThisConversation) {
    if (_lastDisplayBranch !== 'streaming') {
      _lastDisplayBranch = 'streaming';
    }
    return [
      ...allMessages,
      { id: 'streaming', role: 'assistant' as const, content: streamingMessage, reasoningContent: streamingReasoningContent || undefined, timestamp: Date.now(), isStreaming: true },
    ];
  }
  if (_lastDisplayBranch !== 'done') {
    _lastDisplayBranch = 'done';
  }
  return allMessages;
}

type PlaceholderTextOptions = {
  hasModel: boolean;
  isModelLoading: boolean;
  supportsVision: boolean;
  imageOnly?: boolean;
  /** Agent mode chat: the box asks for the task to carry out. */
  isAgent?: boolean;
};

export function getPlaceholderText({
  hasModel,
  isModelLoading,
  supportsVision,
  imageOnly,
}: PlaceholderTextOptions): string {
  if (!hasModel) return isModelLoading ? 'Loading model…' : 'Load a model to use chat';
  if (imageOnly) return 'Describe an image…';
  return supportsVision ? 'Type a message or add an image…' : 'Type a message…';
}

/** The hint inside the message box: an incognito chat says so, an agent chat asks for the task, a coding chat asks for code; any other chat follows the model state. */
export function composerPlaceholder(privateChat: boolean, isCoding: boolean, state: PlaceholderTextOptions): string {
  if (privateChat) return 'Incognito chat · nothing is saved';
  const base = getPlaceholderText(state);
  if (state.isAgent && (base === 'Type a message…' || base === 'Type a message or add an image…')) return 'Tell Shelly what to do…';
  if (!isCoding) return base;
  return base === 'Type a message…' || base === 'Type a message or add an image…' ? 'Describe what to build or fix…' : base;
}
