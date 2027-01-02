/* eslint-disable max-lines, max-lines-per-function -- composer keeps draft, undo, voice, attachments and overlays together. */
import { composerKeyHandler } from './composerKeys';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useChatDrafts, recoverDraft, NEW_CHAT_DRAFT } from '../../chats/draftStore';
import { composerDraftId } from '../../chats/draftStamp';
import { createSendUndoController, normalizeSendUndoWindow } from '../../chats/sendUndo';
import { clearHeldPaste } from '../../chats/longPasteStore';
import { useQuoteDraft } from '../../utils/quoteDraft';
import { insertSavedPrompt } from '../../prompts/policy';
import { useImprovePrompt } from './useImprovePrompt';
import { ImproveComposer, InlineImproveButton } from './ImproveComposer';
import { ComposerActionButton } from './ComposerActionButton';
import { composerInputHeight, MIN_COMPOSER_INPUT_HEIGHT } from './inputSizing';
import { buildNoVisionAlert } from './noVisionAlert';
import { requestCompose } from '../../services/compose/composeRequest';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Platform, ActionSheetIOS, Alert } from 'react-native';
import { SkillSuggestions, completeSlash } from './SkillSuggestions';
import { useComposerCommands } from './useComposerCommands';
import { ReplyChips } from './ReplyChips';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { ImageModeState, MediaAttachment } from '../../types';
import { RecordingHint } from './RecordingHint';
import { ComposerIconsRow } from './ComposerIconsRow';
import { AttachStep } from 'react-native-spotlight-tour';
import { triggerHaptic } from '../../services/haptics';
import logger from '../../utils/logger';
import { LongPasteChip, useLongPaste } from './LongPaste';
import { showAlert, hideAlert, AlertState, initialAlertState } from '../CustomAlert';
import { createStyles, PILL_ICON_SIZE } from './styles';
import { QueueRow, type QueueItem } from './Toolbar';
import { AttachmentPreview, useAttachments } from './Attachments';
import { takeForChat } from '../../lookup/lookupBox';
import { useVoiceInput } from './Voice';
import { buildVoiceNoteHandlers } from './voiceNoteSend';
import { useVoiceReview } from './useVoiceReview';
import { ComposerOverlays } from './ComposerOverlays';
import { useKeyboardAwarePopover } from './useKeyboardAwarePopover';
import { useAppStore } from '../../stores';
import { useUiModeStore } from '../../stores';
import { getSlot, SLOTS } from '../../bootstrap/slotRegistry';
import { useDesktopFileDrop } from './useDesktopFileDrop';
import { DraftWordCount } from './DraftWordCount';

interface ChatInputProps {
  /** Text put in the box when it appears (a project's quick start); the person edits and sends it. */
  starterText?: string;
  /** Changes on every tap of an example task, so tapping the same example again fills the box again. */
  starterNonce?: number;
  onSend: (message: string, attachments?: MediaAttachment[], imageMode?: ImageModeState) => void;
  onStop?: () => void;
  disabled?: boolean;
  isGenerating?: boolean;
  placeholder?: string;
  supportsVision?: boolean;
  conversationId?: string | null;
  privateChat?: boolean;
  imageModelLoaded?: boolean;
  onImageModeChange?: (mode: ImageModeState) => void;
  onOpenSettings?: () => void;
  queueCount?: number;
  /** Optional delay (0–5000 ms) before a send leaves the composer. 0 sends at once. */
  sendUndoWindowMs?: number;
  queuedTexts?: string[];
  /** Full queued messages for this chat, so single items can be removed or edited. */
  queuedItems?: Array<{ id: string; text: string; attachments?: unknown[] }>;
  /** True while the text model loads; queued messages wait for it. */
  modelLoading?: boolean;
  onClearQueue?: () => void;
  onRemoveQueued?: (id: string) => void;
  onToolsPress?: () => void;
  /** Coding mode: the typed text becomes a coding task on the chat's project. Absent when the chat has no project. */
  enabledToolCount?: number;
  supportsToolCalling?: boolean;
  supportsThinking?: boolean;
  onRepairVision?: () => void;
  /** Whether the active text model is a remote (server) model. Remote models
   * can't be repaired from the Download Manager, so the "no vision" dialog must
   * not offer that action for them. */
  isRemote?: boolean;
  /** True when the active model IS a vision model but its projector isn't installed (repairable). */
  visionNeedsRepair?: boolean;
  /** Present when the model's vision file is switched off, archived or detached: turns it back on and loads the model again. Resolves to whether vision is ready. */
  onBringBackVision?: () => Promise<boolean>;
  activeSpotlight?: number | null;
  /** Opens the shared fullscreen image viewer when a pending (pre-send)
   * attachment thumbnail is tapped — the same handler in-message images use. */
  onImagePress?: (uri: string) => void;
}

/** Longest text the box takes. Pasting a whole book into one message froze or crashed the app on a phone. */
const IMAGE_MODE_CYCLE: ImageModeState[] = ['auto', 'force', 'disabled'];

/**
 * Expanded width of the collapsing pill-icons row. '+' and the settings gear
 * are always present; the thinking toggle and the mode toggle are
 * conditional. Sizing to the real count prevents the rightmost icons from
 * being clipped by the row's `overflow: hidden`.
 */
// Attach + quick-settings only. The Chat/Voice mode toggle is no longer in this
// (collapsing) row — it's rendered persistently above the input instead.
const computePillIconsWidth = (): number => PILL_ICON_SIZE * 2;

// ─── Main Component ─────────────────────────────────────────────────────────

/** Long-press on the send button: switch between waiting in the queue and stopping the reply to send now. */
function toggleSendMode(current: 'queue' | 'interrupt', update: (patch: { sendWhileBusy: 'queue' | 'interrupt' }) => void): void {
  const next = current === 'queue' ? 'interrupt' : 'queue';
  triggerHaptic('impactMedium');
  update({ sendWhileBusy: next });
  Alert.alert('Send button', next === 'interrupt'
    ? 'While a reply is being written, sending now stops that reply and sends yours.'
    : 'While a reply is being written, sending adds your message to the queue.');
}

export const ChatInput: React.FC<ChatInputProps> = ({
  starterText,
  starterNonce,
  onSend,
  onStop,
  disabled,
  isGenerating,
  placeholder = 'Message…',
  supportsVision = false,
  visionNeedsRepair = false,
  onBringBackVision,
  conversationId,
  privateChat = false,
  imageModelLoaded = false,
  onImageModeChange,
  onOpenSettings: _onOpenSettings,
  queueCount = 0, sendUndoWindowMs = 0, queuedTexts = [], queuedItems = [], modelLoading = false, onClearQueue, onRemoveQueued,
  onToolsPress,
  enabledToolCount = 0,
  supportsToolCalling = false,
  supportsThinking = false,
  onRepairVision,
  isRemote = false,
  activeSpotlight = null,
  onImagePress,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  // The unsent text is kept per chat, so a restart brings it back (see chats/draftStore.ts).
  const draftKey = conversationId ?? NEW_CHAT_DRAFT;
  const [message, setMessage] = useState(() => starterText ?? (privateChat ? '' : recoverDraft(draftKey)));
  const previousPrivate = useRef(privateChat);
  const previousDraftKey = useRef(draftKey);
  const longPaste = useLongPaste(() => setAlertState(showAlert('Too long', 'That is more than a million characters in one message. Put it in a file instead.', [{ text: 'OK', onPress: () => setAlertState(hideAlert()) }])), privateChat ? undefined : draftKey);
  const improveTypingRef = useRef<(text: string) => void>(() => undefined);
  const onType = (text: string) => {
    const next = longPaste.take(text) ? '' : text;
    improveTypingRef.current(next);
    setMessage(next);
  };
  useEffect(() => { if (starterText) { setMessage(starterText); improveTypingRef.current(starterText); } }, [starterText, starterNonce]);
  useEffect(() => {
    if (privateChat) {
      if (!previousPrivate.current) {
        setMessage(starterText ?? '');
        useChatDrafts.getState().setDraft(previousDraftKey.current, '');
        void clearHeldPaste(previousDraftKey.current);
      }
      useChatDrafts.getState().setDraft(draftKey, '');
      void clearHeldPaste(draftKey);
    } else if (previousPrivate.current) {
      setMessage(starterText ?? '');
      useChatDrafts.getState().setDraft(draftKey, '');
    } else useChatDrafts.getState().setDraft(draftKey, message);
    previousPrivate.current = privateChat;
    previousDraftKey.current = draftKey;
  }, [draftKey, message, privateChat, starterText]);
  // "Ask about this" on a reply puts a quote of it in front of what is being typed.
  const quote = useQuoteDraft((q) => q.text);
  const quoteOwner = useQuoteDraft((q) => q.conversationId);
  useEffect(() => {
    if (!quote) return;
    const scoped = useQuoteDraft.getState().take(conversationId);
    if (scoped) setMessage(m => m ? `${m}\n\n${scoped}` : scoped);
  }, [quote, quoteOwner, conversationId]);
  const [imageMode, setImageMode] = useState<ImageModeState>('auto');
  const appState: any = useAppStore();
  const appSettings = appState?.settings ?? {};
  const updateAppSettings = appState?.updateSettings;
  const improve = useImprovePrompt({ message, setMessage, conversationId, draftId: composerDraftId(privateChat, draftKey), imageMode, disabled, settings: appSettings, updateSettings: updateAppSettings });
  improveTypingRef.current = improve.handleTyping;
  const [inputMinHeight, setInputMinHeight] = useState(MIN_COMPOSER_INPUT_HEIGHT);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const quickSettings = useKeyboardAwarePopover();
  const [promptsOpen, setPromptsOpen] = useState(false);
  const attachPicker = useKeyboardAwarePopover();
  const voicePicker = useKeyboardAwarePopover();
  const inputRef = useRef<TextInput>(null);
  const dropTargetRef = useRef<any>(null);
  const [isDroppingFiles, setIsDroppingFiles] = useState(false);
  const attachmentsRef = useRef<MediaAttachment[]>([]);
  const hasText = message.length > 0;

  const { attachments, documentStates, retryAttachment, removeAttachment, clearAttachments, restoreAttachments, handlePickImage, handlePickDocument, handleDroppedDocuments, addAudioAttachment, addImage } = useAttachments(setAlertState, privateChat);
  useDesktopFileDrop(dropTargetRef, {
    onFiles: handleDroppedDocuments,
    onError: (error) => setAlertState(showAlert('Could not add files', (error as Error)?.message || 'Try dropping the files again.', [{ text: 'OK' }])),
    onDragState: setIsDroppingFiles,
  });
  useEffect(() => { const held = takeForChat(conversationId); if (held) addImage(held); }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps
  attachmentsRef.current = attachments;
  const interfaceMode = useUiModeStore((s) => s.interfaceMode);
  const isAudioMode = interfaceMode === 'audio';

  const review = useVoiceReview(conversationId, isAudioMode);
  // All voice-note send/attach decisions live in buildVoiceNoteHandlers; this view only supplies dependencies.
  const voiceHandlers = buildVoiceNoteHandlers({
    holdForReview: review.hold,
    getComposerText: () => message,
    getPendingAttachments: () => attachmentsRef.current,
    isAudioMode,
    imageMode,
    onSend,
    addAudioAttachment,
    clearAttachments,
    onHaptic: () => triggerHaptic('impactMedium'),
    appendTranscript: (text) => setMessage(prev => {
      const prefix = prev.trim() ? `${prev.trim()} ` : '';
      return prefix + text;
    }),
  });

  const { isRecording, isModelLoading, isTranscribing, partialResult, error, voiceAvailable, startRecording, stopRecording, cancelRecording } = useVoiceInput({
    conversationId,
    onTranscript: voiceHandlers.onTranscript,
    onAudioAttachment: voiceHandlers.onAudioAttachment,
    onAutoSend: voiceHandlers.onAutoSend,
  });

  const thinkingEnabled = appSettings.thinkingEnabled;
  const commands = useComposerCommands(message, conversationId);

  const handleThinkingToggle = () => {
    triggerHaptic('impactLight');
    updateAppSettings(require('../../atlasTools/thinking').nextLevel(appSettings));
  };

  const canSend = (message.trim().length > 0 || longPaste.held.length > 0 || attachments.length > 0) && !disabled && !attachments.some(a => a.type === 'document' && documentStates[a.id] !== 'ready');

  type PreparedSend = { rawText: string; text: string; attachments?: MediaAttachment[]; imageMode: ImageModeState };
  const [pendingSend, setPendingSend] = useState<PreparedSend | null>(null);
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;
  const sendUndoRef = useRef<ReturnType<typeof createSendUndoController<PreparedSend>> | null>(null);
  if (!sendUndoRef.current) {
    sendUndoRef.current = createSendUndoController<PreparedSend>((payload) => {
      setPendingSend(null);
      onSendRef.current(payload.text, payload.attachments, payload.imageMode);
    });
  }
  // Leaving the composer must not drop a waiting send; flush it instead of cancelling it.
  useEffect(() => () => { sendUndoRef.current?.flush(); }, []);

  const handleUndoSend = () => {
    const payload = sendUndoRef.current?.undo();
    setPendingSend(null);
    if (!payload) return;
    triggerHaptic('impactLight');
    setMessage(payload.rawText);
    if (!privateChat) useChatDrafts.getState().setDraft(draftKey, payload.rawText);
    restoreAttachments(payload.attachments ?? []);
    if (payload.imageMode !== imageMode) {
      setImageMode(payload.imageMode);
      onImageModeChange?.(payload.imageMode);
    }
    inputRef.current?.focus();
  };

  const handleSend = () => {
    logger.log(`[COMPOSER-SM] handleSend canSend=${canSend} disabled=${disabled} hasText=${message.trim().length > 0} attachments=${attachments.length} imageMode=${imageMode}`);
    if (!canSend) return;
    triggerHaptic('impactMedium');
    const command = attachments.length || longPaste.held.length ? null : commands.run(message);
    if (command && command.send === undefined) {
      setMessage(command.draft ?? '');
      useChatDrafts.getState().setDraft(draftKey, command.draft ?? '');
      return;
    }
    const prepared: PreparedSend = {
      rawText: message,
      text: command?.send ?? longPaste.compose(message),
      attachments: attachments.length > 0 ? attachments : undefined,
      imageMode,
    };
    if (normalizeSendUndoWindow(sendUndoWindowMs) > 0) {
      setPendingSend(prepared);
      sendUndoRef.current?.schedule(prepared, sendUndoWindowMs);
    } else {
      onSend(prepared.text, prepared.attachments, prepared.imageMode);
    }
    // Clear the saved draft now. Sending the first message of a new chat replaces this composer with the new chat's own
    // composer before the save effect below can run, so without this the sent text would come back in the next new chat.
    useChatDrafts.getState().setDraft(draftKey, '');
    setMessage('');
    improve.afterSend();
    setInputMinHeight(MIN_COMPOSER_INPUT_HEIGHT);
    longPaste.clear();
    clearAttachments();
    inputRef.current?.focus();
    if (imageMode === 'force') {
      setImageMode('auto');
      onImageModeChange?.('auto');
    }
  };

  /** A suggested next message goes out as if it had been typed, with the same chance to undo it. */
  const sendReady = (text: string) => {
    if (disabled) return;
    triggerHaptic('impactLight');
    const prepared: PreparedSend = { rawText: text, text, imageMode };
    if (normalizeSendUndoWindow(sendUndoWindowMs) > 0) { setPendingSend(prepared); sendUndoRef.current?.schedule(prepared, sendUndoWindowMs); } else onSend(text, undefined, imageMode);
  };

  const handleImageModeToggle = () => {
    // Gate on whether an image model is DOWNLOADED, not whether it was selected
    // on the Home screen. If one is downloaded but not yet selected, select it
    // here (it loads lazily on the next send). Only warn when none exist.
    if (!imageModelLoaded) {
      const { downloadedImageModels, setActiveImageModelId } = useAppStore.getState();
      if (downloadedImageModels.length === 0) {
        setAlertState(showAlert('No Image Model', 'Download an image generation model from the Models screen to enable this feature.', [{ text: 'OK' }]));
        quickSettings.hide();
        return;
      }
      setActiveImageModelId(downloadedImageModels[0].id);
    }
    const newMode = IMAGE_MODE_CYCLE[(IMAGE_MODE_CYCLE.indexOf(imageMode) + 1) % IMAGE_MODE_CYCLE.length];
    setImageMode(newMode);
    onImageModeChange?.(newMode);
  };

  const handleVisionPress = () => {
    if (!supportsVision) {
      const onComeBack = onBringBackVision ? () => { void onBringBackVision().then((ok) => { if (ok) handlePickImage(); }); } : undefined;
      setAlertState(buildNoVisionAlert({ isRemote, needsRepair: visionNeedsRepair, onRepairVision, onComeBack, dismiss: () => setAlertState(hideAlert()) }));
      return;
    }
    handlePickImage();
  };

  const handleEditQueued = useCallback((item: QueueItem) => {
    if (!onRemoveQueued) return;
    onRemoveQueued(item.id);
    setMessage(item.text);
    inputRef.current?.focus();
  }, [onRemoveQueued]);

  const handleStop = () => {
    if (onStop && isGenerating) {
      triggerHaptic('impactLight');
      onStop();
    }
  };

  const handleQuickSettingsPress = () => quickSettings.show();

  const handleAttachPress = () => {
    logger.log(`[COMPOSER-SM] attach pressed platform=${Platform.OS} supportsVision=${supportsVision}`);
    if (Platform.OS === 'ios') {
      const options = supportsVision
        ? ['Photo', 'Document', 'Cancel']
        : ['Document', 'Cancel'];
      ActionSheetIOS.showActionSheetWithOptions(
        { options, cancelButtonIndex: options.length - 1 },
        (index) => {
          if (supportsVision) {
            if (index === 0) handleVisionPress();
            else if (index === 1) handlePickDocument();
          } else {
            if (index === 0) handlePickDocument();
          }
        },
      );
    } else {
      attachPicker.show();
    }
  };

  // ─── Audio mode: the voice feature renders the mic-only layout via a slot ─────────────────
  // With no audio slot, interfaceMode never becomes 'audio' and this branch is skipped.
  const AudioInput = getSlot(SLOTS.chatInputAudioMode);
  if (isAudioMode && AudioInput) {
    return (
      <AudioInput
        styles={styles}
        {...review.callProps(disabled, voiceHandlers.sendVoiceNote)}
        onSend={onSend}
        isGenerating={isGenerating}
        imageMode={imageMode}
        imageModelLoaded={imageModelLoaded}
        supportsThinking={supportsThinking}
        supportsToolCalling={supportsToolCalling}
        enabledToolCount={enabledToolCount}
        thinkingEnabled={thinkingEnabled}
        attachments={attachments}
        onRemoveAttachment={removeAttachment}
        onClearAttachments={clearAttachments}
        queueCount={queueCount}
        queuedTexts={queuedTexts}
        onClearQueue={onClearQueue}
        isRecording={isRecording}
        voiceAvailable={voiceAvailable}
        isModelLoading={isModelLoading}
        isTranscribing={isTranscribing}
        partialResult={partialResult}
        error={error}
        onStartRecording={startRecording}
        onStopRecording={stopRecording}
        onCancelRecording={cancelRecording}
        onStop={onStop}
        onImageModeToggle={handleImageModeToggle}
        onThinkingToggle={handleThinkingToggle}
        onToolsPress={onToolsPress}
        onVisionPress={handleVisionPress}
        onPickDocument={handlePickDocument}
        onAttachPress={handleAttachPress}
        attachPicker={attachPicker}
        voicePicker={voicePicker}
        quickSettings={quickSettings}
        supportsVision={supportsVision}
        alertState={alertState}
        setAlertState={setAlertState}
      />
    );
  }

  const pillIconsExpandedWidth = computePillIconsWidth();
  // Opens the full-screen editor with what is typed so far; Done writes it back, Cancel keeps it as it was.
  const expandComposer = async () => {
    const result = await requestCompose({ title: 'Write message', initial: message });
    if (result) setMessage(result.text);
  };
  const actionButton = (
    <ComposerActionButton
      colors={colors}
      canSend={canSend}
      isGenerating={isGenerating}
      disabled={disabled}
      onSend={handleSend}
      onStop={onStop ? handleStop : undefined}
      onLongPressSend={() => toggleSendMode(appSettings.sendWhileBusy ?? 'queue', updateAppSettings)}
      isRecording={isRecording}
      voiceAvailable={voiceAvailable}
      isModelLoading={isModelLoading}
      isTranscribing={isTranscribing}
      partialResult={partialResult}
      error={error}
      onStartRecording={startRecording}
      onStopRecording={stopRecording}
      onCancelRecording={cancelRecording}
    />
  );

  return (
    <View ref={dropTargetRef} style={styles.container}>
      {isDroppingFiles && <View pointerEvents="none" style={styles.dropHint}><Text style={styles.dropHintText}>Drop files to attach</Text></View>}
      {pendingSend && (
        <View testID="send-undo-bar" accessibilityLiveRegion="polite" style={styles.sendUndoBar}>
          <Text style={styles.sendUndoText}>Message waits {Math.max(1, Math.round(normalizeSendUndoWindow(sendUndoWindowMs) / 1000))} seconds before sending.</Text>
          <TouchableOpacity testID="send-undo-button" accessibilityRole="button" accessibilityLabel="Undo send" onPress={handleUndoSend}>
            <Text style={styles.sendUndoActionText}>Undo</Text>
          </TouchableOpacity>
        </View>
      )}
      <LongPasteChip chars={longPaste.held.length} onRemove={longPaste.clear} warning={longPaste.saveError} onRetry={() => { void longPaste.retrySave(); }} />
      <AttachmentPreview attachments={attachments} documentStates={documentStates} onRetry={retryAttachment} onRemove={removeAttachment} onImagePress={onImagePress} />
      <QueueRow
        queueCount={queueCount}
        queuedTexts={queuedTexts}
        queuedItems={queuedItems}
        modelLoading={modelLoading}
        onClearQueue={onClearQueue}
        onRemoveQueued={onRemoveQueued}
        onEditQueued={handleEditQueued}
      />
      <SkillSuggestions message={message} onPick={setMessage} conversationId={conversationId} note={commands.note} onDismiss={commands.dismiss} />
      <ReplyChips conversationId={conversationId} message={message} busy={[isGenerating, disabled, queueCount, pendingSend, attachments.length].some(Boolean)} onPick={sendReady} />
      <ImproveComposer
        improve={improve}
        message={message}
        conversationId={conversationId}
        imageMode={imageMode === 'force'}
        imageModelActive={!!appState?.activeImageModelId}
        imageModelId={appState?.activeImageModelId ?? null}
      />
      <DraftWordCount text={message} />
      <View style={styles.mainRow}>
        <View style={styles.pill}>
          {isRecording ? (
            // Push-to-talk hint inline in the composer (WhatsApp pattern) — see RecordingHint.
            <RecordingHint />
          ) : (
            <>
              <TextInput
                ref={inputRef}
                testID="chat-input"
                style={[styles.pillInput, { minHeight: inputMinHeight }]}
                value={message}
                onChangeText={onType}
                onContentSizeChange={(event) => setInputMinHeight(composerInputHeight(event.nativeEvent?.contentSize?.height ?? 0))}
                placeholder={placeholder}
                placeholderTextColor={colors.textMuted}
                multiline
                scrollEnabled
                editable={!disabled}
                blurOnSubmit={false}
                returnKeyType="default"
                onKeyPress={composerKeyHandler(() => canSend && handleSend(), () => { const last = commands.recall(message); if (last) setMessage(last); }, () => completeSlash(message, conversationId, setMessage))}
               accessibilityLabel="Message" />
              {/* Inside the pill, so showing or hiding this never moves the Send button. */}
              {improve.showInline && <InlineImproveButton onPress={() => improve.openImprove()} />}
              {!disabled && (
                <TouchableOpacity testID="composer-expand" accessibilityRole="button" accessibilityLabel="Open full-screen editor" onPress={expandComposer} style={styles.pillIconButton}>
                  <Icon name="maximize-2" size={18} color={colors.primary} />
                </TouchableOpacity>
              )}
              <ComposerIconsRow
                pillIconsExpandedWidth={pillIconsExpandedWidth}
                attachTriggerRef={attachPicker.triggerRef}
                onAttachPress={handleAttachPress}
                quickSettingsTriggerRef={quickSettings.triggerRef}
                onQuickSettingsPress={handleQuickSettingsPress}
                disabled={disabled}
              />
            </>
          )}
        </View>

        {activeSpotlight === 12 ? (
          <AttachStep index={12} style={spotlightStyles.centered}>{actionButton}</AttachStep>
        ) : actionButton}
      </View>

      <ComposerOverlays attachPicker={attachPicker} quickSettings={quickSettings} supportsVision={supportsVision} imageMode={imageMode} imageModelLoaded={imageModelLoaded} supportsThinking={supportsThinking} supportsToolCalling={supportsToolCalling} enabledToolCount={enabledToolCount} promptsOpen={promptsOpen} alertState={alertState} canImprovePrompt={hasText && !disabled} onImprovePrompt={() => improve.openImprove()} onPhoto={handleVisionPress} onDocument={handlePickDocument} onImageModeToggle={handleImageModeToggle} onToolsPress={onToolsPress} onOpenPrompts={() => setPromptsOpen(true)} onClosePrompts={() => setPromptsOpen(false)} onInsertPrompt={(text) => setMessage((current) => insertSavedPrompt(current, text))} setAlertState={setAlertState} />
    </View>
  );
};

const spotlightStyles = StyleSheet.create({
  centered: { alignSelf: 'center' },
});
