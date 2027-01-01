import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TouchableOpacity, View,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { completeSmallTask } from '../../services/engines';
import { useAppStore } from '../../stores';
import { useTheme } from '../../theme';
import { keepPress } from '../../utils/pressGuard';
import {
  ACTIONS, buildImproveMessages, buildImproveProposal, customImagePreset, DEFAULT_CUSTOM_IMAGE_PRESET,
  normalizeImproveMode, resolveImagePrompt, withCustomImagePreset,
  type ImagePromptStyle, type ImproveMode, type ImproveProposal, type PromptActionId,
} from '../../prompts/improvePrompt';
import { ImproveModeRow } from './ImproveModeRow';
import { ImprovePreview } from './ImprovePreview';
import { hasReadyTextModel, isModelUnavailableError, prepareImproveModel } from './runImprove';
import { useImproveStyles } from './styles';

export interface ImproveApplyMeta {
  baseText: string;
  actionId?: PromptActionId;
  imageStyle?: ImagePromptStyle;
}

export interface ImprovePromptSheetProps {
  visible: boolean;
  /** Live draft text, so a stale proposal never overwrites newer typing. */
  text: string;
  /** The draft text this sheet was opened with; proposals are bound to it. */
  baseText: string;
  conversationId?: string | null;
  imageMode: boolean;
  imageModelId?: string | null;
  /** True when an image model is selected, so loading a text model may unload it. */
  imageModelActive?: boolean;
  /** Stale state tracked by the owner (draft id and revision). Falls back to text and conversation checks. */
  stale?: boolean;
  initialAction?: PromptActionId;
  initialStyle?: ImagePromptStyle;
  onClose: () => void;
  onApply: (nextText: string, meta: ImproveApplyMeta) => boolean | void;
  onOpenModels?: () => void;
}

type Stage = 'choose' | 'loading' | 'preview' | 'error';

/** Improve prompt sheet: pick an action (or image style), check Original and Proposed, then Apply, Edit, Undo or Cancel. It never sends. */
export const ImprovePromptSheet: React.FC<ImprovePromptSheetProps> = (props) => {
  const {
    visible, text, baseText, conversationId, imageMode, imageModelId, imageModelActive,
    initialAction, initialStyle, onClose, onApply, onOpenModels, stale: staleOverride,
  } = props;
  const { colors } = useTheme();
  const styles = useImproveStyles();
  const app: any = useAppStore();
  const settings = app?.settings ?? {};
  const updateSettings = app?.updateSettings;
  const mode = normalizeImproveMode(settings.improvePromptMode);
  const [stage, setStage] = useState<Stage>('choose');
  const [actionId, setActionId] = useState<PromptActionId>('better');
  const [proposal, setProposal] = useState<ImproveProposal | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [status, setStatus] = useState('');
  const [streamText, setStreamText] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [generatedText, setGeneratedText] = useState('');
  const [editing, setEditing] = useState(false);
  const [style, setStyle] = useState<ImagePromptStyle>('realistic');
  const [template, setTemplate] = useState(DEFAULT_CUSTOM_IMAGE_PRESET);
  const [openConversation, setOpenConversation] = useState<string | null>(null);
  const wasVisibleRef = useRef(false);
  const runIdRef = useRef(0);
  const beginRef = useRef<() => void>(() => undefined);

  const runAction = async (id: PromptActionId) => {
    const runId = ++runIdRef.current;
    setActionId(id);
    setStage('loading');
    setErrorMessage('');
    setUnavailable(false);
    setStatus('Preparing…');
    setStreamText('');
    try {
      await prepareImproveModel((next) => { if (runIdRef.current === runId) setStatus(next); });
      if (runIdRef.current !== runId) return;
      setStatus('Improving…');
      const raw = await completeSmallTask(buildImproveMessages(baseText, id), 'The model is busy. Try again in a moment.', (token) => {
        if (runIdRef.current !== runId || !token) return;
        setStreamText((previous) => (previous + token).slice(-2000));
      });
      if (runIdRef.current !== runId) return;
      const next = buildImproveProposal({ source: baseText, raw, actionId: id });
      if (!next.text.trim()) throw new Error('The model returned no text.');
      setProposal(next);
      setPreviewText(next.text);
      setGeneratedText(next.text);
      setEditing(false);
      setStage('preview');
    } catch (error: any) {
      if (runIdRef.current !== runId) return;
      const message = error?.message || 'Could not improve the prompt. Try again.';
      setErrorMessage(message);
      setUnavailable(isModelUnavailableError(message));
      setStage('error');
    }
  };

  beginRef.current = () => {
    runIdRef.current += 1;
    setProposal(null);
    setErrorMessage('');
    setUnavailable(false);
    setStatus('');
    setStreamText('');
    setEditing(false);
    setActionId(initialAction ?? 'better');
    setOpenConversation(conversationId ?? null);
    if (imageMode) {
      const nextStyle = initialStyle ?? 'realistic';
      const savedTemplate = customImagePreset(settings.imagePromptPresets, imageModelId);
      const wording = resolveImagePrompt({ text: baseText, style: nextStyle, customTemplate: savedTemplate });
      setTemplate(savedTemplate);
      setStyle(nextStyle);
      setPreviewText(wording);
      setGeneratedText(wording);
      setStage('preview');
      return;
    }
    if (initialAction) { void runAction(initialAction); return; }
    setStage('choose');
  };

  useEffect(() => {
    if (!visible) {
      wasVisibleRef.current = false;
      runIdRef.current += 1;
      return;
    }
    if (wasVisibleRef.current) return;
    wasVisibleRef.current = true;
    beginRef.current();
  }, [visible]);

  if (!visible) return null;

  const stale = staleOverride ?? (baseText !== text || openConversation !== (conversationId ?? null));
  const changeMode = (next: ImproveMode) => { updateSettings?.({ improvePromptMode: next }); };
  const selectStyle = (nextStyle: ImagePromptStyle) => {
    setStyle(nextStyle);
    setEditing(false);
    const wording = resolveImagePrompt({ text: baseText, style: nextStyle, customTemplate: template });
    setPreviewText(wording);
    setGeneratedText(wording);
  };
  const changeTemplate = (next: string) => {
    setTemplate(next);
    updateSettings?.({ imagePromptPresets: withCustomImagePreset(settings.imagePromptPresets, imageModelId, next) });
    const wording = resolveImagePrompt({ text: baseText, style: 'custom', customTemplate: next.trim() || DEFAULT_CUSTOM_IMAGE_PRESET });
    setPreviewText(wording);
    setGeneratedText(wording);
    setEditing(false);
  };
  const canApply = !stale && previewText.trim().length > 0 && !(imageMode && style === 'original');
  const apply = () => {
    if (!canApply) return;
    const meta: ImproveApplyMeta = {
      baseText,
      actionId: imageMode ? undefined : actionId,
      imageStyle: imageMode ? style : undefined,
    };
    const result = onApply(previewText.trim(), meta);
    if (result !== false) onClose();
  };
  const openModels = () => { onOpenModels?.(); onClose(); };

  const renderChoose = () => (
    <View style={styles.section}>
      <Text style={styles.hint}>Pick what to change. You can check the result before you use it.</Text>
      {ACTIONS.map((action) => (
        <TouchableOpacity
          key={action.id}
          testID={`improve-action-${action.id}`}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={() => { void runAction(action.id); }}
          style={styles.actionRow}
        >
          <Icon name={action.id === 'organize' ? 'list' : 'edit-3'} size={18} color={colors.text} />
          <Text style={styles.actionText}>{action.label}</Text>
          <Icon name="chevron-right" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderLoading = () => {
    const partial = streamText.trim();
    return (
      <View style={styles.statusRow} testID="improve-loading">
        <ActivityIndicator size="small" color={colors.primary} />
        <View style={styles.statusBody}>
          <Text style={styles.hint}>{partial ? 'Writing the new wording…' : (status || 'Improving…')}</Text>
          {!!partial && (
            <Text testID="improve-stream-preview" style={styles.previewText} numberOfLines={5}>{partial}</Text>
          )}
        </View>
      </View>
    );
  };

  const renderError = () => (
    <View style={styles.section} testID="improve-error-panel">
      <Text style={styles.errorText} testID="improve-error">
        {unavailable ? 'No text model is ready. Download a text model or connect a remote model, then try again.' : errorMessage}
      </Text>
      {unavailable && <Text style={styles.hint}>{errorMessage}</Text>}
      <View style={styles.buttonRow}>
        {unavailable && onOpenModels && (
          <TouchableOpacity testID="improve-open-models" accessibilityRole="button" accessibilityLabel="Open Models" onPress={openModels} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Open Models</Text>
          </TouchableOpacity>
        )}
        {!unavailable && (
          <TouchableOpacity testID="improve-retry" accessibilityRole="button" accessibilityLabel="Try again" onPress={() => { void runAction(actionId); }} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Try again</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity testID="improve-keep-original" accessibilityRole="button" accessibilityLabel="Keep original" onPress={onClose} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Keep original</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderPreview = () => (
    <ImprovePreview
      original={baseText}
      proposed={previewText}
      editing={editing}
      canUndoEdit={editing || previewText !== generatedText}
      canApply={canApply}
      stale={stale}
      ambiguities={proposal?.ambiguities ?? []}
      keptDetails={!!proposal?.keptDetails}
      imageMode={imageMode}
      style={style}
      customTemplate={template}
      onChangeStyle={selectStyle}
      onChangeCustomTemplate={changeTemplate}
      onChangeProposed={setPreviewText}
      onToggleEdit={() => setEditing((value) => !value)}
      onUndo={() => { setPreviewText(generatedText); setEditing(false); }}
      onApply={apply}
      onCancel={onClose}
      onBack={imageMode ? undefined : () => setStage('choose')}
    />
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdropPress} onPress={onClose} testID="improve-sheet-backdrop" accessibilityLabel="Close improve prompt sheet">
          <Pressable style={styles.sheet} onPress={keepPress} testID="improve-sheet" accessibilityLabel="Improve prompt panel">
            <View style={styles.header}>
              <Text style={styles.headerTitle}>{imageMode ? 'Improve image prompt' : 'Improve prompt'}</Text>
              <TouchableOpacity testID="improve-close" accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.headerButton}>
                <Text style={styles.headerButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.scrollView} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" testID="improve-scroll">
              {!imageMode && imageModelActive && stage !== 'preview' && !hasReadyTextModel() && (
                <Text style={styles.note} testID="improve-image-model-note">
                  Improving loads a text model. A loaded image model may unload to make room.
                </Text>
              )}
              {stage === 'choose' && renderChoose()}
              {stage === 'loading' && renderLoading()}
              {stage === 'error' && renderError()}
              {stage === 'preview' && renderPreview()}
            </ScrollView>
            <ImproveModeRow mode={mode} onChange={changeMode} />
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};
