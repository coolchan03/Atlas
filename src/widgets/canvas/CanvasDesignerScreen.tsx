/**
 * The canvas widget designer: a preview drawn from the same design the phone gets, the layers to edit by hand, the design as
 * JSON to paste or copy, and what the widget may read. The quickest way to a design is to ask Atlas in a chat; this screen is
 * for looking at it and fine-tuning.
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
import { CanvasPreview } from './CanvasPreview';
import { LayerEditor } from './LayerEditor';
import { TapPicker } from './TapPicker';
import { SavedDesigns } from './SavedDesigns';
import type { CanvasPermission } from './canvasSources';
import type { LayerKind } from './canvasDesign';
import type { FormulaContext } from './values';

const PERMISSIONS: Array<{ id: CanvasPermission; label: string }> = [
  { id: 'schedule', label: 'Scheduled tasks' }, { id: 'people', label: 'People due for contact' }, { id: 'location', label: 'Weather where you are' },
  { id: 'chats', label: 'Titles of your latest chats' }, { id: 'github', label: 'GitHub' },
];
const KINDS: Array<{ kind: LayerKind; label: string }> = [
  { kind: 'shape', label: 'Shape' }, { kind: 'text', label: 'Text' }, { kind: 'icon', label: 'Icon' }, { kind: 'image', label: 'Picture' }, { kind: 'progress', label: 'Progress' },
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
  const { design, granted, setDesign, updateLayer, addLayer, removeLayer, moveLayer, setGranted, reset } = useCanvasWidget();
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
  const choosePicture = (index: number): void => {
    pickPicture().then((path) => { if (path) updateLayer(index, { path }); }).catch((e) => setNote(e instanceof Error ? e.message : String(e)));
  };
  const muted = [styles.meta, { color: colors.textMuted }];

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Canvas widget" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={muted}>Add it from your home screen: touch and hold, Widgets, Atlas canvas. Or ask Atlas in a chat, for example: make my widget show the time, the battery as a ring and the weather.</Text>
        {drawn && <CanvasPreview render={drawn.render} live={drawn.ctx} width={Math.min(width - SPACING.lg * 2, 480)} />}
        {!!drawn?.render.errors.length && (
          <View testID="canvas-errors">{drawn.render.errors.map((e) => <Text key={e} style={[styles.meta, { color: colors.error }]}>{e}</Text>)}</View>
        )}
        {note && <Text style={muted} testID="canvas-note">{note}</Text>}

        <Text style={[styles.heading, { color: colors.text }]}>Layers, back to front</Text>
        {design.layers.length === 0 && <Text style={muted}>No layers yet. Add one below.</Text>}
        {design.layers.map((layer, i) => (
          <LayerEditor key={`${version}-${i}-${layer.kind}`} layer={layer} index={i} count={design.layers.length} onChange={(p) => updateLayer(i, p)}
            onMove={(d) => { moveLayer(i, d); bump(); }} onRemove={() => { removeLayer(i); bump(); }} onPickImage={() => choosePicture(i)} />
        ))}
        <View style={styles.row}>
          {KINDS.map((k) => <Button key={k.kind} title={`Add ${k.label.toLowerCase()}`} variant="outline" size="small" onPress={() => addLayer(k.kind)} testID={`canvas-add-${k.kind}`} />)}
        </View>

        <Text style={[styles.heading, { color: colors.text }]}>Tapping anywhere else</Text>
        <TapPicker key={`bg-${version}`} value={design.tap} onChange={(tap) => setDesign({ ...design, tap })} testID="canvas-tap" />

        <Text style={[styles.heading, { color: colors.text }]}>What the widget may read</Text>
        {PERMISSIONS.map((p) => (
          <View key={p.id} style={styles.switchRow}>
            <Text style={[styles.text, { color: colors.text }]}>{p.label}</Text>
            <Switch value={granted.includes(p.id)} onValueChange={(on) => setGranted(p.id, on)} testID={`canvas-allow-${p.id}`} />
          </View>
        ))}

        <SavedDesigns design={design} onUse={(d) => { const issues = setDesign(d); bump(); return issues; }} onNote={setNote} />

        <Text style={[styles.heading, { color: colors.text }]}>Design as JSON</Text>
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
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  heading: { ...TYPOGRAPHY.h3 },
  text: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  json: { ...TYPOGRAPHY.meta, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 200, fontFamily: 'monospace' },
});
