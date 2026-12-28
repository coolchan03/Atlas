import { useRef, useState } from 'react';
import type { ImageModeState } from '../../types';
import { advanceDraftStamp, sameDraftStamp, type DraftStamp } from '../../chats/draftStamp';
import {
  normalizeImproveMode, shouldShowInlineImprove,
  type ImagePromptStyle, type ImproveMode, type PromptActionId,
} from '../../prompts/improvePrompt';
import { forgetAppliedImagePrompt, markAppliedImagePrompt } from '../../prompts/appliedImagePrompts';
import type { ImproveApplyMeta } from '../promptImprove/ImprovePromptSheet';

export interface ImproveUndoState {
  base: string;
  applied: string;
}

interface UseImprovePromptInput {
  message: string;
  setMessage: (updater: (previous: string) => string) => void;
  conversationId?: string | null;
  /** The draft the text belongs to. Defaults to the conversation id. */
  draftId?: string;
  imageMode: ImageModeState;
  disabled?: boolean;
  settings: any;
  updateSettings: (patch: any) => void;
}

/**
 * Composer state for Improve prompt: when the inline shortcut shows, the sheet open state, the
 * Applied -> Undo step, and the marker that stops a second automatic image prompt enhancement.
 * It never sends a message.
 */
export function useImprovePrompt(input: UseImprovePromptInput) {
  const { message, setMessage, conversationId, draftId, imageMode, disabled, settings, updateSettings } = input;
  const [open, setOpen] = useState(false);
  const [baseText, setBaseText] = useState('');
  const [baseConversation, setBaseConversation] = useState<string | null>(null);
  const [initialAction, setInitialAction] = useState<PromptActionId | undefined>(undefined);
  const [initialStyle, setInitialStyle] = useState<ImagePromptStyle | undefined>(undefined);
  const [undo, setUndo] = useState<ImproveUndoState | null>(null);
  const appliedRef = useRef<string | null>(null);
  // The draft id and revision the composer is showing. Typing or a different draft moves it on, even when the text returns to the old words.
  const resolvedDraftId = draftId ?? conversationId ?? 'new-chat';
  const stampRef = useRef<DraftStamp & { text: string }>({ draftId: resolvedDraftId, revision: 0, text: message });
  if (stampRef.current.text !== message || stampRef.current.draftId !== resolvedDraftId) {
    const next = advanceDraftStamp(stampRef.current, resolvedDraftId, stampRef.current.text !== message);
    stampRef.current = { ...next, text: message };
  }
  const currentStamp: DraftStamp = { draftId: stampRef.current.draftId, revision: stampRef.current.revision };
  const baseStampRef = useRef<DraftStamp | null>(null);
  const mode = normalizeImproveMode(settings?.improvePromptMode);
  const showInline = !disabled && shouldShowInlineImprove({ text: message, mode, imageMode });

  const forgetApplied = () => {
    if (appliedRef.current) {
      forgetAppliedImagePrompt(appliedRef.current);
      appliedRef.current = null;
    }
  };
  const openImprove = (options?: { action?: PromptActionId; style?: ImagePromptStyle }) => {
    setBaseText(message);
    setBaseConversation(conversationId ?? null);
    baseStampRef.current = currentStamp;
    setInitialAction(options?.action);
    setInitialStyle(options?.style);
    setOpen(true);
  };
  const closeImprove = () => setOpen(false);
  /** Typing after an Apply clears the Undo offer and the approved-image marker. */
  const handleTyping = (nextText: string) => {
    if (appliedRef.current && nextText !== appliedRef.current) forgetApplied();
    if (undo) setUndo(null);
  };
  /** Returns false when the draft or its revision changed since the proposal was made; newer text is never overwritten. */
  const applyPrompt = (nextText: string, meta: ImproveApplyMeta): boolean => {
    if (meta.baseText !== message || baseConversation !== (conversationId ?? null) || !sameDraftStamp(baseStampRef.current, currentStamp)) return false;
    setUndo({ base: meta.baseText, applied: nextText });
    forgetApplied();
    if (meta.imageStyle && meta.imageStyle !== 'original' && nextText !== meta.baseText) {
      markAppliedImagePrompt(nextText);
      appliedRef.current = nextText;
    }
    setMessage(() => nextText);
    setOpen(false);
    return true;
  };
  const undoPrompt = () => {
    if (!undo) return;
    forgetApplied();
    setMessage(() => undo.base);
    setUndo(null);
  };
  const afterSend = () => {
    setUndo(null);
    appliedRef.current = null; // the sent wording keeps its marker until the image service consumes it
  };
  const setMode = (next: ImproveMode) => updateSettings?.({ improvePromptMode: next });
  // A proposal is stale when the text, chat or draft revision moved on since the sheet opened.
  const stale = baseText !== message || baseConversation !== (conversationId ?? null) || !sameDraftStamp(baseStampRef.current, currentStamp);

  return {
    open, baseText, initialAction, initialStyle, showInline, mode, undo, stale,
    openImprove, closeImprove, applyPrompt, undoPrompt, handleTyping, afterSend, setMode,
  };
}
