import { useRef, useState } from 'react';
import type { ImageModeState } from '../../types';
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
  const { message, setMessage, conversationId, imageMode, disabled, settings, updateSettings } = input;
  const [open, setOpen] = useState(false);
  const [baseText, setBaseText] = useState('');
  const [baseConversation, setBaseConversation] = useState<string | null>(null);
  const [initialAction, setInitialAction] = useState<PromptActionId | undefined>(undefined);
  const [initialStyle, setInitialStyle] = useState<ImagePromptStyle | undefined>(undefined);
  const [undo, setUndo] = useState<ImproveUndoState | null>(null);
  const appliedRef = useRef<string | null>(null);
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
  /** Returns false when the draft changed since the proposal was made; the newer text is never overwritten. */
  const applyPrompt = (nextText: string, meta: ImproveApplyMeta): boolean => {
    if (meta.baseText !== message || baseConversation !== (conversationId ?? null)) return false;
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

  return {
    open, baseText, initialAction, initialStyle, showInline, mode, undo,
    openImprove, closeImprove, applyPrompt, undoPrompt, handleTyping, afterSend, setMode,
  };
}
