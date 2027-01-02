import { logIgnored } from '../../utils/logIgnored';
import React, { useState, useRef } from 'react';

let _attachmentIdSeq = 0;
const nextAttachmentId = () => `${Date.now()}-${(++_attachmentIdSeq).toString(36)}`;
import { StyleSheet, View, Text, Image, ScrollView, TouchableOpacity, Platform, ActionSheetIOS } from 'react-native';
import { launchImageLibrary, launchCamera, Asset } from 'react-native-image-picker';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { MediaAttachment } from '../../types';
import { documentService, readableFileName } from '../../services/documentService';
import { audioSessionManager } from '../../services/audioSessionManager';
import { AlertState, showAlert, hideAlert } from '../CustomAlert';
import { createStyles } from './styles';
import { isPickerStuck } from '../../utils/pickerErrorUtils';
import { estimateReply, fmtSec, roughTokens } from '../../atlasTools/speed';
import { useAppStore } from '../../stores/appStore';
const attachmentStyles = StyleSheet.create({
  readTime: { opacity: 0.7 },
});


/** Seconds the model in use needs to read this text (null = speed not learned yet). */
const readSeconds = (chars: number): number | null => {
  const e = estimateReply(useAppStore.getState().activeModelId, roughTokens(chars));
  return e ? e.firstWordsSec : null;
};

// ─── useAttachments hook ──────────────────────────────────────────────────────

export function useAttachments(setAlertState: (state: AlertState) => void, privateChat = false) {
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [documentStates, setDocumentStates] = useState<Record<string, 'processing' | 'ready' | 'failed'>>({});
  const retrySources = useRef(new Map<string, { uri: string; name: string }>());
  const isPickingRef = useRef(false);

  const addAttachments = (assets: Asset[]) => {
    const newAttachments: MediaAttachment[] = assets
      .filter(asset => asset.uri)
      .map(asset => ({
        id: nextAttachmentId(),
        type: 'image' as const,
        uri: asset.uri!,
        mimeType: asset.type,
        width: asset.width,
        height: asset.height,
        fileName: asset.fileName,
      }));
    setAttachments(prev => [...prev, ...newAttachments]);
  };

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(a => a.id !== id));
    retrySources.current.delete(id);
    setDocumentStates(prev => { const next = { ...prev }; delete next[id]; return next; });
  };

  const pickFromLibrary = async () => {
    try {
      // Release the iOS audio session first: in voice mode the active playback session
      // collides with the native picker and hangs the app (device 2026-07-15). No-op on
      // Android and when no session is active.
      await audioSessionManager.deactivate();
      const result = await launchImageLibrary({ mediaType: 'photo', quality: 0.8, maxWidth: 1024, maxHeight: 1024, selectionLimit: 10 });
      if (result.assets && result.assets.length > 0) addAttachments(result.assets);
    } catch (_pickError) { /* no-op: image picker already reports failure to the user via native UI */ logIgnored('Attachments.tsx line 63')(_pickError); } finally {
      // Re-assert the playback session: if the user CANCELS the picker we deactivated for, voice
      // mode would otherwise stay muted until the next audio action (Gitar). iOS-only no-op on Android.
      audioSessionManager.ensurePlayback().catch(logIgnored('audioSessionManager.ensurePlayback()'));
    }
  };

  const pickFromCamera = async () => {
    try {
      // Release the iOS audio session first (see pickFromLibrary): the camera grabs audio
      // hardware and collides with an active voice-mode session. No-op on Android.
      await audioSessionManager.deactivate();
      const result = await launchCamera({ mediaType: 'photo', quality: 0.8, maxWidth: 1024, maxHeight: 1024 });
      if (result.assets && result.assets.length > 0) addAttachments(result.assets);
    } catch (_cameraError) { /* no-op: camera picker already reports failure to the user via native UI */ logIgnored('Attachments.tsx line 79')(_cameraError); } finally {
      // Re-assert the playback session on cancel/return so voice mode isn't left muted (Gitar).
      audioSessionManager.ensurePlayback().catch(logIgnored('audioSessionManager.ensurePlayback()'));
    }
  };

  const handlePickImage = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Camera', 'Photo Library', 'Cancel'], cancelButtonIndex: 2 },
        (index) => {
          if (index === 0) pickFromCamera();
          else if (index === 1) pickFromLibrary();
        },
      );
    } else {
      setAlertState(showAlert(
        'Add Image',
        'Choose image source',
        [
          { text: 'Camera', onPress: () => { setAlertState(hideAlert()); setTimeout(pickFromCamera, 300); } },
          { text: 'Photo Library', onPress: () => { setAlertState(hideAlert()); setTimeout(pickFromLibrary, 300); } },
        ],
      ));
    }
  };

  /** Reads each picked file in turn. A file that cannot be read does not stop the others; the problems are reported together. */
  const readOne = async (id: string, uri: string, fileName: string) => {
    setDocumentStates(prev => ({ ...prev, [id]: 'processing' }));
    try {
      const attachment = await documentService.processDocumentFromPath(uri, fileName, { persist: !privateChat, requireText: true, largeText: true });
      if (!attachment) throw new Error('Atlantis could not extract readable content from this file.');
      const source = retrySources.current.get(id);
      if (!source) return attachment;
      if (attachment.id !== id) { retrySources.current.delete(id); retrySources.current.set(attachment.id, source); }
      setAttachments(prev => [...prev.filter(a => a.id !== id && a.id !== attachment.id), attachment]);
      setDocumentStates(prev => { const next = { ...prev }; delete next[id]; next[attachment.id] = 'ready'; return next; });
      return attachment;
    } catch (error) {
      setDocumentStates(prev => ({ ...prev, [id]: 'failed' }));
      throw error;
    }
  };

  const readPicked = async (files: { uri: string; name?: string | null; type?: string | null }[]) => {
    const unsupported: string[] = [];
    const failed: { name: string; reason: string }[] = [];
    const big: { id: string; name: string; secs: number }[] = [];
    for (const file of files) {
      // A name with no extension (common for Android downloads) is read by the type the picker reports.
      const fileName = readableFileName(file.name || 'document', file.type);
      if (!documentService.isSupported(fileName)) { unsupported.push(fileName); continue; }
      const id = nextAttachmentId();
      retrySources.current.set(id, { uri: file.uri, name: fileName });
      setAttachments(prev => [...prev, { id, type: 'document', uri: file.uri, fileName }]);
      try {
        const attachment = await readOne(id, file.uri, fileName);
        const secs = readSeconds((attachment.textContent || '').length);
        if (secs !== null && secs > 45) big.push({ id: attachment.id, name: fileName, secs });
      } catch (readError) {
        logIgnored(`Attachments read ${fileName}`)(readError);
        failed.push({ name: fileName, reason: (readError as Error)?.message || 'It could not be read. Retry from the attachment.' });
      }
    }
    return { unsupported, failed, big };
  };

  const retryAttachment = async (id: string) => {
    const source = retrySources.current.get(id);
    if (!source) return;
    try { await readOne(id, source.uri, source.name); }
    catch (error) {
      logIgnored(`Attachments retry ${source.name}`)(error);
      setAlertState(showAlert('Could not read file', (error as Error)?.message || 'Try selecting the file again.', [{ text: 'OK' }]));
    }
  };

  const reportPicked = ({ unsupported, failed, big }: Awaited<ReturnType<typeof readPicked>>) => {
    if (unsupported.length) {
      const names = unsupported.map(n => `"${n}"`).join(', ');
      setAlertState(showAlert(
        unsupported.length === 1 ? 'Unsupported File' : 'Unsupported Files',
        `${names} ${unsupported.length === 1 ? 'is' : 'are'} not supported. Supported: PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, RTF, text, Markdown, CSV, JSON and code files.`,
        [{ text: 'OK' }],
      ));
    } else if (failed.length) {
      const failureNames = failed.map(f => `"${f.name}": ${f.reason}`).join('\n');
      setAlertState(failed.length === 1
        ? showAlert('Error', failed[0].reason, [{ text: 'OK' }])
        : showAlert('Could not read', `${failureNames}\nThe other files were added.`, [{ text: 'OK' }]));
    } else if (big.length) {
      const total = big.reduce((sum, b) => sum + b.secs, 0);
      const which = big.length === 1 ? `"${big[0].name}"` : `these ${big.length} files`;
      setAlertState(showAlert(
        'Big document',
        `The AI will need about ${fmtSec(total)} to read ${which} before it starts answering. Very long files may also be cut short to fit its memory.`,
        [{ text: 'Keep it' }, { text: 'Remove', style: 'destructive', onPress: () => setAttachments(prev => prev.filter(a => !big.some(b => b.id === a.id))) }],
      ));
    }
  };

  /** Files already selected by a Windows drag-and-drop gesture use the same parser/status path as the file picker. */
  const handleDroppedDocuments = async (files: { uri: string; name: string }[]) => {
    if (!files.length || isPickingRef.current) return;
    isPickingRef.current = true;
    try { reportPicked(await readPicked(files)); }
    catch (error) { setAlertState(showAlert('Could not add files', (error as Error)?.message || 'Try dropping the files again.', [{ text: 'OK' }])); }
    finally { isPickingRef.current = false; }
  };

  const handlePickDocument = async () => {
    if (isPickingRef.current) return;
    isPickingRef.current = true;
    try {
      const result = await pick({ type: [types.allFiles], allowMultiSelection: true });
      if (!result.length) return;
      reportPicked(await readPicked(result));
    } catch (pickError: any) {
      if (isErrorWithCode(pickError) && pickError.code === errorCodes.OPERATION_CANCELED) return;
      if (isPickerStuck(pickError)) {
        setAlertState(showAlert(
          'File Picker Unavailable',
          "The file picker isn't responding. Please close and reopen the app, then try again.",
          [{ text: 'OK' }],
        ));
        return;
      }
      setAlertState(showAlert('Error', pickError.message || 'Failed to read document', [{ text: 'OK' }]));
    } finally {
      isPickingRef.current = false;
    }
  };

  const addAudioAttachment = (audio: {
    uri: string;
    audioFormat: 'wav' | 'mp3';
    audioDurationSeconds?: number;
    transcription?: string;
  }) => {
    const attachment: MediaAttachment = {
      id: nextAttachmentId(),
      type: 'audio',
      uri: audio.uri,
      audioFormat: audio.audioFormat,
      audioDurationSeconds: audio.audioDurationSeconds,
      fileName: audio.uri.split('/').pop(),
      // Reuse `textContent` (the attachment's associated text) for the whisper
      // transcription. This is display-only for audio: llmMessages sends the
      // transcription to the model via `message.content`, never from here.
      ...(audio.transcription?.trim() ? { textContent: audio.transcription.trim() } : {}),
    };
    setAttachments(prev => [...prev, attachment]);
  };

  /** A picture handed over by another screen (Look up part of a picture). */
  const addImage = (image: { uri: string; width: number; height: number }) => {
    setAttachments(prev => [...prev, { id: nextAttachmentId(), type: 'image', uri: image.uri, mimeType: 'image/jpeg', width: image.width, height: image.height, fileName: 'lookup.jpg' }]);
  };

  const clearAttachments = () => {
    setAttachments([]);
    setDocumentStates({});
    retrySources.current.clear();
  };

  /** Puts back the attachments of a send that was taken back inside the undo window. */
  const restoreAttachments = (list: MediaAttachment[]) => {
    setAttachments(list);
    setDocumentStates(Object.fromEntries(list.filter(a => a.type === 'document').map(a => [a.id, 'ready' as const])));
    retrySources.current.clear();
  };

  return { attachments, documentStates, retryAttachment, removeAttachment, clearAttachments, restoreAttachments, handlePickImage, handlePickDocument, handleDroppedDocuments, addAudioAttachment, addImage };
}

// ─── AttachmentPreview component ─────────────────────────────────────────────

interface AttachmentPreviewProps {
  attachments: MediaAttachment[];
  documentStates?: Record<string, 'processing' | 'ready' | 'failed'>;
  onRemove: (id: string) => void;
  onRetry?: (id: string) => void;
  /** Tapping an image thumbnail opens the shared fullscreen image viewer (same
   * handler the in-message generated/attached images use). Optional so the
   * component still renders without a viewer wired up. */
  onImagePress?: (uri: string) => void;
}

export const AttachmentPreview: React.FC<AttachmentPreviewProps> = ({ attachments, documentStates = {}, onRemove, onRetry, onImagePress }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (attachments.length === 0) return null;

  return (
    <ScrollView
      testID="attachments-container"
      horizontal
      style={styles.attachmentsContainer}
      contentContainerStyle={styles.attachmentsContent}
      showsHorizontalScrollIndicator={false}
    >
      {attachments.map(attachment => (
        <View key={attachment.id} testID={`attachment-preview-${attachment.id}`} style={styles.attachmentPreview}>
          {attachment.type === 'image' ? (
            <TouchableOpacity
              testID={`attachment-image-${attachment.id}`}
              accessibilityRole="button"
              accessibilityLabel="Open attached image"
              accessibilityState={{ disabled: !onImagePress }}
              activeOpacity={0.8}
              disabled={!onImagePress}
              onPress={() => onImagePress?.(attachment.uri)}
            >
              <Image
                source={{ uri: attachment.uri }}
                style={styles.attachmentImage}
              />
            </TouchableOpacity>
          ) : attachment.type === 'audio' ? (
            <View testID={`audio-preview-${attachment.id}`} style={styles.documentPreview}>
              <Icon name="mic" size={24} color={colors.primary} />
              <Text style={styles.documentName} numberOfLines={2}>Voice</Text>
            </View>
          ) : (
            <View testID={`document-preview-${attachment.id}`} style={styles.documentPreview}>
              <Icon name="file-text" size={24} color={colors.primary} />
              <Text style={styles.documentName} numberOfLines={2}>
                {attachment.fileName || 'Document'}
              </Text>
              {(() => { const s = readSeconds((attachment.textContent || '').length); return s !== null && s > 5 ? <Text style={[styles.documentName, attachmentStyles.readTime]}>~{fmtSec(s)} to read</Text> : null; })()}
              {documentStates[attachment.id] === 'processing' && <Text style={styles.attachmentStatus}>Processing…</Text>}
              {documentStates[attachment.id] === 'ready' && <Text style={styles.attachmentStatus}>Ready</Text>}
              {documentStates[attachment.id] === 'failed' && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Retry reading ${attachment.fileName || 'document'}`} onPress={() => onRetry?.(attachment.id)}>
                  <Text style={[styles.attachmentStatus, { color: colors.error }]}>Failed · Retry</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Remove attachment"
            testID={`remove-attachment-${attachment.id}`}
            hitSlop={14}
            style={styles.removeAttachment}
            onPress={() => onRemove(attachment.id)}
          >
            <Text style={styles.removeAttachmentText}>&times;</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
};
