/**
 * MODEL-05 · "Waiting for browser download" rows. A pending row is created when the person opens
 * a download in the browser and stays across restarts until a validated import succeeds or the
 * person removes it. It is never shown as a success.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { sourceFromPending } from '../../models/browserDownload';
import { usePendingBrowserImports } from '../../models/pendingBrowserImports';
import { ModelSourcePanel } from './ModelSourcePanel';

export const PendingBrowserImports: React.FC<{ testID?: string; onImported?: (message: string) => void }> = ({
  testID = 'pending-browser-imports', onImported,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const items = usePendingBrowserImports((state) => state.items);
  const remove = usePendingBrowserImports((state) => state.remove);
  if (items.length === 0) return null;
  return (
    <View testID={testID} style={styles.wrap}>
      {items.map((pending) => (
        <View key={pending.key} testID={`pending-browser-import-${pending.key}`} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={styles.head}>
            <Icon name="clock" size={15} color={colors.warning} />
            <Text style={[styles.title, { color: colors.text }]}>Waiting for browser download</Text>
            <TouchableOpacity
              testID={`pending-browser-import-remove-${pending.key}`}
              accessibilityRole="button"
              accessibilityLabel={`Remove waiting import for ${pending.fileName}`}
              onPress={() => remove(pending.key)}
              style={styles.remove}
            >
              <Icon name="x" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            The browser download is not confirmed yet. Download the file, then import it here.
          </Text>
          <ModelSourcePanel
            source={sourceFromPending(pending)}
            testID={`pending-source-${pending.key}`}
            compact
            onImported={(message) => { remove(pending.key); onImported?.(message); }}
          />
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  wrap: { gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: SPACING.sm, gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.bodySmall, color: colors.text, flex: 1 },
  remove: { width: 48, height: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  note: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});
