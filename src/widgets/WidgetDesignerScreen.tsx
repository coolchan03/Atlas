import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Button } from '../components/Button';
import { DraftTextInput } from '../components/DraftTextInput';
import { ScreenHeader } from '../components/ScreenHeader';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useCustomWidget } from './customStore';
import { CUSTOM_SOURCES } from './customSources';
import { currentPayload, pushCustomWidget, type CustomWidgetPayload } from './customWidget';
import type { Permission } from './design';
import { canvasDesignFromCustom } from './customToCanvas';
import { useCanvasWidget } from './canvas/canvasStore';
import { useCanvasLibrary } from './canvas/canvasLibrary';
import { HUE, ON_COLOR } from '../design/hues';
import { ActionGateNotice, useActionGate } from '../components/ActionGate';
import { currentTarget } from '../platform/featureSupport';

const PERMISSIONS: { id: Permission; label: string }[] = [{ id: 'schedule', label: 'Scheduled tasks' }, { id: 'github', label: 'GitHub' }, { id: 'people', label: 'People' }];
const asAlpha = (hex: string, opacity: number): string => `${hex}${Math.round(Math.min(1, Math.max(0, opacity)) * 255).toString(16).padStart(2, '0')}`;

/** Design the home-screen widget: add text and lists from live sources, order them, pick colors, and allow what they read. */
const isHexColor = (t: string): boolean => /^#[0-9a-f]{6}$/i.test(t);

export const WidgetDesignerScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const homeWidgets = currentTarget() === 'android';
  const { design, granted, setDesign, addElement, updateElement, removeElement, moveElement, setGranted, reset } = useCustomWidget();
  const [preview, setPreview] = useState<CustomWidgetPayload | null>(null);
  const [placed, setPlaced] = useState<boolean | null>(null);
  const [canvasNote, setCanvasNote] = useState<string | null>(null);
  const openInStudio = (): void => {
    const { design: converted } = canvasDesignFromCustom(design);
    useCanvasWidget.getState().setDesign(converted);
    const problem = useCanvasLibrary.getState().save(design.name, converted);
    setCanvasNote(problem ?? 'Copied to the main Widget Studio flow. Open the Widget Studio tab to preview and edit it there.');
  };
  const copyGate = useActionGate({ screen: 'WidgetStudio', action: 'save-widget', onPress: openInStudio });
  const pushGate = useActionGate({ screen: 'WidgetStudio', action: 'publish-home-screen', onPress: () => { pushCustomWidget().then(setPlaced).catch(() => setPlaced(false)); } });
  useEffect(() => {
    // A slower, older calculation must not overwrite a newer one, so each run is dropped when the design changes again.
    let current = true;
    currentPayload().then((p) => { if (current) setPreview(p); }).catch(() => { if (current) setPreview(null); });
    return () => { current = false; };
  }, [design, granted]);
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];

  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Widget designer" onBack={() => navigation.goBack()} />}
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={[styles.meta, { color: colors.textMuted }]} testID="widget-screen-scope">
          {homeWidgets
            ? 'This is how the widget looks. Add it from your home screen: touch and hold, Widgets, Atlantis custom widget.'
            : 'This is how the widget looks.'}
        </Text>
        <View style={[styles.preview, { backgroundColor: asAlpha(design.background.color, design.background.opacity), padding: design.padding }]} testID="widget-preview">
          <Text style={[styles.title, { color: preview?.titleColor ?? ON_COLOR }]}>{preview?.title ?? design.name}</Text>
          {(preview?.lines ?? []).map((line, i) => <Text key={`${i}-${line}`} style={[styles.line, { color: preview?.bodyColor }]}>{line}</Text>)}
        </View>

        <Text style={[styles.heading, { color: colors.text }]}>Elements</Text>
        {design.elements.length === 0 && <Text style={[styles.meta, { color: colors.textMuted }]} testID="widget-empty">No elements. Add one below.</Text>}
        {design.elements.map((el, i) => (
          <View key={`${el.kind}-${i}`} style={styles.item} testID={`widget-element-${i}`}>
            <Text style={[styles.text, { color: colors.text }]}>
              {i + 1}. {el.kind === 'divider' ? 'Divider' : `${el.kind === 'list' ? 'List' : 'Text'}: ${CUSTOM_SOURCES.find((s) => s.id === ('source' in el ? el.source : ''))?.label ?? ('text' in el && el.text ? el.text : 'fixed text')}`}
            </Text>
            {el.kind === 'text' && !el.source && <DraftTextInput value={el.text ?? ''} onChange={(t) => updateElement(i, { text: t })} placeholder="Text to show" placeholderTextColor={colors.textMuted} style={field} testID={`widget-text-${i}`} />}
            <DraftTextInput value={el.color} onChange={(t) => updateElement(i, { color: t })} accepts={isHexColor} autoCapitalize="characters" placeholder="#RRGGBB" placeholderTextColor={colors.textMuted} style={field} testID={`widget-color-${i}`} />
            <View style={styles.row}>
              <Button title="Up" variant="outline" disabled={i === 0} onPress={() => moveElement(i, -1)} testID={`widget-up-${i}`} />
              <Button title="Down" variant="outline" disabled={i === design.elements.length - 1} onPress={() => moveElement(i, 1)} testID={`widget-down-${i}`} />
              <Button title="Remove" variant="outline" onPress={() => removeElement(i)} testID={`widget-remove-${i}`} />
            </View>
          </View>
        ))}
        <Text style={[styles.meta, { color: colors.textMuted }]}>Add an element:</Text>
        {CUSTOM_SOURCES.map((s) => (
          <View key={s.id} style={styles.row}>
            <Button title={`Text: ${s.label}`} variant="outline" onPress={() => addElement({ kind: 'text', source: s.id, size: 'body', color: ON_COLOR, align: 'start' })} testID={`widget-add-text-${s.id}`} />
            <Button title={`List: ${s.label}`} variant="outline" onPress={() => addElement({ kind: 'list', source: s.id, max: 4, color: HUE.emerald200 })} testID={`widget-add-list-${s.id}`} />
          </View>
        ))}
        <Button title="Add: your own text" variant="outline" onPress={() => addElement({ kind: 'text', text: 'Your text', size: 'body', color: ON_COLOR, align: 'start' })} testID="widget-add-fixed" />
        <Button title="Add: divider" variant="outline" onPress={() => addElement({ kind: 'divider', color: ON_COLOR })} testID="widget-add-divider" />

        <Text style={[styles.heading, { color: colors.text }]}>Look</Text>
        <DraftTextInput value={design.name} onChange={(t) => setDesign({ name: t })} placeholder="Widget name" placeholderTextColor={colors.textMuted} style={field} testID="widget-name" />
        <DraftTextInput value={design.background.color} onChange={(t) => setDesign({ background: { ...design.background, color: t } })} accepts={isHexColor} autoCapitalize="characters" placeholder="Background #RRGGBB" placeholderTextColor={colors.textMuted} style={field} testID="widget-background" />
        <View style={styles.row}>
          <Button title="More see-through" variant="outline" onPress={() => setDesign({ background: { ...design.background, opacity: design.background.opacity - 0.1 } })} testID="widget-opacity-down" />
          <Button title="Less see-through" variant="outline" onPress={() => setDesign({ background: { ...design.background, opacity: design.background.opacity + 0.1 } })} testID="widget-opacity-up" />
        </View>
        <View style={styles.row}>
          <Button title="Less padding" variant="outline" onPress={() => setDesign({ padding: design.padding - 2 })} testID="widget-padding-down" />
          <Button title="More padding" variant="outline" onPress={() => setDesign({ padding: design.padding + 2 })} testID="widget-padding-up" />
        </View>

        <Text style={[styles.heading, { color: colors.text }]}>What the widget may read</Text>
        {PERMISSIONS.map((p) => (
          <Button key={p.id} title={`${granted.includes(p.id) ? 'Allowed' : 'Not allowed'}: ${p.label}`} variant={granted.includes(p.id) ? 'primary' : 'outline'} onPress={() => setGranted(p.id, !granted.includes(p.id))} testID={`widget-permission-${p.id}`} />
        ))}
        <Button title="Copy to the full widget editor" variant="outline" onPress={copyGate.onPress} testID="widget-to-canvas" />
        <ActionGateNotice message={copyGate.notice} testID="widget-copy-gate" />
        {canvasNote && <Text style={[styles.meta, { color: colors.textMuted }]} testID="widget-to-canvas-note">{canvasNote}</Text>}
        {homeWidgets && <Button title="Send to the home-screen widget now" onPress={pushGate.onPress} testID="widget-push" />}
        {homeWidgets && <ActionGateNotice message={pushGate.notice} testID="widget-push-gate" />}
        {placed === true && <Text style={[styles.meta, { color: colors.textMuted }]} testID="widget-pushed">Sent. If the widget is on your home screen it redraws now.</Text>}
        {placed === false && <Text style={[styles.meta, { color: colors.textMuted }]} testID="widget-not-pushed">This phone did not take the widget. The preview above is still your design.</Text>}
        <Button title="Start over" variant="outline" onPress={reset} testID="widget-reset" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.md, gap: SPACING.sm },
  preview: { borderRadius: 12, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  line: { ...TYPOGRAPHY.bodySmall },
  heading: { ...TYPOGRAPHY.h3, marginTop: SPACING.sm },
  item: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.metaSmall },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
});
