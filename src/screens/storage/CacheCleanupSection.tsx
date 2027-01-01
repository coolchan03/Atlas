import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Card } from '../../components';
import { useTheme } from '../../theme';
import { formatBytes } from '../../utils/formatBytes';
import { clearCaches, scanCaches, type CacheItem } from '../../services/cacheCleanup';
import { FONT_SIZE, SPACING } from '../../constants';
import { SIZES } from '../../design/tokens';

/** Caches Atlas rebuilds itself, with exact sizes. Only proven-disposable ones are ticked; models, documents, chats and backups are never listed. */
export const CacheCleanupSection: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const { colors } = useTheme();
  const [items, setItems] = useState<CacheItem[] | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const scan = useCallback(async () => {
    try {
      const found = await scanCaches();
      setItems(found); setPicked(Object.fromEntries(found.map((i) => [i.id, i.safeByDefault]))); setError('');
    } catch {
      setItems([]); setError('Could not check temporary files. Try again.');
    }
  }, []);
  useEffect(() => { void scan(); }, [scan]);
  const chosen = (items ?? []).filter((i) => picked[i.id]);
  const total = chosen.reduce((n, i) => n + i.bytes, 0);
  const run = () => Alert.alert(`Free ${formatBytes(total)}?`, `${chosen.map((i) => String(i.label).concat(' (', String(formatBytes(i.bytes)), '): ', String(i.rebuild))).join('\n')}\n\nYour models, documents, chats and backups are not touched. This cannot be undone, but all of it is rebuilt when needed.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Free space', onPress: async () => {
      try {
        const freed = await clearCaches(chosen); setMessage(`Freed ${formatBytes(freed)}.`); await scan(); onChanged?.();
      } catch (e) {
        setMessage(`Could not free space: ${e instanceof Error ? e.message : String(e)}`);
      }
    } },
  ]);
  if (!items || (items.length === 0 && !error)) return null;
  return (
    <Card style={styles.card} testID="cache-cleanup">
      <Text style={[styles.title, { color: colors.text }]}>Free up space</Text>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>Temporary files Atlantis makes again when it needs them.</Text>
      {!!error && (
        <>
          <Text style={[styles.small, { color: colors.textSecondary }]} testID="cache-error">{error}</Text>
          <TouchableOpacity onPress={() => { void scan(); }} accessibilityRole="button" accessibilityLabel="Try checking temporary files again" style={styles.free}>
            <Text style={{ color: colors.primary }}>Try again</Text>
          </TouchableOpacity>
        </>
      )}
      {items.map((i) => (
        <TouchableOpacity key={i.id} onPress={() => setPicked((p) => ({ ...p, [i.id]: !p[i.id] }))} accessibilityRole="checkbox" accessibilityLabel={`${i.label}, ${formatBytes(i.bytes)}`} accessibilityState={{ checked: !!picked[i.id] }} testID={`cache-${i.id}`}
          style={styles.row}>
          <Icon name={picked[i.id] ? 'check-square' : 'square'} size={18} color={colors.primary} />
          <View style={styles.grow}>
            <Text style={{ color: colors.text }}>{i.label}: {formatBytes(i.bytes)}</Text>
            <Text style={[styles.small, { color: colors.textMuted }]}>{i.note ?? i.rebuild}</Text>
          </View>
        </TouchableOpacity>
      ))}
      {items.length > 0 && (
        <TouchableOpacity onPress={run} disabled={!chosen.length} accessibilityRole="button" accessibilityLabel={chosen.length ? `Free ${formatBytes(total)}` : 'Nothing selected'} accessibilityState={{ disabled: !chosen.length }} testID="cache-free" style={styles.free}>
          <Text style={{ color: chosen.length ? colors.primary : colors.textMuted }}>{chosen.length ? `Free ${formatBytes(total)}` : 'Nothing selected'}</Text>
        </TouchableOpacity>
      )}
      {!!message && <Text style={{ color: colors.textSecondary }} testID="cache-message">{message}</Text>}
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginHorizontal: SPACING.lg, marginBottom: SPACING.md },
  title: { fontSize: FONT_SIZE.subtitle },
  intro: { marginTop: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + SPACING.xxs, paddingVertical: SPACING.sm + SPACING.xxs, minHeight: SIZES.touchTarget },
  grow: { flex: 1 },
  small: { fontSize: FONT_SIZE.small },
  free: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
});
