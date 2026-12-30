/** Windows Quick Ask settings: optional global shortcut and window size rules. */
import React, { useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useDesktopSettings } from '../windowsHost/desktopSettings';
import { configureDesktopQuickAsk, desktopQuickAskAvailable } from '../windowsHost/host';
import { normalizeQuickAskSettings } from './quickAskPolicy';

export const QuickAskSettingsCard: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const quickAsk = useDesktopSettings((s) => s.quickAsk);
  const setQuickAsk = useDesktopSettings((s) => s.setQuickAsk);
  const [message, setMessage] = useState('');
  const apply = async (patch: Partial<typeof quickAsk>) => {
    const next = normalizeQuickAskSettings({ ...quickAsk, ...patch });
    setQuickAsk(next);
    if (!desktopQuickAskAvailable()) { setMessage('Quick Ask works in the Windows app.'); return; }
    try {
      const result = await configureDesktopQuickAsk(next);
      setMessage(result.ok ? (next.enabled ? `Shortcut ready: ${next.shortcut}` : 'Quick Ask shortcut is off.') : (result.error || 'Could not use that shortcut.'));
    } catch (e) {
      setMessage(String((e as Error)?.message || e));
    }
  };
  return (
    <View style={styles.box} testID="quick-ask-settings">
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={styles.title}>Quick Ask shortcut</Text>
          <Text style={styles.hint}>Open a small always-on-top Quick Ask window from any app. It keeps your draft when you press Esc or close it.</Text>
        </View>
        <Switch accessibilityLabel="Quick Ask shortcut" value={quickAsk.enabled} onValueChange={(enabled) => { void apply({ enabled }); }} testID="quick-ask-enabled"
          trackColor={{ false: colors.border, true: colors.primary }} thumbColor={quickAsk.enabled ? colors.primary : colors.textMuted} />
      </View>
      <Text style={styles.label}>Shortcut</Text>
      <TextInput value={quickAsk.shortcut} onChangeText={(shortcut) => setQuickAsk(normalizeQuickAskSettings({ ...quickAsk, shortcut }))}
        onEndEditing={() => { void apply({}); }} autoCapitalize="none" autoCorrect={false}
        placeholder="CommandOrControl+Shift+Space" placeholderTextColor={colors.textMuted}
        style={styles.input} testID="quick-ask-shortcut" accessibilityLabel="Quick Ask shortcut" />
      <Text style={styles.hint}>Window: {quickAsk.width} × {quickAsk.height}. It can be resized within the compact limits.</Text>
      {!!message && <Text style={styles.hint} testID="quick-ask-message">{message}</Text>}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md, marginTop: SPACING.sm, gap: SPACING.xs, backgroundColor: colors.surface },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  title: { ...TYPOGRAPHY.body, color: colors.text },
  label: { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.xs },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  input: { ...TYPOGRAPHY.bodySmall, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingHorizontal: SPACING.sm, minHeight: 40 },
});
