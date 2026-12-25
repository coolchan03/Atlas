/** One entry in the Tools library: what it is, what kind of thing it is, whether it works here, and its quick actions. */
import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { KIND_LABELS, isUsable, type LibraryItem } from './catalog';

interface Props {
  item: LibraryItem;
  favorite: boolean;
  /** True in the Hidden tools fold, where the eye button shows the tool again. */
  hidden?: boolean;
  onOpen: () => void;
  onFavorite: () => void;
  onHide: () => void;
}

export const ToolRow: React.FC<Props> = ({ item, favorite, hidden = false, onOpen, onFavorite, onHide }) => {
  const { colors, shape } = useTheme();
  const usable = isUsable(item);
  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]}>
      <Pressable testID={`tools-item-${item.id}`} accessibilityRole="button" accessibilityLabel={`${item.title}, ${KIND_LABELS[item.kind]}`}
        accessibilityHint={item.unavailable ?? item.description} onPress={onOpen} style={styles.main}>
        <Icon name={item.icon} size={SIZES.icon.md} color={item.unavailable ? colors.textMuted : colors.primary} />
        <View style={styles.text}>
          <View style={styles.titleLine}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{item.title}</Text>
            <Text style={[styles.badge, { color: colors.textSecondary, borderColor: colors.border, borderRadius: radius('pill', shape.radius) }]}>{KIND_LABELS[item.kind]}</Text>
          </View>
          <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>{item.description}</Text>
          {item.unavailable ? <Text style={[styles.desc, { color: colors.textMuted }]}>{item.unavailable}</Text> : null}
        </View>
      </Pressable>
      {usable && (
        <View style={styles.actions}>
          <TouchableOpacity testID={`tools-fav-${item.id}`} accessibilityRole="button" accessibilityState={{ selected: favorite }}
            accessibilityLabel={favorite ? `Remove ${item.title} from favorites` : `Add ${item.title} to favorites`} onPress={onFavorite} style={styles.action}>
            <Icon name="star" size={SIZES.icon.sm} color={favorite ? colors.primary : colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity testID={`tools-hide-${item.id}`} accessibilityRole="button" accessibilityState={{ selected: hidden }}
            accessibilityLabel={hidden ? `Show ${item.title}` : `Hide ${item.title}`} accessibilityHint={hidden ? 'Shows the tool in the list again' : 'Moves the tool into Hidden tools'} onPress={onHide} style={styles.action}>
            <Icon name={hidden ? 'eye' : 'eye-off'} size={SIZES.icon.sm} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, flex: 1 },
  main: { flexDirection: 'row', alignItems: 'center', flex: 1, padding: SPACING.md, gap: SPACING.md, minHeight: SIZES.touchTarget },
  text: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  title: { ...TYPOGRAPHY.label, flexShrink: 1 },
  badge: { ...TYPOGRAPHY.meta, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: SPACING.xs },
  desc: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row', paddingRight: SPACING.xs },
  action: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
});
