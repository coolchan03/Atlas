import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { Card } from '../../components';
import { TYPOGRAPHY, SPACING } from '../../constants';
import { loadStorageGroups, type StorageGroup, type StorageItem } from '../../storage/storageGroups';
import { whatToTry } from '../../utils/whatToTry';

const size = (bytes: number): string => {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} B`;
};

/** Everything Atlas keeps on this phone, grouped, each with its size and a Delete button that says what it will break. */
export const StorageItemsSection: React.FC<{ refreshToken?: number }> = ({ refreshToken = 0 }) => {
  const { colors } = useTheme();
  const [groups, setGroups] = useState<StorageGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    loadStorageGroups()
      .then((next) => { setGroups(next); setFailed(false); })
      .catch(() => { setGroups([]); setFailed(true); });
  }, []);
  // The token lets the screen ask this list to reload after Free up space removed something.
  useEffect(refresh, [refresh, refreshToken]);

  const confirmDelete = (item: StorageItem) => Alert.alert(`Delete ${item.name}?`, item.warning ?? 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { item.remove().then(refresh).catch((e) => Alert.alert('Could not delete', whatToTry(e))); } },
  ]);

  if (groups === null) return null;
  if (failed) {
    return (
      <Card>
        <Text style={[styles.empty, { color: colors.textSecondary }]} testID="storage-items-error">Could not read storage items.</Text>
        <TouchableOpacity style={styles.retry} accessibilityRole="button" accessibilityLabel="Try reading storage items again" testID="storage-items-retry" onPress={refresh}>
          <Text style={{ color: colors.primary }}>Try again</Text>
        </TouchableOpacity>
      </Card>
    );
  }
  if (!groups.length) return <Card><Text style={[styles.empty, { color: colors.textSecondary }]}>Nothing downloaded or recorded yet.</Text></Card>;
  const total = groups.reduce((sum, g) => sum + g.items.reduce((s, i) => s + i.bytes, 0), 0);
  return (
    <>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="storage-total">Atlantis keeps {size(total)} in the lists below.</Text>
      {groups.map((group) => (
        <Card key={group.id} style={styles.card} testID={`storage-group-${group.id}`}>
          <Text style={[styles.title, { color: colors.text }]}>{group.title} ({size(group.items.reduce((s, i) => s + i.bytes, 0))})</Text>
          {group.items.map((item) => (
            <View key={item.id} style={styles.row}>
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{size(item.bytes)}{item.detail ? ` · ${item.detail}` : ''}</Text>
              </View>
              <TouchableOpacity style={styles.deleteButton} onPress={() => confirmDelete(item)} accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`} testID={`storage-delete-${item.id}`} hitSlop={8}>
                <Icon name="trash-2" size={18} color={colors.error} />
              </TouchableOpacity>
            </View>
          ))}
        </Card>
      ))}
    </>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: SPACING.md },
  title: { ...TYPOGRAPHY.h3, marginBottom: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.sm, gap: SPACING.md },
  info: { flex: 1 },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  empty: { ...TYPOGRAPHY.body },
  deleteButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  retry: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
});
