import { Message } from '../../types';
import type { ShellyVariant } from '../../assistant/ShellyArt';

export interface ChatMessageProps {
  message: Message;
  conversationId?: string;
  isStreaming?: boolean;
  onImagePress?: (uri: string) => void;
  onCopy?: (content: string) => void;
  onRetry?: (message: Message) => void;
  /** Continue a stopped or cut-off assistant answer without discarding the original. */
  onContinue?: (message: Message) => void;
  /** Open the model picker, then retry this answer with the newly chosen model. */
  onRetryAnotherModel?: (message: Message) => void;
  onRewind?: (message: Message) => void;
  onEdit?: (message: Message, newContent: string, opts?: { resend?: boolean }) => void;
  onDelete?: (message: Message) => void;
  onBranch?: (message: Message) => void;
  onCompareBranch?: () => void;
  /** Ask the model to check this reply claim by claim. */
  onCheckAnswer?: (message: Message) => void;
  /** Looks the reply's claims up in the person's own documents. */
  onCheckSources?: (message: Message) => void;
  onSaveToProject?: (message: Message) => void;
  onGenerateImage?: (prompt: string) => void;
  showActions?: boolean;
  canGenerateImage?: boolean;
  canSpeak?: boolean;
  onSpeak?: () => void;
  showGenerationDetails?: boolean;
  animateEntry?: boolean;
  /** Extra element rendered at the end of the meta row (e.g. TTSButton) */
  metaExtra?: React.ReactNode;
  /** Shelly's pose beside an assistant reply, matching the chat mode. */
  shellyVariant?: ShellyVariant;
  /** First message of a same-sender group: shows the sender name and time once. Default true. */
  groupStart?: boolean;
  /** Last message of a same-sender group: adds the gap before the next group. Default true. */
  groupEnd?: boolean;
}

// ParsedContent is owned by the util that produces it (utils/messageContent). Re-exported here
// so existing component imports (`./types`) keep working without utils depending on this module.
export type { ParsedContent } from '../../utils/messageContent';
