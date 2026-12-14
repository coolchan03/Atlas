/**
 * The canvas widget designer: a box to describe the widget in plain words, a preview drawn from the same design the phone gets
 * (tap it to pick a layer and try its taps, drag to move, pinch to resize), then folded sections for the layers, starter and saved
 * designs, which design each placed widget shows, taps, the widget's own values, what it may read, and the JSON.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Button } from '../../components/Button';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { useCanvasWidget } from './canvasStore';
import { resolveCanvas, type CanvasRender } from './resolveCanvas';
import { CanvasStage } from './CanvasStage';
import { LayerEditor, type LayerActions } from './LayerEditor';
import { GlobalsEditor } from './GlobalsEditor';
import { PlacedWidgets } from './PlacedWidgets';
import { useCanvasLibrary } from './canvasLibrary';
import { openNotificationAccess } from './canvasSync';
import { TapPicker } from './TapPicker';
import { SavedDesigns } from './SavedDesigns';
import { DescribeWidget } from './DescribeWidget';
import { Fold } from '../../components/Fold';
import type { CanvasPermission } from './canvasSources';
import type { LayerKind } from './canvasDesign';
import type { FormulaContext } from './values';

const PERMISSIONS: Array<{ id: CanvasPermission; label: string }> = [
  { id: 'schedule', label: 'Scheduled tasks' }, { id: 'people', label: 'People due for contact' }, { id: 'location', label: 'Weather where you are' },
  { id: 'calendar', label: 'Your calendar' }, { id: 'chats', label: 'Titles of your latest chats' }, { id: 'web', label: 'Web pages and feeds' },
  { id: 'github', label: 'GitHub' },
];
const KINDS: Array<{ kind: LayerKind; label: string }> = [
  { kind: 'shape', label: 'Shape' }, { kind: 'text', label: 'Text' }, { kind: 'icon', label: 'Icon' }, { kind: 'image', label: 'Picture' }, { kind: 'progress', label: 'Progress' },
  { kind: 'chart', label: 'Chart' }, { kind: 'group', label: 'Group' }, { kind: 'series', label: 'Series' },
];

/** Lets the person pick a picture and keeps a copy where the widget can read it. Null when they cancel. */
async function pickPicture(): Promise<string | null> {
  const picker = require('@react-native-documents/picker') as typeof import('@react-native-documents/picker');
  try {
    const [picked] = await picker.pick({ type: [picker.types.images] });
    const name = (picked.name ?? 'picture.png').replace(/[^\w.-]+/g, '_');
    const [copy] = await picker.keepLocalCopy({ files: [{ uri: picked.uri, fileName: `widget-${Date.now()}-${name}` }], destination: 'documentDirectory' });
    if (copy.status !== 'success') throw new Error(copy.copyError ?? 'The picture could not be copied.');
    return decodeURIComponent(copy.localUri.replace(/^file:\/\//, ''));
  } catch (e) {
    if (picker.isErrorWithCode(e) && e.code === picker.errorCodes.OPERATION_CANCELED) return null;
    throw e;
  }
}

export const CanvasDesignerScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { design, granted, past, future, setDesign, updateLayer, addLayer, removeLayer, moveLayer, duplicateLayer, setGranted, undo, redo, reset } = useCanvasWidget();
  const saved = useCanvasLibrary((s) => s.saved);
  const [selected, setSelected] = useState<number | null>(null);
  const [drawn, setDrawn] = useState<{ render: CanvasRender; ctx: FormulaContext } | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Bumped when layers move, go or are replaced, so each editor's typed fields start again from the layer now in its place.
  const [version, setVersion] = useState(0);
  const bump = (): void => setVersion((v) => v + 1);
  useEffect(() => {
    let current = true;
    resolveCanvas(design, new Set(granted)).then((r) => { if (current) setDrawn(r); }).catch(() => { if (current) setDrawn(null); });
    return () => { current = false; };
  }, [design, granted]);

  const applyJson = (): void => {
    if (json === null) return;
    try {
      const issues = setDesign(JSON.parse(json));
      setNote(issues.length ? `Saved with changes: ${issues.join('; ')}` : 'Saved.');
      setJson(null);
      bump();
    } catch (e) {
      setNote(`That is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const choosePicture = (at: number[]): void => {
    pickPicture().then((path) => { if (path) updateLayer(at, { path }); }).catch((e) => setNote(e instanceof Error ? e.message : String(e)));
  };
  const actions: LayerActions = {
    change: (at, p) => updateLayer(at, p),
    move: (at, d) => { moveLayer(at, d); bump(); },
    remove: (at) => { removeLayer(at); setSelected(null); bump(); },
    duplicate: (at) => { duplicateLayer(at); bump(); },
    add: (kind, into) => { addLayer(kind, into); bump(); },
    pickImage: choosePicture,
  };
  const history = (step: () => void): void => { step(); setSelected(null); bump(); };
  const choices = [{ id: design.id, name: `${design.name} (editing)` }, ...saved.filter((x) => x.design.id !== design.id).map((x) => ({ id: x.design.id, name: x.name }))];
  const muted = [styles.meta, { color: colors.textMuted }];

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Canvas widget" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <DescribeWidget design={design} onNote={setNote} onDesign={(d) => { const issues = setDesign(d); setSelected(null); bump(); return issues; }} />
        {drawn && (
          <CanvasStage design={design} render={drawn.render} ctx={drawn.ctx} width={Math.min(width - SPACING.lg * 2, 480)} selected={selected}
            onSelect={setSelected} onChange={(i, p) => { updateLayer(i, p); bump(); }} onNote={setNote} />
        )}
        <Text style={muted}>Tap the preview to pick a layer and try its tap. Drag a picked layer to move it, pinch to resize it.</Text>
        <View style={styles.row}>
          <Button title="Undo" variant="outline" size="small" disabled={!past.length} onPress={() => history(undo)} testID="canvas-undo" />
          <Button title="Redo" variant="outline" size="small" disabled={!future.length} onPress={() => history(redo)} testID="canvas-redo" />
        </View>
        {!!drawn?.render.errors.length && (
          <View testID="canvas-errors">{drawn.render.errors.map((e) => <Text key={e} style={[styles.meta, { color: colors.error }]}>{e}</Text>)}</View>
        )}
        {note && <Text style={muted} testID="canvas-note">{note}</Text>}

        <Fold key={`layers-${selected ?? 'none'}`} title={`Layers (${design.layers.length})`} defaultOpen={selected !== null} testID="canvas-fold-layers">
          <View style={styles.section}>
            <Text style={muted}>Back to front. The layer picked on the preview is marked.</Text>
            {design.layers.map((layer, i) => (
              <LayerEditor key={`${version}-${i}-${layer.kind}`} layer={layer} path={[i]} count={design.layers.length} selected={selected === i} actions={actions} />
            ))}
            <View style={styles.row}>
              {KINDS.map((k) => <Button key={k.kind} title={`Add ${k.label.toLowerCase()}`} variant="outline" size="small" onPress={() => addLayer(k.kind)} testID={`canvas-add-${k.kind}`} />)}
            </View>
          </View>
        </Fold>

        <Fold title="Starter widgets and saved designs" testID="canvas-fold-designs">
          <SavedDesigns design={design} onUse={(d) => { const issues = setDesign(d); bump(); return issues; }} onNote={setNote} />
        </Fold>

        <Fold title="Widgets on your home screen" testID="canvas-fold-placed">
          <View style={styles.section}>
            <Text style={muted}>Add one from your home screen: touch and hold, Widgets, Atlas canvas. Each one can show a different design.</Text>
            <PlacedWidgets designs={choices} onNote={setNote} />
          </View>
        </Fold>

        <Fold title="Taps, values and what it may read" testID="canvas-fold-settings">
          <View style={styles.section}>
            <Text style={[styles.label, { color: colors.text }]}>Tapping anywhere else</Text>
            <TapPicker key={`bg-${version}`} value={design.tap} onChange={(tap) => setDesign({ ...design, tap })} testID="canvas-tap" />
            <Text style={[styles.label, { color: colors.text }]}>The widget's own values</Text>
            <GlobalsEditor key={`g-${version}`} globals={design.globals} onChange={(globals) => setDesign({ ...design, globals })} />
            <Text style={[styles.label, { color: colors.text }]}>What the widget may read</Text>
            {PERMISSIONS.map((p) => (
              <View key={p.id} style={styles.switchRow}>
                <Text style={[styles.text, { color: colors.text }]}>{p.label}</Text>
                <Switch value={granted.includes(p.id)} onValueChange={(on) => setGranted(p.id, on)} testID={`canvas-allow-${p.id}`} />
              </View>
            ))}
            <Text style={muted}>The song playing and your notifications need Android's notification access for Atlas. The Wi-Fi name also needs location.</Text>
            <Button title="Allow music and notifications" variant="outline" size="small" testID="canvas-allow-notifications"
              onPress={() => { openNotificationAccess().then((ok) => { if (!ok) setNote('This device has no page for that.'); }).catch(() => undefined); }} />
          </View>
        </Fold>

        <Fold title="Advanced: the design as JSON, start over" testID="canvas-fold-advanced">
          <View style={styles.section}>
            {json === null ? (
              <Button title="Edit as JSON" variant="outline" onPress={() => setJson(JSON.stringify(design, null, 2))} testID="canvas-json-open" />
            ) : (
              <>
                <TextInput value={json} onChangeText={setJson} multiline autoCapitalize="none" autoCorrect={false}
                  style={[styles.json, { color: colors.text, borderColor: colors.border }]} testID="canvas-json" />
                <View style={styles.row}>
                  <Button title="Save" onPress={applyJson} testID="canvas-json-save" />
                  <Button title="Cancel" variant="outline" onPress={() => setJson(null)} />
                </View>
              </>
            )}
            <Button title="Start over" variant="outline" onPress={() => { reset(); bump(); setNote('Back to the starting design.'); }} testID="canvas-reset" />
          </View>
        </Fold>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  label: { ...TYPOGRAPHY.body },
  section: { gap: SPACING.md },
  text: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  json: { ...TYPOGRAPHY.meta, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 200, fontFamily: 'monospace' },
});
