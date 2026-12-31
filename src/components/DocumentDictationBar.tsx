/**
 * The buttons above a project document's text: dictate (the spoken words are added at the end) and check continuity against the
 * project's other story documents. Kept apart from the editor so the editor stays readable.
 */
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { SPACING } from '../constants';
import { Button } from './Button';
import { useVoiceInput } from './ChatInput/Voice';
import { checkContinuity } from '../story/continuityTool';

export function DocumentDictationBar({ projectId, text, saving, onDictated }: { projectId: string; text: string; saving: boolean; onDictated: (next: string) => void }) {
  const voice = useVoiceInput({ conversationId: null, onTranscript: (spoken: string) => onDictated(text ? `${text}\n${spoken}` : spoken) });
  const [checking, setChecking] = useState(false);
  const continuity = async () => {
    setChecking(true);
    try { Alert.alert('Story continuity', await checkContinuity({ chapter: text }, projectId)); }
    catch (e) { Alert.alert('Story continuity', (e as Error).message); }
    finally { setChecking(false); }
  };
  return (
    <View style={styles.row}>
      <Button title={voice.isRecording ? 'Stop dictating' : 'Dictate'} size="small" variant="outline" disabled={saving || !voice.voiceAvailable} onPress={() => (voice.isRecording ? voice.stopRecording() : voice.startRecording())} testID="project-doc-dictate" />
      {!!text.trim() && <Button title={checking ? 'Checking continuity…' : 'Check continuity'} size="small" variant="outline" disabled={saving || checking} onPress={continuity} testID="project-doc-continuity" />}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm } });
