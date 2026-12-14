/**
 * The box at the top of the widget designer: say in plain words what the widget should show or do, and the loaded model builds
 * the design or changes the one on screen. The result is saved like any edit, so Undo brings the earlier design back.
 */
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { ensureTextModel } from '../../atlasTools/models';
import { completeSmallTask } from '../../services/engines';
import { whatToTry } from '../../utils/whatToTry';
import { designFromDescription, type Ask } from './canvasDescribe';
import type { CanvasDesign } from './canvasDesign';

interface Props {
  design: CanvasDesign;
  /** Saves the new design and returns what had to be changed to make it valid. */
  onDesign: (design: CanvasDesign) => string[];
  onNote: (note: string) => void;
  /** The model to ask; the loaded text model when left out. */
  ask?: Ask;
}

const askLoadedModel: Ask = async (messages) => {
  await ensureTextModel(null);
  return completeSmallTask(messages, 'The model is busy with another answer. Try again in a moment.');
};

export const DescribeWidget: React.FC<Props> = ({ design, onDesign, onNote, ask = askLoadedModel }) => {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const build = (): void => {
    setBusy(true);
    designFromDescription(text, design, ask)
      .then((r) => {
        if (!r.design) { onNote(r.error ?? 'No design came back. Try saying it another way.'); return; }
        const issues = [...r.issues, ...onDesign(r.design)];
        onNote(issues.length ? `Done, with changes to make it work: ${issues.join('; ')}. Undo goes back.` : 'Done. Undo goes back to the design before.');
        setText('');
      })
      .catch((e) => onNote(`Could not build it: ${whatToTry(e)}`))
      .finally(() => setBusy(false));
  };

  return (
    <View style={styles.box}>
      <Text style={[styles.label, { color: colors.text }]}>Describe your widget</Text>
      <TextInput value={text} onChangeText={setText} multiline editable={!busy} testID="canvas-describe"
        placeholder="For example: today's UV as colored bars from 7am to 7pm, or make the clock bigger and blue"
        placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      <View style={styles.row}>
        <Button title={busy ? 'Building' : 'Build it'} onPress={build} disabled={busy || !text.trim()} size="small" testID="canvas-describe-go" />
        {busy && <ActivityIndicator size="small" color={colors.primary} />}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  label: { ...TYPOGRAPHY.h3 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 64, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
});
