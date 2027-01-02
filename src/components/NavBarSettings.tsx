/** Settings > Appearance: choose which destinations the bottom bar shows, and in what order. */
import React from 'react';
import { Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useAppStore } from '../stores';
import {
  MIN_VISIBLE, canHide, editNavBar, navItem, navLimit, resolveShellNav,
} from '../utils/navBar';
import { useShell } from '../design/useShell';

export const NavBarSettings: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const navBar = useAppStore(s => s.settings?.navBar);
  const updateSettings = useAppStore(s => s.updateSettings);
  // The bar this window shows, so the first change starts from what the person sees.
  const destinations = useShell().destinations;
  const current = resolveShellNav(navBar, destinations);
  const max = navLimit(destinations);
  const { order, visible, labels } = current;
  const full = visible.length >= max;
  return (
    <View testID="navbar-settings">
      <Text style={styles.section}>Bottom bar</Text>
      <Text style={styles.note}>
        Pick up to {max} destinations, at least {MIN_VISIBLE}. Settings always stays, on the bar or inside More. Anything you turn off is still one tap away: Models from Home or Settings, the Atlas tools from Settings. Hold a tab for a shortcut: Home Search, Chats New chat, Workspace New project, Learn Practice call, Models Downloads, Settings Appearance.
      </Text>
      <View style={styles.list}>
        {order.map((id, index) => {
          const item = navItem(id);
          const on = visible.includes(id);
          const canToggle = on ? canHide(id, visible) && visible.length > MIN_VISIBLE : !full;
          return (
            <View key={id} style={[styles.row, index === order.length - 1 && styles.rowLast]} testID={`navbar-row-${id}`}>
              <Icon name={item.icon} size={18} color={on ? colors.primary : colors.textMuted} />
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{item.label}</Text>
                <Text style={styles.rowDesc}>{item.description}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Move ${item.label} earlier`} accessibilityState={{ disabled: index === 0 }} disabled={index === 0} onPress={() => updateSettings({ navBar: editNavBar(navBar, { id, dir: -1 }, { current }) })} style={styles.arrow}>
                <Icon name="chevron-up" size={18} color={index === 0 ? colors.border : colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Move ${item.label} later`} accessibilityState={{ disabled: index === order.length - 1 }} disabled={index === order.length - 1} onPress={() => updateSettings({ navBar: editNavBar(navBar, { id, dir: 1 }, { current }) })} style={styles.arrow}>
                <Icon name="chevron-down" size={18} color={index === order.length - 1 ? colors.border : colors.textSecondary} />
              </TouchableOpacity>
              <Switch testID={`navbar-switch-${id}`} accessibilityLabel={`Show ${item.label} in the bottom bar`} value={on} disabled={!canToggle}
                onValueChange={v => updateSettings({ navBar: editNavBar(navBar, { id, on: v }, { current, max }) })}
                trackColor={{ false: colors.border, true: colors.primary }} />
            </View>
          );
        })}
      </View>
      <View style={styles.labelRow}>
        <Text style={styles.rowTitle}>Show labels under the icons</Text>
        <Switch testID="navbar-labels" accessibilityLabel="Show labels under the icons" value={labels}
          onValueChange={v => updateSettings({ navBar: { ...(navBar ?? {}), labels: v } })}
          trackColor={{ false: colors.border, true: colors.primary }} />
      </View>
      <TouchableOpacity testID="navbar-reset" accessibilityRole="button" onPress={() => updateSettings({ navBar: undefined })} style={styles.reset} accessibilityLabel="Reset navigation bar to default">
        <Text style={styles.resetText}>Reset to the default bar</Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  section: { ...TYPOGRAPHY.h2, color: colors.text, marginTop: SPACING.lg, marginBottom: SPACING.xs },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xs },
  list: { marginTop: SPACING.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.surface },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowLast: { borderBottomWidth: 0 },
  rowText: { flex: 1 },
  rowTitle: { ...TYPOGRAPHY.body, color: colors.text },
  rowDesc: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted },
  arrow: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  labelRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, marginTop: SPACING.md },
  reset: { marginTop: SPACING.md, alignSelf: 'flex-start' as const, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  resetText: { ...TYPOGRAPHY.body, color: colors.primary },
});
