import React from 'react';
import { ChatMessage } from '../../components';
import { prepareMessageForSpeech } from '../../utils/messageContent';
import { Message } from '../../types';
import { useUiModeStore } from '../../stores';
import { getSlot, SLOTS } from '../../bootstrap/slotRegistry';
import { ChatMessageItem } from './useChatScreen';
import type { ShellyVariant } from '../../assistant/ShellyArt';

type MessageRendererProps = {
  conversationId?: string;
  item: Message | ChatMessageItem;
  index: number;
  displayMessagesLength: number;
  animateLastN: number;
  imageModelLoaded: boolean;
  isStreaming: boolean;
  isGeneratingImage: boolean;
  showGenerationDetails: boolean;
  onCopy: (content: string) => void;
  onRetry: (message: Message) => void;
  onContinue?: (message: Message) => void;
  onRetryAnotherModel?: (message: Message) => void;
  onRewind?: (message: Message) => void;
  onEdit: (message: Message, newContent: string, opts?: { resend?: boolean }) => void;
  onDelete?: (message: Message) => void;
  onBranch?: (message: Message) => void;
  onCompareBranch?: () => void;
  onCheckAnswer?: (message: Message) => void;
  onCheckSources?: (message: Message) => void;
  onSaveToProject?: (message: Message) => void;
  onGenerateImage: (prompt: string) => void;
  onImagePress: (uri: string) => void;
  shellyVariant?: ShellyVariant;
  /** First message of a same-sender group (sender and time show once). */
  groupStart?: boolean;
  /** Last message of a same-sender group. */
  groupEnd?: boolean;
};

const MessageRendererInner: React.FC<MessageRendererProps> = (props) => {
  const {
    item,
    index,
    displayMessagesLength,
    animateLastN,
    imageModelLoaded,
    isStreaming,
    isGeneratingImage,
    showGenerationDetails,
    onCopy,
    onRetry,
    onContinue,
    onRetryAnotherModel,
    onRewind,
    onEdit,
    onDelete,
    onBranch,
    onCompareBranch,
    onCheckAnswer,
    onCheckSources,
    onSaveToProject,
    onGenerateImage,
    onImagePress,
  } = props;

  const interfaceMode = useUiModeStore((s) => s.interfaceMode);
  const msg = item as Message;
  const isStreamingThis = item.id === 'streaming';
  // Never wrap the live reply in the entry animation: it appears as soon as the first token arrives
  // and must stay mounted in place while more tokens stream in.
  const animateEntry = !isStreamingThis && animateLastN > 0 && index >= displayMessagesLength - animateLastN;

  // Audio mode: the voice feature owns the whole message presentation
  // (user/assistant bubbles, thinking, streaming). It is skipped when no
  // voice feature is registered (interfaceMode stays 'chat').
  const AudioMessage = getSlot(SLOTS.messageAudioMode);
  if (interfaceMode === 'audio' && AudioMessage) {
    return (
      <AudioMessage
        msg={msg}
        isStreamingThis={isStreamingThis}
        shouldAnimate={animateEntry}
        showGenerationDetails={showGenerationDetails}
        onCopy={onCopy}
        onRetry={onRetry}
        onEdit={onEdit}
        onDelete={onDelete}
        onSaveToProject={onSaveToProject}
        onGenerateImage={onGenerateImage}
        onImagePress={onImagePress}
      />
    );
  }

  // Chat Mode: the speak button (voice slot) lives in the meta row.
  const Speak = getSlot(SLOTS.messageSpeakButton);
  const isPlainAssistant = msg.role === 'assistant' && !msg.isSystemInfo && !msg.toolCalls?.length;
  // No speaker on an in-progress reply (streaming, or the thinking/loading dots).
  const ttsMeta =
    isPlainAssistant && !isStreamingThis && !(msg as Message).isThinking && Speak
      ? <Speak text={prepareMessageForSpeech(msg.content)} messageId={msg.id} />
      : undefined;

  return (
    <ChatMessage
      message={msg}
      conversationId={props.conversationId}
      isStreaming={isStreamingThis}
      onCopy={onCopy}
      onRetry={onRetry}
      onContinue={onContinue}
      onRetryAnotherModel={onRetryAnotherModel}
      onRewind={onRewind}
      onEdit={onEdit}
      onDelete={onDelete}
      onBranch={onBranch}
      onCompareBranch={onCompareBranch}
      onCheckAnswer={onCheckAnswer}
      onCheckSources={onCheckSources}
      onSaveToProject={onSaveToProject}
      onGenerateImage={onGenerateImage}
      onImagePress={onImagePress}
      canGenerateImage={imageModelLoaded && !isStreaming && !isGeneratingImage}
      showGenerationDetails={showGenerationDetails}
      animateEntry={animateEntry}
      metaExtra={ttsMeta}
      shellyVariant={props.shellyVariant}
      groupStart={props.groupStart ?? true}
      groupEnd={props.groupEnd ?? true}
    />
  );
};

/**
 * Memoized so a ChatScreen re-render (a streaming token, a focus after returning from
 * the document picker, a keyboard event, any unrelated store tick) does NOT re-render
 * and re-parse the markdown of every message — the cause of the chat-screen freeze
 * (unresponsive until you leave + re-enter). getDisplayMessages returns
 * [...allMessages, streamingItem], so the historical message objects keep stable refs
 * across renders; only the 'streaming'/'thinking' item is a new object per token, so
 * only IT re-renders while the rest skip.
 *
 * The on* callbacks are recreated every parent render (defined inline in useChatScreen)
 * and are deliberately NOT compared: within a conversation they are behaviorally stable,
 * and a conversation switch replaces every message object (item ref changes → re-render
 * with fresh handlers). Comparing them would defeat the memo entirely.
 */
export function messageRendererPropsEqual(prev: MessageRendererProps, next: MessageRendererProps): boolean {
  return prev.item === next.item
    && prev.conversationId === next.conversationId
    && prev.index === next.index
    && prev.displayMessagesLength === next.displayMessagesLength
    && prev.animateLastN === next.animateLastN
    && prev.imageModelLoaded === next.imageModelLoaded
    && prev.isStreaming === next.isStreaming
    && prev.isGeneratingImage === next.isGeneratingImage
    && prev.showGenerationDetails === next.showGenerationDetails
    && prev.shellyVariant === next.shellyVariant
    && prev.groupStart === next.groupStart
    && prev.groupEnd === next.groupEnd
    && !!prev.onBranch === !!next.onBranch
    && !!prev.onCompareBranch === !!next.onCompareBranch
    && !!prev.onSaveToProject === !!next.onSaveToProject;
}

export const MessageRenderer = React.memo(MessageRendererInner, messageRendererPropsEqual);
