/**
 * The canvas widgets on the home screen, and which design each shows. Any saved design (or the one being edited) can go on any
 * of them, and a new one can be placed straight from here where the home screen allows it.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { placedCanvasWidgets, placeOnHomeScreen, pushCanvasWidget, showOnWidget, type PlacedCanvas } from './canvasSync';

interface Props {
  /** Designs to choose from: the one being edited first, then the saved ones. */
  designs: Array<{ id: string; name: string }>;
  onNote: (note: string) => void;
}

export const PlacedWidgets: React.FC<Props> = ({ designs, onNote }) => {
  const { colors } = useTheme();
  const [placed, setPlaced] = useState<PlacedCanvas[]>([]);
  const [choosing, setChoosing] = useState<number | null>(null);
  const muted = [styles.meta, { color: colors.textMuted }];
  const load = useCallback(() => { placedCanvasWidgets().then(setPlaced).catch(() => setPlaced([])); }, []);
  useEffect(load, [load]);

  const place = (): void => {
    const current = designs[0];
    if (!current) return;
    placeOnHomeScreen(current.id).then((ok) => onNote(ok
      ? `Your home screen will ask where to put ${current.name}.`
      : 'This home screen cannot place widgets from an app. Touch and hold the home screen, then Widgets, Atlantis canvas.')).catch(() => undefined);
  };
  const show = (widget: number, design: { id: string; name: string }): void => {
    pushCanvasWidget()
      .then(() => showOnWidget(widget, design.id))
      .then((ok) => { onNote(ok ? `That widget now shows ${design.name}.` : 'The widget could not be changed.'); setChoosing(null); load(); })
      .catch(() => undefined);
  };

  return (
    <View style={styles.box} testID="canvas-placed">
      {placed.length === 0 ? <Text style={muted}>No canvas widgets on your home screen yet.</Text> : placed.map((p, i) => (
        <View key={p.widget} style={styles.item}>
          <View style={styles.row}>
            <Text style={[styles.text, { color: colors.text }]} numberOfLines={1}>Widget {i + 1}: {p.name || 'the newest design'}</Text>
            <Button title="Change" size="small" variant="outline" onPress={() => setChoosing(choosing === p.widget ? null : p.widget)} testID={`canvas-placed-change-${i}`} />
          </View>
          {choosing === p.widget && (
            <View style={styles.row}>
              {designs.map((d) => <Button key={d.id} title={d.name} size="small" variant="outline" onPress={() => show(p.widget, d)} testID={`canvas-placed-pick-${d.id}`} />)}
            </View>
          )}
        </View>
      ))}
      <View style={styles.row}>
        <Button title="Place this design on the home screen" size="small" onPress={place} testID="canvas-place" />
        <Button title="Check again" size="small" variant="outline" onPress={load} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  item: { gap: SPACING.xs },
  text: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.xs },
});
