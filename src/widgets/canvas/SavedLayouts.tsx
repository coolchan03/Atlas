/**
 * Saved widget layouts shown in the main studio flow (S2-06): a small live preview of each saved layout with Edit and
 * Delete. Editing puts the layout back in the designer with Undo, so a widget made by the AI or by hand is easy to
 * find, preview and change again. Sharing and pasting live under Advanced.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { CanvasPreview } from './CanvasPreview';
import { resolveCanvas, type CanvasRender } from './resolveCanvas';
import { useCanvasLibrary, type SavedCanvas } from './canvasLibrary';
import type { CanvasPermission } from './canvasSources';
import type { FormulaContext } from './values';
import type { CanvasDesign } from './canvasDesign';

interface Props {
  granted: CanvasPermission[];
  onEdit: (name: string, design: CanvasDesign) => void;
  onNote: (note: string) => void;
}

const SavedCard: React.FC<{ item: SavedCanvas; granted: CanvasPermission[]; onEdit: () => void; onRemove: () => void }> = ({ item, granted, onEdit, onRemove }) => {
  const { colors } = useTheme();
  const [drawn, setDrawn] = useState<{ render: CanvasRender; ctx: FormulaContext } | null>(null);
  useEffect(() => {
    let live = true;
    resolveCanvas(item.design, new Set(granted))
      .then((r) => { if (live) setDrawn(r); })
      .catch(() => { if (live) setDrawn(null); });
    return () => { live = false; };
  }, [item.design, granted]);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`canvas-saved-${item.name}`}>
      <View style={styles.thumb} testID={`canvas-saved-preview-${item.name}`}>
        {drawn
          ? <CanvasPreview render={drawn.render} ctx={drawn.ctx} width={168} testID={`canvas-saved-preview-svg-${item.name}`} />
          : <Text style={[styles.meta, { color: colors.textMuted }]}>Preview is loading.</Text>}
      </View>
      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
      <View style={styles.row}>
        <Button title="Edit" size="small" onPress={onEdit} testID={`canvas-saved-edit-${item.name}`} />
        <Button title="Delete" size="small" variant="outline" onPress={onRemove} testID={`canvas-saved-delete-${item.name}`} />
      </View>
    </View>
  );
};

export const SavedLayouts: React.FC<Props> = ({ granted, onEdit, onNote }) => {
  const { colors } = useTheme();
  const saved = useCanvasLibrary((s) => s.saved);
  const remove = useCanvasLibrary((s) => s.remove);
  if (!saved.length) {
    return <Text style={[styles.meta, { color: colors.textMuted }]} testID="canvas-saved-empty">No saved layouts yet. Save one in step 3 and it shows here with a preview you can edit again.</Text>;
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} testID="canvas-saved-list">
      {saved.map((item) => (
        <SavedCard key={item.name} item={item} granted={granted}
          onEdit={() => onEdit(item.name, item.design)}
          onRemove={() => { remove(item.name); onNote(`Deleted ${item.name} from your saved widgets.`); }} />
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  card: { width: 188, borderWidth: 1, borderRadius: 12, padding: SPACING.sm, gap: SPACING.xs },
  thumb: { alignItems: 'center', justifyContent: 'center', minHeight: 84, overflow: 'hidden' },
  name: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
});
