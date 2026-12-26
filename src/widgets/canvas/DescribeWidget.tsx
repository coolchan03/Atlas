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
import { ActionGateNotice, useActionGate } from '../../components/ActionGate';
import type { CanvasDesign } from './canvasDesign';

interface Props {
  design: CanvasDesign;
  /** Saves the new design and returns what had to be changed to make it valid. */
  onDesign: (design: CanvasDesign) => string[];
  onNote: (note: string) => void;
  /** The model to ask; the loaded text model when left out. */
  ask?: Ask;
  /** Saves the generated design as a named layout in the widget library. Null on success, or the reason it failed. */
  onSave?: (name: string, design: CanvasDesign) => string | null;
}

const askLoadedModel: Ask = async (messages) => {
  await ensureTextModel(null);
  return completeSmallTask(messages, 'The model is busy with another answer. Try again in a moment.');
};

export const DescribeWidget: React.FC<Props> = ({ design, onDesign, onNote, ask = askLoadedModel, onSave }) => {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [built, setBuilt] = useState<CanvasDesign | null>(null);
  const [saveName, setSaveName] = useState('');
  const [saveNote, setSaveNote] = useState<string | null>(null);

  const build = (): void => {
    setBusy(true);
    setSaveNote(null);
    designFromDescription(text, design, ask)
      .then((r) => {
        if (!r.design) { onNote(r.error ?? 'No design came back. Try saying it another way.'); return; }
        const issues = [...r.issues, ...onDesign(r.design)];
        setBuilt(r.design);
        setSaveName(r.design.name);
        onNote(issues.length ? `Done, with changes to make it work: ${issues.join('; ')}. Undo goes back.` : 'Done. Undo goes back to the design before.');
        setText('');
      })
      .catch((e) => onNote(`Could not build it: ${whatToTry(e)}`))
      .finally(() => setBusy(false));
  };

  const saveLayout = (): void => {
    if (!built || !onSave) return;
    const name = saveName.trim();
    if (!name) { setSaveNote('Give the widget a name first.'); return; }
    const problem = onSave(name, built);
    const message = problem ?? `Saved "${name.replace(/\s+/g, ' ').slice(0, 40)}" in your widgets. Edit it here or under Your saved widgets.`;
    setSaveNote(message);
    onNote(message);
    if (!problem) setBuilt(null);
  };
  const saveGate = useActionGate({
    screen: 'WidgetStudio', action: 'save-widget', onPress: saveLayout, disabled: !built || !onSave || !saveName.trim(),
  });

  return (
    <View style={styles.box}>
      <TextInput value={text} onChangeText={setText} multiline editable={!busy} testID="canvas-describe"
        placeholder="For example: today's UV as colored bars from 7am to 7pm, or make the clock bigger and blue"
        placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      <View style={styles.row}>
        <Button title={busy ? 'Building' : 'Build it'} onPress={build} disabled={busy || !text.trim()} size="small" testID="canvas-describe-go" />
        {busy && <ActivityIndicator size="small" color={colors.primary} />}
      </View>
      {built && onSave && (
        <View style={styles.saveBox} testID="canvas-describe-save-row">
          <TextInput value={saveName} onChangeText={setSaveName} placeholder="Name for this widget" placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="canvas-describe-save-name" />
          <Button title="Save layout" onPress={saveGate.onPress} disabled={!saveName.trim()} size="small" testID="canvas-describe-save" />
          <ActionGateNotice message={saveGate.notice} testID="canvas-describe-save-gate" />
        </View>
      )}
      {saveNote && <Text style={[styles.note, { color: colors.textMuted }]} testID="canvas-describe-saved">{saveNote}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 64, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  saveBox: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  note: { ...TYPOGRAPHY.meta },
});
