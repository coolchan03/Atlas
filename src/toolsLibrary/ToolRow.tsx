/** One entry in the Tools library: what it is, what kind of thing it is, whether it works here, and its quick actions. */
import React from 'react';
import { Linking, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { isToolKeyReady, toolKeyRequirement, useToolKeyState } from '../services/tools/toolCredentials';
import { KIND_LABELS, isUsable, type LibraryItem } from './catalog';

interface Props {
  item: LibraryItem;
  favorite: boolean;
  /** True in the Hidden tools fold, where the eye button shows the tool again. */
  hidden?: boolean;
  onOpen: () => void;
  onFavorite: () => void;
  onHide: () => void;
  /** For an AI tool that has its own screen: a second way in, straight to a chat with it. */
  onChat?: () => void;
}

const ChatButton: React.FC<{ item: LibraryItem; onChat?: () => void }> = ({ item, onChat }) => {
  const { colors } = useTheme();
  if (!onChat) return null;
  return (
    <TouchableOpacity testID={`tools-chat-${item.id}`} accessibilityRole="button" accessibilityLabel={`Use ${item.title} in a chat`} onPress={onChat} style={styles.action}>
      <Icon name="message-circle" size={SIZES.icon.sm} color={colors.primary} />
    </TouchableOpacity>
  );
};

export const ToolRow: React.FC<Props> = ({ item, favorite, hidden = false, onOpen, onFavorite, onHide, onChat }) => {
  const { colors, shape } = useTheme();
  const usable = isUsable(item);
  const keyState = useToolKeyState();
  const toolId = item.id.startsWith('tool:') ? item.id.slice(5) : '';
  const requirement = toolId ? toolKeyRequirement(toolId) : null;
  const missingKey = !!requirement && !isToolKeyReady(toolId, keyState);
  const openKeyPage = () => {
    if (requirement) void Linking.openURL(requirement.getKeyUrl).catch(() => undefined);
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]}>
      <View style={styles.row}>
        <Pressable testID={`tools-item-${item.id}`} accessibilityRole="button" accessibilityLabel={`${item.title}, ${KIND_LABELS[item.kind]}`}
          accessibilityHint={missingKey && requirement ? `Needs ${requirement.label}. Opens Tools to add it.` : item.unavailable ?? item.description}
          onPress={onOpen} style={styles.main}>
          <Icon name={item.icon} size={SIZES.icon.md} color={item.unavailable || missingKey ? colors.textMuted : colors.primary} />
          <View style={styles.text}>
            <View style={styles.titleLine}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{item.title}</Text>
              <Text style={[styles.badge, { color: colors.textSecondary, borderColor: colors.border, borderRadius: radius('pill', shape.radius) }]}>{KIND_LABELS[item.kind]}</Text>
              {missingKey && requirement ? (
                <View testID={`tools-key-badge-${item.id}`} style={[styles.keyBadge, { borderColor: colors.border, borderRadius: radius('pill', shape.radius) }]}>
                  <Icon name="lock" size={10} color={colors.textSecondary} />
                  <Text style={[styles.keyBadgeText, { color: colors.textSecondary }]}>Needs key</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>{item.description}</Text>
            {item.unavailable ? <Text style={[styles.desc, { color: colors.textMuted }]}>{item.unavailable}</Text> : null}
          </View>
        </Pressable>
        <ChatButton item={item} onChat={onChat} />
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
      {missingKey && requirement ? (
        <View style={[styles.keyRow, { borderTopColor: colors.border }]}>
          <Text style={[styles.keyText, { color: colors.textSecondary }]} numberOfLines={2}>Needs {requirement.label}. {requirement.setupHint}</Text>
          <TouchableOpacity testID={`tools-key-link-${item.id}`} accessibilityRole="link"
            accessibilityLabel={`${requirement.getKeyLabel} for ${item.title}`} onPress={openKeyPage} style={styles.keyLink}>
            <Text style={[styles.keyLinkText, { color: colors.primary }]}>{requirement.getKeyLabel}</Text>
            <Icon name="external-link" size={12} color={colors.primary} />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  main: { flexDirection: 'row', alignItems: 'center', flex: 1, padding: SPACING.md, gap: SPACING.md, minHeight: SIZES.touchTarget },
  text: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  title: { ...TYPOGRAPHY.label, flexShrink: 1 },
  badge: { ...TYPOGRAPHY.meta, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: SPACING.xs },
  keyBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: SPACING.xs },
  keyBadgeText: { ...TYPOGRAPHY.meta },
  desc: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row', paddingRight: SPACING.xs },
  action: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingLeft: SPACING.md, paddingRight: SPACING.xs },
  keyText: { ...TYPOGRAPHY.meta, flex: 1 },
  keyLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.xs },
  keyLinkText: { ...TYPOGRAPHY.meta },
});
