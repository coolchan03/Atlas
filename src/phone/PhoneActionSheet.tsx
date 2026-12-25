/**
 * Secondary actions on a phone: one button opens a bottom sheet with the actions as full-width rows, so a phone screen
 * keeps a single control where a wide window shows a row of them. Rows are touch-target tall and labelled.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { AppSheet } from '../components/AppSheet';
import { SIZES, SPACING, TYPOGRAPHY } from '../design/tokens';
import { FONT_SIZE } from '../constants';

export interface PhoneAction {
  id: string;
  label: string;
  icon: string;
  onPress: () => void;
  /** Shown under the label. */
  hint?: string;
  /** Marks the action as switched on (a mode such as Deep Research). */
  active?: boolean;
}

export const PhoneActionList: React.FC<{ actions: PhoneAction[]; onDone: () => void }> = ({ actions, onDone }) => {
  const { colors } = useTheme();
  return (
    <ScrollView style={styles.list} contentContainerStyle={styles.listContent} nestedScrollEnabled showsVerticalScrollIndicator={false}>
      {actions.map((a) => (
        <Pressable key={a.id} testID={`phone-action-${a.id}`} accessibilityRole="button" accessibilityLabel={a.label} accessibilityHint={a.hint}
          onPress={() => { onDone(); a.onPress(); }}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceHover }]}>
          <Icon name={a.icon} size={SIZES.icon.md} color={a.active ? colors.primary : colors.textSecondary} />
          <View style={styles.text}>
            <Text style={[styles.label, { color: colors.text }]}>{a.label}</Text>
            {a.hint ? <Text style={[styles.hint, { color: colors.textSecondary }]} numberOfLines={2}>{a.hint}</Text> : null}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
};

/** A "more" button and the sheet it opens. */
export const PhoneActionSheet: React.FC<{ actions: PhoneAction[]; title?: string; label?: string; icon?: string; testID?: string; buttonStyle?: object }> = ({
  actions, title = 'More', label = 'More actions', icon = 'more-vertical', testID = 'phone-more-actions', buttonStyle,
}) => {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  if (!actions.length) return null;
  return (
    <>
      <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}
        style={[styles.button, buttonStyle]} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
        <Icon name={icon} size={20} color={colors.textSecondary} />
      </TouchableOpacity>
      <AppSheet visible={open} onClose={() => setOpen(false)} enableDynamicSizing title={title}>
        <PhoneActionList actions={actions} onDone={() => setOpen(false)} />
      </AppSheet>
    </>
  );
};

const styles = StyleSheet.create({
  button: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  list: { flexShrink: 1 },
  listContent: { paddingBottom: SPACING.lg },
  row: { minHeight: SIZES.touchTarget + 8, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  text: { flex: 1 },
  label: { ...TYPOGRAPHY.body, fontSize: FONT_SIZE.subtitle },
  hint: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
});
