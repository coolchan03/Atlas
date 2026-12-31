/**
 * Everything the widget editor can do beyond the quick changes, folded away under Advanced: every layer with all its fields and
 * formulas, the widget's own values, what it may read, saved designs to share or paste, and the design as JSON.
 */
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { Fold } from '../../components/Fold';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { currentTarget } from '../../platform/featureSupport';
import { useCanvasWidget } from './canvasStore';
import { GlobalsEditor } from './GlobalsEditor';
import { LayerEditor, type LayerActions } from './LayerEditor';
import { SavedDesigns } from './SavedDesigns';
import { openNotificationAccess } from './canvasSync';
import type { CanvasPermission } from './canvasSources';
import type { LayerKind } from './canvasDesign';

export const PERMISSIONS: Array<{ id: CanvasPermission; label: string }> = [
  { id: 'schedule', label: 'Scheduled tasks' }, { id: 'people', label: 'People due for contact' }, { id: 'location', label: 'Weather where you are' },
  { id: 'calendar', label: 'Your calendar' }, { id: 'chats', label: 'Titles of your latest chats' }, { id: 'web', label: 'Web pages and feeds' },
  { id: 'github', label: 'GitHub' },
];
const KINDS: Array<{ kind: LayerKind; label: string }> = [
  { kind: 'shape', label: 'Shape' }, { kind: 'text', label: 'Text' }, { kind: 'icon', label: 'Icon' }, { kind: 'image', label: 'Picture' }, { kind: 'progress', label: 'Progress' },
  { kind: 'chart', label: 'Chart' }, { kind: 'group', label: 'Group' }, { kind: 'series', label: 'Series' },
];

interface Props {
  selected: number | null;
  /** Bumped when layers move, go or are replaced, so each editor's typed fields start again from the layer now in its place. */
  version: number;
  bump: () => void;
  actions: LayerActions;
  onNote: (note: string) => void;
}

export const CanvasAdvanced: React.FC<Props> = ({ selected, version, bump, actions, onNote }) => {
  const { colors } = useTheme();
  const { design, granted, setDesign, addLayer, setGranted, reset } = useCanvasWidget();
  const [json, setJson] = useState<string | null>(null);
  const muted = [styles.meta, { color: colors.textMuted }];

  const applyJson = (): void => {
    if (json === null) return;
    try {
      const issues = setDesign(JSON.parse(json));
      onNote(issues.length ? `Saved with changes: ${issues.join('; ')}` : 'Saved.');
      setJson(null);
      bump();
    } catch (e) {
      onNote(`That is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <View style={styles.box}>
      <Fold title={`Layers (${design.layers.length})`} testID="canvas-fold-layers">
        <View style={styles.box}>
          <Text style={muted}>Back to front, with every field and formula. The part picked on the preview is marked.</Text>
          {design.layers.map((layer, i) => (
            <LayerEditor key={`${version}-${i}-${layer.kind}`} layer={layer} path={[i]} count={design.layers.length} selected={selected === i} actions={actions} />
          ))}
          <View style={styles.row}>
            {KINDS.map((k) => <Button key={k.kind} title={`Add ${k.label.toLowerCase()}`} variant="outline" size="small" onPress={() => { addLayer(k.kind); bump(); }} testID={`canvas-add-${k.kind}`} />)}
          </View>
        </View>
      </Fold>
      <Fold title="Values the widget keeps" testID="canvas-fold-values">
        <View style={styles.box}>
          <Text style={muted}>Switches, lists and numbers that taps can change, like a second page or which city to show.</Text>
          <GlobalsEditor key={`g-${version}`} globals={design.globals} onChange={(globals) => setDesign({ ...design, globals })} />
        </View>
      </Fold>
      <Fold title="What the widget may read" testID="canvas-fold-settings">
        <View style={styles.box}>
          {PERMISSIONS.map((p) => (
            <View key={p.id} style={styles.switchRow}>
              <Text style={[styles.text, { color: colors.text }]}>{p.label}</Text>
              <Switch accessibilityLabel={p.label} value={granted.includes(p.id)} onValueChange={(on) => setGranted(p.id, on)} testID={`canvas-allow-${p.id}`} />
            </View>
          ))}
          {currentTarget() === 'android' && (
            <>
              <Text style={muted}>The song playing and your notifications need Android's notification access for Atlantis. The Wi-Fi name also needs location.</Text>
              <Button title="Allow music and notifications" variant="outline" size="small" testID="canvas-allow-notifications"
                onPress={() => { openNotificationAccess().then((ok) => { if (!ok) onNote('This device has no page for that.'); }).catch(() => undefined); }} />
            </>
          )}
        </View>
      </Fold>
      <Fold title="Saved designs: edit, share, paste" testID="canvas-fold-designs">
        <SavedDesigns design={design} onUse={(d) => { const issues = setDesign(d); bump(); return issues; }} onNote={onNote} />
      </Fold>
      <Fold title="The design as JSON, start over" testID="canvas-fold-advanced">
        <View style={styles.box}>
          {json === null ? (
            <Button title="Edit as JSON" variant="outline" onPress={() => setJson(JSON.stringify(design, null, 2))} testID="canvas-json-open" />
          ) : (
            <>
              <TextInput accessibilityLabel="Widget design as JSON" value={json} onChangeText={setJson} multiline autoCapitalize="none" autoCorrect={false}
                style={[styles.json, { color: colors.text, borderColor: colors.border }]} testID="canvas-json" />
              <View style={styles.row}>
                <Button title="Save" onPress={applyJson} testID="canvas-json-save" />
                <Button title="Cancel" variant="outline" onPress={() => setJson(null)} />
              </View>
            </>
          )}
          <Button title="Start over" variant="outline" onPress={() => { reset(); bump(); onNote('Back to the starting design.'); }} testID="canvas-reset" />
        </View>
      </Fold>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  text: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  json: { ...TYPOGRAPHY.meta, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 200, fontFamily: 'monospace' },
});
