import { logIgnored } from '../../utils/logIgnored';
import { Dispatch, SetStateAction } from 'react';
import { showAlert, AlertState } from '../../components';
import { Message } from '../../types';
import { callHook, HOOKS } from '../../bootstrap/hookRegistry';
import logger from '../../utils/logger';
import { modelResidencyManager } from '../../services/modelResidency';
import { hardwareService } from '../../services/hardware';
import { diagnosticChatId } from '../../services/tools/chatPrivacy';
import { generationService, imageGenerationService } from '../../services';
import { useChatStore } from '../../stores';
import {
  regenerateResponseFn, executeDeleteConversationFn, handleImageGenerationFn, handleStopFn,
  recordedTurnKind,
} from './useChatGenerationActions';
import type { GenerationDeps } from './useChatGenerationActions';

type SetState<T> = Dispatch<SetStateAction<T>>;

type RetryParams = {
  activeConversationId: string | null | undefined;
  hasActiveModel: boolean;
  activeConversation: any;
  deleteMessagesAfter: (c: string, m: string) => void;
  setDebugInfo: SetState<any>;
};

/** Shared context for the retry-branch helpers (bundled so each stays within the param limit). */
type RetryCtx = { message: Message; genDeps: GenerationDeps; p: RetryParams; convId: string; msgs: Message[] };

/** Retry from a USER message: read the turn's recorded modality BEFORE deleting the reply that
 *  carries it, so resend re-runs the SAME pipeline (deterministic) instead of re-classifying. */
async function retryFromUserMessage({ message, genDeps, p, convId, msgs }: RetryCtx): Promise<void> {
  const idx = msgs.findIndex((m: Message) => m.id === message.id);
  // The message is gone (the chat changed while the reply was stopping): never regenerate a reply with no question.
  if (idx === -1) { logger.log('[RESEND-SM] retry BAIL: the user message is no longer in this chat'); return; }
  const recordedKind = recordedTurnKind(msgs, message.id);
  logger.log(`[RESEND-SM] retry user msg idx=${idx} willDelete=${idx < msgs.length - 1} recordedKind=${recordedKind ?? 'none'}`);
  if (idx < msgs.length - 1) p.deleteMessagesAfter(convId, message.id);
  await regenerateResponseFn(genDeps, { setDebugInfo: p.setDebugInfo, userMessage: message, recordedKind });
}

/** Retry from an ASSISTANT message: regenerate the preceding user turn. Uses the SAME whole-turn
 *  recordedTurnKind (keyed on that user message) as the user-message path, so tapping resend on
 *  EITHER the enhanced-prompt or the image-result message of an image turn re-draws the image. */
async function retryFromAssistantMessage({ message, genDeps, p, convId, msgs }: RetryCtx): Promise<void> {
  const idx = msgs.findIndex((m: Message) => m.id === message.id);
  if (idx === -1) { logger.log('[RESEND-SM] retry BAIL: the reply is no longer in this chat'); return; }
  const prev = idx > 0 ? msgs.slice(0, idx).reverse().find((m: Message) => m.role === 'user') ?? null : null;
  const recordedKind = prev ? recordedTurnKind(msgs, prev.id) : undefined;
  const privateTurn = diagnosticChatId(convId) === 'session-only';
  logger.log(`[RESEND-SM] retry assistant msg idx=${idx} prevUser=${privateTurn ? 'session-only' : prev?.id ?? 'none'} recordedKind=${recordedKind ?? 'none'}`);
  if (prev) {
    p.deleteMessagesAfter(convId, prev.id);
    await regenerateResponseFn(genDeps, { setDebugInfo: p.setDebugInfo, userMessage: prev, recordedKind });
  }
}

/** True while a resend is already running, so a second tap cannot start a second reply for the same message. */
let resendInFlight = false;

/** True while any reply is being generated, in any chat. */
function generatingAnywhere(): boolean {
  return generationService.getState().isGenerating || imageGenerationService.getState().isGenerating;
}
function alertStillAnswering(genDeps: GenerationDeps): void {
  genDeps.setAlertState(showAlert('Still answering', 'Wait for the current reply to finish, or press Stop, then try again.'));
}
/**
 * Stops this chat's reply if it is still reading or writing, and waits for it, before a resend replaces it.
 * A reply running in another chat is left alone; the caller then stops with "Still answering" before changing anything.
 */
async function stopReplyIfRunning(genDeps: GenerationDeps, conversationId: string): Promise<void> {
  if (imageGenerationService.isGeneratingFor(conversationId)) {
    await imageGenerationService.cancelGeneration().catch(logIgnored('cancelling an image reply for a resend'));
  }
  if (generationService.isGeneratingFor(conversationId)) {
    await handleStopFn(genDeps);
  }
}

export async function handleRetryMessageFn(
  message: Message, genDeps: GenerationDeps, p: RetryParams,
): Promise<void> {
  if (resendInFlight) { logger.log('[RESEND-SM] retry ignored: a resend is already running'); return; }
  const msgs = p.activeConversation?.messages || [];
  // Memory breakdown at the crash-prone moment: the JetsamEvent shows the app
  // hitting the ~2GB per-process limit, but not WHAT's resident. Dump it so we see
  // whether an un-evicted model (image?) or a leak is eating the budget.
  try {
    const residents = modelResidencyManager.getResidents().map(r => `${r.type}:${r.sizeMB}MB`).join(',');
    logger.log(`[MEM-SM] resend: residents=[${residents}] availMB=${Math.round(hardwareService.getAvailableMemoryGB() * 1024)} totalMB=${Math.round(hardwareService.getTotalMemoryGB() * 1024)}`);
  } catch (skippedError) { /* diagnostics only */ logIgnored('useChatMessageHandlers.ts line 62')(skippedError); }
  const chatLogId = diagnosticChatId(p.activeConversationId ?? undefined);
  logger.log(`[RESEND-SM] retry msg role=${message.role} id=${chatLogId === 'session-only' ? 'session-only' : message.id} hasActiveModel=${p.hasActiveModel} conv=${chatLogId} totalMsgs=${msgs.length}`);
  // No model loaded (e.g. user ejected all models): tell them, don't silently
  // no-op. Mirrors the send path's "No Model Selected" alert (handleSendFn).
  if (!p.hasActiveModel) { logger.log('[RESEND-SM] retry BAIL: no active model'); genDeps.setAlertState(showAlert('No Model Selected', 'Please select a model first.')); return; }
  if (!p.activeConversationId) { logger.log('[RESEND-SM] retry BAIL: no conv'); return; }
  // Stop any in-flight TTS before deleting messages (no-op without the voice feature)
  callHook(HOOKS.audioStop);
  resendInFlight = true;
  try {
    const convId = p.activeConversationId;
    // A reply may still be reading or writing (Resend is often tapped during a slow wait). Stop it first and
    // wait, so the new turn is not dropped and an old reply can never land beside the new one.
    await stopReplyIfRunning(genDeps, convId);
    // Another chat is still answering: stop before trimming the chat, or its turns would be lost for nothing.
    if (generatingAnywhere()) { logger.log('[RESEND-SM] retry BAIL: another reply is still running'); alertStillAnswering(genDeps); return; }
    // Read the messages AFTER the stop: it may have saved a partial reply, which the resend now replaces.
    const latest = useChatStore.getState().conversations.find((c) => c.id === convId)?.messages ?? msgs;
    const ctx: RetryCtx = { message, genDeps, p, convId, msgs: latest };
    if (message.role === 'user') await retryFromUserMessage(ctx);
    else await retryFromAssistantMessage(ctx);
  } finally {
    resendInFlight = false;
  }
}

type EditParams = {
  message: Message;
  newContent: string;
  activeConversationId: string | null | undefined;
  hasActiveModel: boolean;
  activeConversation: any;
  updateMessageContent: (c: string, m: string, v: string) => void;
  deleteMessagesAfter: (c: string, m: string) => void;
  setDebugInfo: SetState<any>;
};

/** Returns true when the edit was applied and the reply regenerated; false when nothing was changed. */
export async function handleEditMessageFn(genDeps: GenerationDeps, p: EditParams): Promise<boolean> {
  if (resendInFlight) { logger.log('[RESEND-SM] edit ignored: a resend is already running'); return false; }
  // Same as retry: no model loaded → alert instead of a silent no-op.
  if (!p.hasActiveModel) { genDeps.setAlertState(showAlert('No Model Selected', 'Please select a model first.')); return false; }
  if (!p.activeConversationId) return false;
  resendInFlight = true;
  try {
    // An edit that resends must not race a reply that is still reading or writing.
    await stopReplyIfRunning(genDeps, p.activeConversationId);
    // Another chat is still answering: do not replace the text and drop replies for a turn that cannot run.
    if (generatingAnywhere()) { logger.log('[RESEND-SM] edit BAIL: another reply is still running'); alertStillAnswering(genDeps); return false; }
    // Preserve the turn's modality across an edit: an edited image prompt re-runs the image pipeline
    // (read BEFORE the update/delete strips the reply that records it), not a re-classification.
    const msgs: Message[] = useChatStore.getState().conversations.find((c) => c.id === p.activeConversationId)?.messages ?? p.activeConversation?.messages ?? [];
    if (!msgs.some((m) => m.id === p.message.id)) { logger.log('[RESEND-SM] edit BAIL: the message is no longer in this chat'); return false; }
    const recordedKind = recordedTurnKind(msgs, p.message.id);
    p.updateMessageContent(p.activeConversationId, p.message.id, p.newContent);
    p.deleteMessagesAfter(p.activeConversationId, p.message.id);
    await regenerateResponseFn(genDeps, { setDebugInfo: p.setDebugInfo, userMessage: { ...p.message, content: p.newContent }, recordedKind });
    return true;
  } finally {
    resendInFlight = false;
  }
}

export function handleDeleteConversationFn(
  genDeps: GenerationDeps,
  p: { activeConversationId: string | null | undefined; activeConversation: any; setAlertState: SetState<AlertState> },
): void {
  if (!p.activeConversationId || !p.activeConversation) return;
  p.setAlertState(showAlert(
    'Delete Conversation',
    'Are you sure you want to delete this conversation? This will also delete all images generated in this chat.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { executeDeleteConversationFn(genDeps).catch(logIgnored('executeDeleteConversationFn(genDeps)')); } },
    ],
  ));
}

export async function handleGenerateImageFromMsgFn(
  prompt: string, genDeps: GenerationDeps,
  p: { activeConversationId: string | null | undefined; activeImageModel: any; setAlertState: SetState<AlertState> },
): Promise<void> {
  if (!p.activeConversationId || !p.activeImageModel) {
    p.setAlertState(showAlert('No Image Model', 'Please load an image model first from the Models screen.'));
    return;
  }
  await handleImageGenerationFn(genDeps, { prompt, conversationId: p.activeConversationId, skipUserMessage: true });
}
