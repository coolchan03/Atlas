import React from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { keepPress } from '../utils/pressGuard';
import { searchLanguages, type TranslatorLanguage } from './languages';
import { ICON_BUTTON } from '../constants/touch';

interface Props {
  visible: boolean;
  title: string;
  /** Offer "Detect language" first (text mode, for the language being translated from). */
  allowDetect?: boolean;
  selected: string | null;
  onPick: (code: string | null) => void;
  onClose: () => void;
}

/** A searchable language dropdown: a panel over the screen, closed by a tap outside it or by picking a language. */
export function LanguagePicker({ visible, title, allowDetect, selected, onPick, onClose }: Props) {
  const { colors } = useTheme();
  const [query, setQuery] = React.useState('');
  const items: Array<TranslatorLanguage | null> = [...(allowDetect && !query.trim() ? [null] : []), ...searchLanguages(query)];
  const done = (code: string | null) => { setQuery(''); onPick(code); };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} testID="language-picker-backdrop">
      <Pressable style={[styles.panel, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={keepPress}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <TouchableOpacity style={ICON_BUTTON} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="language-picker-close"><Icon name="x" size={22} color={colors.text} /></TouchableOpacity>
        </View>
        <TextInput
          value={query} onChangeText={setQuery} placeholder="Search languages" placeholderTextColor={colors.textMuted} autoCorrect={false} testID="language-search"
          style={[styles.search, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
        />
        <FlatList
          data={items}
          keyExtractor={(l) => l?.code ?? 'detect'}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const code = item?.code ?? null;
            const on = code === selected;
            return (
              <TouchableOpacity style={[styles.row, { borderBottomColor: colors.border }]} onPress={() => done(code)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`language-${code ?? 'detect'}`}>
                <View style={styles.grow}>
                  <Text style={{ color: on ? colors.primary : colors.text, ...TYPOGRAPHY.body }}>{item ? item.name : 'Detect language'}</Text>
                  {!!item && item.native !== item.name && <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{item.native}</Text>}
                </View>
                {on && <Icon name="check" size={18} color={colors.primary} />}
              </TouchableOpacity>
            );
          }}
        />
      </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', paddingTop: SPACING.xxl },
  panel: { width: '90%', maxWidth: 480, maxHeight: '70%', borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: SPACING.lg, borderBottomWidth: 1 },
  title: { ...TYPOGRAPHY.h2 },
  search: { margin: SPACING.md, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  grow: { flex: 1 },
});
