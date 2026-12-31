import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';
import { useWideLayout } from '../hooks/useWideLayout';
import { useGameSheets } from './sheetStore';
import { SheetEditor } from './SheetEditor';
import { DiceTray } from './DiceTray';

/**
 * The game master's table: every game's character sheet, editable by hand, beside a dice tray. The chat's game master changes the
 * same sheets with its game_sheet tool, so what is set here is what the story uses.
 */
export const GameSheetsScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(1100);
  const sheets = useGameSheets((s) => s.sheets);
  const { ensure, put, remove } = useGameSheets.getState();
  const [picked, setPicked] = useState<string | null>(null);
  const [newGame, setNewGame] = useState('');
  const sheet = sheets.find((s) => s.game === picked) ?? sheets[0];

  const create = () => {
    const made = ensure(newGame.trim());
    if (made) { setPicked(made.game); setNewGame(''); } else Alert.alert('Not added', newGame.trim() ? 'There are too many saved games. Remove one first.' : 'Name the game first.');
  };
  const confirmRemove = (game: string) => Alert.alert('Remove this sheet?', game, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => { remove(game); setPicked(null); } },
  ]);

  const sheets_ = (
    <View style={styles.col}>
      <View style={styles.tabs}>
        {sheets.map((s) => (
          <TouchableOpacity key={s.game} accessibilityRole="tab" accessibilityState={{ selected: s === sheet }} onPress={() => setPicked(s.game)} style={[styles.tab, { borderColor: s === sheet ? colors.primary : colors.border }]}>
            <Text style={{ color: s === sheet ? colors.primary : colors.text }} numberOfLines={1}>{s.game}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.newRow}>
        <TextInput value={newGame} onChangeText={setNewGame} onSubmitEditing={create} placeholder="New game name" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} accessibilityLabel="New game name" testID="new-game-name" />
        <TouchableOpacity accessibilityRole="button" onPress={create} testID="new-game-add"><Text style={[styles.link, { color: colors.primary }]}>Add</Text></TouchableOpacity>
      </View>
      {sheet ? (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={styles.cardHead}>
            <Text style={[styles.title, { color: colors.text }]}>{sheet.game}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => confirmRemove(sheet.game)}><Text style={{ color: colors.error }}>Remove sheet</Text></TouchableOpacity>
          </View>
          <SheetEditor sheet={sheet} onChange={put} />
        </View>
      ) : (
        <EmptyState icon="shield" title="No game sheets yet" body="Start a game in a chat, or add one here. The game master keeps hit points, items and allies on the sheet." testID="sheets-empty" />
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Game sheets" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, wide.column]} testID="game-sheets-screen">
        <View style={wide.isWide ? styles.split : styles.stack}>
          {sheets_}
          <View style={wide.isWide ? styles.side : undefined}><DiceTray /></View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg },
  split: { flexDirection: 'row', gap: SPACING.lg, alignItems: 'flex-start' },
  stack: { gap: SPACING.lg },
  col: { flex: 1, gap: SPACING.md },
  side: { width: 340 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tab: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, maxWidth: 200 },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  input: { flex: 1, borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  link: { ...TYPOGRAPHY.body },
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.md },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...TYPOGRAPHY.h3 },
});
