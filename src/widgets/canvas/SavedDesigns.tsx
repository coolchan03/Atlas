/**
 * Saved designs on the canvas designer: save the current design under a name, put a saved one on the widget, share one as text,
 * paste one in, or delete it. Every placed canvas widget shows the design that is on the widget now.
 */
import React, { useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { exportText, importText, useCanvasLibrary } from './canvasLibrary';
import { CANVAS_PRESETS, presetDesign } from './canvasPresets';
import type { CanvasDesign } from './canvasDesign';

interface Props {
  design: CanvasDesign;
  /** Puts a design on the widget; returns what had to change. */
  onUse: (design: CanvasDesign) => string[];
  onNote: (note: string) => void;
}

export const SavedDesigns: React.FC<Props> = ({ design, onUse, onNote }) => {
  const { colors } = useTheme();
  const { saved, save, remove } = useCanvasLibrary();
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState<string | null>(null);
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];

  const saveCurrent = (): void => {
    const problem = save(name, design);
    onNote(problem ?? `Saved as ${name.trim()}.`);
    if (!problem) setName('');
  };
  const share = (title: string, d: CanvasDesign): void => {
    Share.share({ title, message: exportText(title, d) }).catch((e) => onNote(e instanceof Error ? e.message : String(e)));
  };
  const use = (title: string, d: CanvasDesign): void => {
    const issues = onUse(d);
    onNote(issues.length ? `Editing ${title}, with changes: ${issues.join('; ')}` : `Editing ${title}.`);
  };
  const bringIn = (): void => {
    if (pasted === null) return;
    const got = importText(pasted);
    if (typeof got === 'string') { onNote(got); return; }
    const problem = save(got.name, got.design);
    if (problem) { onNote(problem); return; }
    setPasted(null);
    onNote(got.issues.length ? `Added ${got.name}, with changes: ${got.issues.join('; ')}` : `Added ${got.name} to your designs.`);
  };

  const addStarter = (index: number): void => {
    const preset = CANVAS_PRESETS[index];
    const problem = save(preset.name, presetDesign(preset));
    onNote(problem ?? `${preset.name} is in your designs. Press Edit to change it, or put it on a widget under Widgets on your home screen.`);
  };

  return (
    <View style={styles.box}>
      <Text style={[styles.heading, { color: colors.text }]}>Starter widgets</Text>
      {CANVAS_PRESETS.map((p, i) => (
        <View key={p.id} style={styles.row} testID={`canvas-starter-${p.id}`}>
          <View style={styles.grow}>
            <Text style={[styles.text, { color: colors.text }]}>{p.name}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{p.about}</Text>
          </View>
          <Button title="Add" size="small" variant="outline" onPress={() => addStarter(i)} testID={`canvas-starter-add-${p.id}`} />
          <Button title="Edit" size="small" variant="outline" onPress={() => use(p.name, presetDesign(p))} testID={`canvas-starter-use-${p.id}`} />
        </View>
      ))}
      <Text style={[styles.heading, { color: colors.text }]}>Saved designs</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>Each canvas widget on your home screen can show a different design: pick it under Widgets on your home screen.</Text>
      <View style={styles.row}>
        <TextInput value={name} onChangeText={setName} placeholder="Name for this design" placeholderTextColor={colors.textMuted}
          style={[field, styles.grow]} testID="canvas-save-name" />
        <Button title="Save" size="small" onPress={saveCurrent} testID="canvas-save" />
      </View>
      {saved.map((s) => (
        <View key={s.name} style={styles.row} testID={`canvas-saved-${s.name}`}>
          <Text style={[styles.text, { color: colors.text }]} numberOfLines={1}>{s.name}</Text>
          <Button title="Edit" size="small" onPress={() => use(s.name, s.design)} testID={`canvas-use-${s.name}`} />
          <Button title="Share" size="small" variant="outline" onPress={() => share(s.name, s.design)} />
          <Button title="Delete" size="small" variant="outline" onPress={() => { remove(s.name); onNote(`Deleted ${s.name}.`); }} testID={`canvas-delete-${s.name}`} />
        </View>
      ))}
      <View style={styles.row}>
        <Button title="Share this design" size="small" variant="outline" onPress={() => share('Widget design', design)} testID="canvas-share" />
        <Button title="Paste a design" size="small" variant="outline" onPress={() => setPasted('')} testID="canvas-paste-open" />
      </View>
      {pasted !== null && (
        <>
          <TextInput value={pasted} onChangeText={setPasted} multiline autoCapitalize="none" autoCorrect={false}
            placeholder="Paste the design text here" placeholderTextColor={colors.textMuted} style={[field, styles.json]} testID="canvas-paste" />
          <View style={styles.row}>
            <Button title="Add to my designs" size="small" onPress={bringIn} testID="canvas-paste-save" />
            <Button title="Cancel" size="small" variant="outline" onPress={() => setPasted(null)} />
          </View>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.h3 },
  text: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  grow: { flex: 1 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  json: { ...TYPOGRAPHY.meta, minHeight: 120, fontFamily: 'monospace' },
});
