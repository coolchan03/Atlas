/**
 * Making a home-screen widget, in four steps. 1: say what it should show, or start from a starter or saved design. 2: see it as the
 * phone will draw it, and tap a part to change its words, color or size. 3: the few changes most people want (background,
 * corners, words, what a tap does, saving it). 4: put it on the home screen. Layers, formulas, values, what it may read, saved
 * designs and the JSON are all still here, folded under Advanced.
 */
import React, { useContext, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavigationRouteContext, useNavigation } from '@react-navigation/native';
import { canvasStart, type CanvasStart } from './canvasStart';
import { Button } from '../../components/Button';
import { Fold } from '../../components/Fold';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { useCanvasWidget } from './canvasStore';
import { resolveCanvas, type CanvasRender } from './resolveCanvas';
import { CanvasStage } from './CanvasStageView';
import type { LayerActions } from './LayerEditor';
import { PlacedWidgets } from './PlacedWidgets';
import { useCanvasLibrary } from './canvasLibrary';
import { openNotificationAccess } from './canvasSync';
import { DescribeWidget } from './DescribeWidget';
import { StarterPicker } from './StarterPicker';
import { SavedLayouts } from './SavedLayouts';
import { QuickSettings } from './QuickSettings';
import { PickedPart } from './PickedPart';
import { CanvasAdvanced, PERMISSIONS } from './CanvasAdvanced';
import { designNeeds } from './canvasQuick';
import type { CanvasDesign } from './canvasDesign';
import type { FormulaContext } from './values';
import { currentTarget } from '../../platform/featureSupport';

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

/** What the design reads that the person has not allowed yet, each with a button to allow it. */
const Needs: React.FC<{ design: CanvasDesign; onNote: (note: string) => void }> = ({ design, onNote }) => {
  const { colors } = useTheme();
  const { granted, setGranted } = useCanvasWidget();
  const needs = designNeeds(design);
  const missing = PERMISSIONS.filter((p) => needs.permissions.includes(p.id) && !granted.includes(p.id));
  if (!missing.length && !needs.notifications) return null;
  return (
    <View style={styles.section} testID="canvas-needs">
      {!!missing.length && <Text style={[styles.meta, { color: colors.text }]}>This widget needs your OK to read: {missing.map((p) => p.label.toLowerCase()).join(', ')}.</Text>}
      <View style={styles.row}>
        {missing.map((p) => <Button key={p.id} title={`Allow ${p.label.toLowerCase()}`} size="small" onPress={() => setGranted(p.id, true)} testID={`canvas-need-${p.id}`} />)}
        {needs.notifications && (
          <Button title="Allow music and notifications" size="small" variant="outline" testID="canvas-need-notifications"
            onPress={() => { openNotificationAccess().then((ok) => { if (!ok) onNote('This device has no page for that.'); }).catch(() => undefined); }} />
        )}
      </View>
    </View>
  );
};

export const CanvasDesignerScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { design, granted, past, future, setDesign, updateLayer, addLayer, removeLayer, moveLayer, duplicateLayer, undo, redo } = useCanvasWidget();
  const saved = useCanvasLibrary((s) => s.saved);
  const homeWidgets = currentTarget() === 'android';
  const [selected, setSelected] = useState<number | null>(null);
  const [drawn, setDrawn] = useState<{ render: CanvasRender; ctx: FormulaContext } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Bumped when layers move, go or are replaced, so typed fields start again from what is now in their place.
  const [version, setVersion] = useState(0);
  const bump = (): void => setVersion((v) => v + 1);
  useEffect(() => {
    let current = true;
    resolveCanvas(design, new Set(granted)).then((r) => { if (current) setDrawn(r); }).catch(() => { if (current) setDrawn(null); });
    return () => { current = false; };
  }, [design, granted]);

  const replace = (d: CanvasDesign): string[] => { const issues = setDesign(d); setSelected(null); bump(); return issues; };
  const start = (useContext(NavigationRouteContext)?.params as { start?: CanvasStart } | undefined)?.start;
  useEffect(() => { // opened from the Tools library on a starter or a saved design
    const picked = start ? canvasStart(start, useCanvasLibrary.getState().saved) : null;
    if (picked) { replace(picked.design); setNote(`Started from ${picked.name}. Undo goes back.`); }
    // Used once: a later remount (a tab switch, a fold) keeps the edits made since instead of starting over.
    if (start) (navigation as unknown as { setParams?: (p: object) => void }).setParams?.({ start: undefined });
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps
  const actions: LayerActions = {
    change: (at, p) => updateLayer(at, p),
    move: (at, d) => { moveLayer(at, d); bump(); },
    remove: (at) => { removeLayer(at); setSelected(null); bump(); },
    duplicate: (at) => { duplicateLayer(at); bump(); },
    add: (kind, into) => { addLayer(kind, into); bump(); },
    pickImage: (at) => { pickPicture().then((path) => { if (path) updateLayer(at, { path }); }).catch((e) => setNote(e instanceof Error ? e.message : String(e))); },
  };
  const history = (step: () => void): void => { step(); setSelected(null); bump(); };
  const choices = [{ id: design.id, name: `${design.name} (editing)` }, ...saved.filter((x) => x.design.id !== design.id).map((x) => ({ id: x.design.id, name: x.name }))];
  const muted = [styles.meta, { color: colors.textMuted }];
  const step = [styles.step, { color: colors.text }];
  const picked = selected !== null ? design.layers[selected] : undefined;

  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Make a widget" onBack={() => navigation.goBack()} />}
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={step}>1. Say what you want</Text>
        <DescribeWidget design={design} onNote={setNote} onDesign={replace}
          onSave={(name, d) => useCanvasLibrary.getState().save(name, d)} />
        <Text style={muted}>Or start from one of these:</Text>
        <StarterPicker onUse={(d, name) => {
          const issues = replace(d);
          setNote(issues.length ? `Started from ${name}, with changes: ${issues.join('; ')}` : `Started from ${name}. Undo goes back.`);
        }} />

        <Text style={step}>2. See it</Text>
        {drawn && (
          <CanvasStage design={design} render={drawn.render} ctx={drawn.ctx} width={Math.min(width - SPACING.lg * 2, 480)} selected={selected}
            onSelect={setSelected} onChange={(i, p) => { updateLayer(i, p); bump(); }} onNote={setNote} />
        )}
        <Text style={muted}>Tap a part to change it. Drag it to move it, pinch to resize it.</Text>
        <View style={styles.row}>
          <Button title="Undo" variant="outline" size="small" disabled={!past.length} onPress={() => history(undo)} testID="canvas-undo" />
          <Button title="Redo" variant="outline" size="small" disabled={!future.length} onPress={() => history(redo)} testID="canvas-redo" />
        </View>
        {note && <Text style={muted} testID="canvas-note">{note}</Text>}
        {!!drawn?.render.errors.length && (
          <View testID="canvas-errors">{drawn.render.errors.map((e) => <Text key={e} style={[styles.meta, { color: colors.error }]}>{e}</Text>)}</View>
        )}
        <Needs design={design} onNote={setNote} />
        {picked && selected !== null && <PickedPart key={`${version}-${selected}`} layer={picked} index={selected} actions={actions} onDone={() => setSelected(null)} />}

        <Text style={step}>3. Quick changes</Text>
        <QuickSettings design={design} version={version} onNote={setNote} onChange={(d) => { setDesign(d); bump(); }} />

        <Text style={step}>Your saved widgets</Text>
        <SavedLayouts granted={granted} onNote={setNote} onEdit={(name, d) => {
          const issues = replace(d);
          setNote(issues.length ? `Editing ${name}, with changes: ${issues.join('; ')}` : `Editing ${name}. Undo goes back.`);
        }} />

        <Text style={step}>{homeWidgets ? '4. Put it on your home screen' : '4. Use it inside the app'}</Text>
        {homeWidgets ? (
          <>
            <Text style={muted}>Touch and hold your home screen, then Widgets, Atlantis canvas. Each one can show a different saved widget: pick it here.</Text>
            <PlacedWidgets designs={choices} onNote={setNote} />
          </>
        ) : (
          <Text style={muted} testID="canvas-in-app-note">Home-screen placement needs Android. On this build your saved widgets work inside the app; the design, preview and saved list above stay the same.</Text>
        )}

        <Fold title="Advanced: layers, formulas, values and data" testID="canvas-fold-more">
          <CanvasAdvanced selected={selected} version={version} bump={bump} actions={actions} onNote={setNote} />
        </Fold>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  step: { ...TYPOGRAPHY.h2, fontWeight: '400' },
  section: { gap: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
